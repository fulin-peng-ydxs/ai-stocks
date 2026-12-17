"""采集收尾与主动质检共用规则：范围隔离、幂等、异常和批处理规模。"""

from datetime import date
from types import SimpleNamespace

import pandas as pd
import pytest

from backend.config import get_settings
from backend.services.async_task import TaskCancelled
from backend.services.collection_quality import checked_collection, include_collection_scope
from backend.services.data_report import DataIntegrityReport
from backend.services.ingest import IngestionService
from backend.storage.ddl import init_db
from backend.storage.duckdb_client import DuckDBClient
from backend.storage.repository import MarketRepository


@pytest.fixture
def market(monkeypatch, tmp_path):
    settings = get_settings().model_copy(deep=True)
    monkeypatch.setattr("backend.config.get_effective_settings", lambda: settings)
    monkeypatch.setattr("backend.config.settings.get_effective_settings", lambda: settings)
    with DuckDBClient(str(tmp_path / "market.duckdb")) as c:
        init_db(c)
        c.execute("INSERT INTO trade_calendar VALUES ('2024-01-02',true),('2024-01-03',true)")
        c.execute("INSERT INTO stock_basic(code,name,board,list_date) VALUES "
                  "('600001.SH','甲','主板','2024-01-02'),('600002.SH','乙','主板','2024-01-02')")
        c.execute("INSERT INTO daily_bar(code,trade_date,open,high,low,close,pre_close,volume,amount) "
                  "SELECT code,d,10,10,10,10,10,100,2000 FROM stock_basic "
                  "CROSS JOIN (VALUES (DATE '2024-01-02'),(DATE '2024-01-03')) t(d)")
        yield c


def ledger(c):
    return c.query_df("SELECT id,code,issue_type,trade_date,status,detail FROM data_quality_issue ORDER BY id")


def test_stock_scope_keeps_other_ids_and_uses_same_full_rules(market):
    rep = DataIntegrityReport(market)
    rep.scan_quality_issues(include_intraday=False)
    before = ledger(market)
    other = before[before.code == "600002.SH"]
    market.execute("UPDATE daily_bar SET amount=1000 WHERE code='600001.SH'")
    scoped = rep.scan_quality_issues(codes=["600001.SH"], include_intraday=False)
    assert scoped["price_volume_mismatch_rows"] == 0
    pd.testing.assert_frame_equal(ledger(market).query("code == '600002.SH'"), other)
    assert set(ledger(market).query("issue_type == 'price_volume_mismatch' and code == '600001.SH'").status) == {"resolved"}
    # 新一轮仍有问题的记录原地更新，ID 不变化。
    keep = ledger(market).query("status == 'open'").id.tolist()
    rep.scan_quality_issues(codes=["600001.SH"], include_intraday=False)
    assert ledger(market).query("status == 'open'").id.tolist() == keep
    full = rep.scan_quality_issues(include_intraday=False)
    assert full["price_volume_mismatch_rows"] == len(other.query("issue_type == 'price_volume_mismatch'"))


def test_empty_scope_is_noop_and_scan_failure_keeps_old_ledger(market, monkeypatch):
    rep = DataIntegrityReport(market)
    rep.scan_quality_issues(include_intraday=False)
    before = ledger(market)
    rep.scan_quality_issues(codes=[], include_intraday=False)
    pd.testing.assert_frame_equal(ledger(market), before)
    monkeypatch.setattr(rep, "_collect_st_status_issues", lambda codes: (_ for _ in ()).throw(RuntimeError("scan failed")))
    with pytest.raises(RuntimeError, match="scan failed"):
        rep.scan_quality_issues(codes=["600001.SH"], include_intraday=False)
    pd.testing.assert_frame_equal(ledger(market), before)


def test_scoped_frame_matches_full_and_does_not_pollute_full_cache(market):
    rep = DataIntegrityReport(market)
    full, latest = rep._coverage_frame()
    scoped, same_latest = rep._coverage_frame(codes=["600001.SH"])
    pd.testing.assert_frame_equal(scoped.reset_index(drop=True), full[full.code == "600001.SH"].reset_index(drop=True))
    again, _ = rep._coverage_frame()
    assert len(again) == 2 and latest == same_latest


def test_index_collection_partial_source_failure_checks_local_facts_only(market):
    svc = IngestionService.__new__(IngestionService)
    svc.c, svc.repo = market, MarketRepository(market)
    def fetch(code, start, end):
        if code == "000300.SH":
            raise RuntimeError("network failed")
        return pd.DataFrame([{"index_code": code, "trade_date": end, "open": 10,
                              "high": 11, "low": 9, "close": 10}])
    svc.src = SimpleNamespace(name="fake", get_index_bar=fetch)
    svc.ingest_indices(date(2024, 1, 2), date(2024, 1, 3), codes=["000001.SH", "000300.SH"])
    gaps = ledger(market).query("issue_type == 'market_index_gap'")
    assert gaps.code.tolist() == ["000300.SH"]
    assert not ledger(market).code.isin(["000688.SH", "600001.SH"]).any()
    assert "network failed" not in " ".join(ledger(market).detail)
    before = ledger(market)
    DataIntegrityReport(market).scan_market_index_quality(codes=[])
    pd.testing.assert_frame_equal(ledger(market), before)
    # 主动质检仍扫描所有配置指数。
    assert DataIntegrityReport(market).scan_market_index_quality()["index_gap"] > 1


def test_board_scope_keeps_unrelated_and_source_level_issues(market):
    market.execute("INSERT INTO board_dict(board_code,name,board_type,has_bar,has_members) VALUES "
                   "('B1','板一','concept',true,true),('B2','板二','industry',true,true)")
    market.execute("INSERT INTO board_fund_flow(board_code,snapshot_date,period) VALUES ('B2','2024-01-02','即时')")
    rep = DataIntegrityReport(market)
    rep.scan_board_quality()
    before = ledger(market)
    rep.scan_board_quality(codes=["B1"])
    pd.testing.assert_frame_equal(ledger(market).query("code != 'B1' or code.isnull()"), before.query("code != 'B1' or code.isnull()"))
    assert ledger(market).query("issue_type == 'board_fund_stale'").status.tolist() == ["open"]
    rep.scan_board_quality(codes=[])
    pd.testing.assert_frame_equal(ledger(market), before)


class BatchCollector:
    def __init__(self, client):
        self.c = client

    @checked_collection
    def collect(self, codes, ctx=None, fail=False):
        for code in codes:
            self.stage([code])
        if fail:
            raise RuntimeError("fatal source error")
        return {"fail": 1}  # 部分失败正常返回，也要按计划检查本地事实。

    @checked_collection
    def stage(self, codes):
        include_collection_scope(self, "stock", codes)
        return 0


class ProgressContext:
    def __init__(self, checkpoint=None):
        self.checkpoint = checkpoint if checkpoint is not None else {}
        self.events = []
        self.logs = []

    def set_checkpoint(self, **data):
        self.checkpoint.update(data)

    def set_phase(self, phase, **data):
        self.set_checkpoint(phase=phase, **data)

    def progress(self, p, message):
        self.events.append((p, message))

    def log(self, message, level="info"):
        self.logs.append(message)

    def flush(self):
        pass

    def check_cancel(self):
        pass


def test_resume_checks_committed_facts_before_more_collection(market, monkeypatch):
    DataIntegrityReport(market).scan_quality_issues(include_intraday=False)
    ctx = ProgressContext()

    class Collector(BatchCollector):
        @checked_collection
        def collect(self, ctx=None, interrupt=False):
            include_collection_scope(self, "stock", ["600001.SH"])
            if not interrupt:
                # 这是续跑后的第一个取源位置：已提交的数据必须已经复检，且不改变其他股票。
                assert set(ledger(self.c).query("code == '600001.SH' and issue_type == 'price_volume_mismatch'").status) == {"resolved"}
                assert set(ledger(self.c).query("code == '600002.SH' and issue_type == 'price_volume_mismatch'").status) == {"open"}
            self.c.execute("UPDATE daily_bar SET amount=1000 WHERE code='600001.SH'")
            if interrupt:
                raise TaskCancelled()
            return {}

    collector = Collector(market)
    with pytest.raises(TaskCancelled):
        collector.collect(ctx=ctx, interrupt=True)
    assert ctx.checkpoint["collection_quality_pending"] == {"stock": ["600001.SH"]}
    original = DataIntegrityReport.scan_quality_issues
    scopes = []
    def scan(report, **kwargs):
        scopes.append(kwargs["codes"])
        return original(report, **kwargs)
    monkeypatch.setattr(DataIntegrityReport, "scan_quality_issues", scan)
    collector.collect(ctx=ctx)
    assert scopes == [["600001.SH"], ["600001.SH"]]
    assert ctx.checkpoint["collection_quality_pending"] == {}
    assert any("先复检" in msg for msg in ctx.logs)
    assert any(p >= 0.9 and "收尾质检" in msg for p, msg in ctx.events)
    assert max(p for p, _ in ctx.events) < 1


def test_failed_resume_check_preserves_pending_scope_and_does_not_fetch(market, monkeypatch):
    ctx = ProgressContext({"collection_quality_pending": {"stock": ["600001.SH"]}})
    def fail(*args, **kwargs):
        raise RuntimeError("quality unavailable")
    monkeypatch.setattr(DataIntegrityReport, "scan_quality_issues", fail)
    collector = BatchCollector(market)
    with pytest.raises(RuntimeError, match="quality unavailable"):
        collector.collect(["600002.SH"], ctx=ctx)
    assert ctx.checkpoint["collection_quality_pending"] == {"stock": ["600001.SH"]}
    assert collector._collection_quality_batch is None


def test_resume_does_not_claim_previous_domain_as_current_batch_result(market):
    ctx = ProgressContext({"collection_quality_pending": {"board": None}})
    result = BatchCollector(market).collect(["600001.SH"], ctx=ctx)
    assert set(result["quality"]) == {"stock"}
    assert result["quality_scopes"] == {"stock": ["600001.SH"]}


def test_second_interruption_after_resume_keeps_new_pending_range(market):
    ctx = ProgressContext({"collection_quality_pending": {"board": None}})
    with pytest.raises(RuntimeError, match="fatal source error"):
        BatchCollector(market).collect(["600001.SH"], ctx=ctx, fail=True)
    assert ctx.checkpoint["collection_quality_pending"] == {"stock": ["600001.SH"]}


@pytest.mark.parametrize("method", ["ingest_valuation", "ingest_valuation_latest",
                                   "ingest_valuation_gaps", "repair_invalid_valuation_history"])
@pytest.mark.parametrize("concurrency", [1, 4])
def test_valuation_reports_first_completion_and_preserves_retryable_failures(
    market, monkeypatch, method, concurrency,
):
    """真实批次编排，最后一只失败也计入处理进度，但不能写入成功断点。"""
    market.execute("INSERT INTO daily_metrics(code,trade_date,total_mv,float_mv) "
                   "SELECT code,DATE '2024-01-03',-1,-1 FROM stock_basic")
    if method == "ingest_valuation":
        market.execute("UPDATE daily_metrics SET total_mv=NULL,float_mv=NULL")
    svc = IngestionService.__new__(IngestionService)
    svc.c, svc.repo = market, MarketRepository(market)
    svc.s = get_settings().model_copy(deep=True)
    source = SimpleNamespace(name="fake")
    svc.src = source
    monkeypatch.setattr(svc, "_source_for", lambda _: source)
    monkeypatch.setattr(svc, "_history_window", lambda *args: (date(2024, 1, 2), date(2024, 1, 3)))
    monkeypatch.setattr(svc, "_thread_source", lambda *args: source)
    ctx = ProgressContext()
    # worker 不做断点和进度操作；由真实有界队列完成回调更新。
    def collect(code, source, start, end, **kwargs):
        if code == "600002.SH":
            raise RuntimeError("source unavailable")
        market.execute("UPDATE daily_metrics SET total_mv=1000,float_mv=800 WHERE code=?", [code])
        return 1
    monkeypatch.setattr(svc, "_collect_capital_one", collect)
    result = getattr(svc, method)(concurrency=concurrency, ctx=ctx)
    assert result["ok"] == result["fail"] == 1
    assert any("1/2" in message for _, message in ctx.events)
    assert any("2/2" in message for _, message in ctx.events)
    assert any(p >= 0.9 and "收尾质检" in message for p, message in ctx.events)
    for key, done in ctx.checkpoint.items():
        if key.endswith("_done_codes"):
            assert done == ["600001.SH"]
    assert ctx.checkpoint["collection_quality_pending"] == {}
    assert [p for p, _ in ctx.events] == sorted(p for p, _ in ctx.events)


def test_board_reports_each_member_before_tail_quality(market, monkeypatch):
    from backend.services.board_ingest import BoardIngestService

    market.execute("INSERT INTO board_dict(board_code,name,board_type,has_members) VALUES "
                   "('B1','板一','concept',true),('B2','板二','concept',true)")
    ctx = ProgressContext()
    def init(service, *args, **kwargs):
        service.c = market
        service.src = SimpleNamespace(get_board_members=lambda *_: {"codes": [], "complete": True})
        service._source_factory = None
    monkeypatch.setattr(BoardIngestService, "__init__", init)
    def member(service, code, material, day):
        assert ctx.checkpoint["collection_quality_pending"] == {"board": ["B1", "B2"]}
        if code == "B2":
            assert any("1/2" in msg for _, msg in ctx.events)
        market.execute("UPDATE board_dict SET member_snapshot_at=now() WHERE board_code=?", [code])
        return {"total": 0, "added": 0}
    monkeypatch.setattr(BoardIngestService, "_store_member_snapshot", member)
    service = IngestionService.__new__(IngestionService)
    service.c = market
    result = service.ingest_board(
        ctx=ctx, board_codes=["B1", "B2"], only=["members"], concurrency=1,
    )
    assert result["ok"] is True
    assert ctx.checkpoint["member_done_codes"] == ["B1", "B2"]
    assert any("板块成分 1/2" in msg for _, msg in ctx.events)
    assert any("收尾质检" in msg and p >= 0.9 for p, msg in ctx.events)
    assert max(p for p, _ in ctx.events) == 0.99
    assert [p for p, _ in ctx.events] == sorted(p for p, _ in ctx.events)


@pytest.mark.parametrize("stage,key", [("dict", "dict_done_types"),
                                      ("members", "member_done_codes"), ("bar", "bar_done_codes")])
def test_failed_board_units_advance_count_without_success_checkpoint(market, stage, key):
    from backend.services.board_ingest import BoardIngestService

    market.execute("INSERT INTO board_dict(board_code,name,board_type,has_members,has_bar) VALUES "
                   "('B1','板一','concept',true,true),('B2','板二','industry',true,true)")
    def fail(*args, **kwargs):
        raise RuntimeError("source unavailable")
    source = SimpleNamespace(get_board_dict=fail, get_board_members=fail, get_board_bar=fail)
    service = BoardIngestService(client=market, source=source)
    ctx = ProgressContext()
    if stage == "dict":
        service.ingest_board_dict(ctx=ctx)
    elif stage == "members":
        service.ingest_board_members(ctx=ctx, force=True)
    else:
        service.ingest_board_bar(date(2024, 1, 2), date(2024, 1, 3), ctx=ctx)
    assert ctx.checkpoint["phase_done"] == ctx.checkpoint["phase_total"] == 2
    assert ctx.checkpoint[key] == []


def test_immediate_quality_reports_real_rule_groups(market, monkeypatch):
    from backend.services.async_task import _h_verify

    # 正式扫描器，只有取得行情连接的工厂替换为临时库。
    ctx = ProgressContext()
    monkeypatch.setattr("backend.services.data_report.get_client", lambda: market)
    result = _h_verify({}, ctx)
    assert "quality" in result
    for part in ("股本", "历史行情缺口", "指数覆盖", "板块覆盖"):
        assert any(part in msg for _, msg in ctx.events)
    assert [p for p, _ in ctx.events] == sorted(p for p, _ in ctx.events)
    assert max(p for p, _ in ctx.events) == 0.99


def test_nested_batches_scan_once_and_partial_result_has_quality(market, monkeypatch):
    original = DataIntegrityReport.scan_quality_issues
    calls = []
    def scan(report, **kwargs):
        calls.append(kwargs)
        return original(report, **kwargs)
    monkeypatch.setattr(DataIntegrityReport, "scan_quality_issues", scan)
    result = BatchCollector(market).collect(["600001.SH", "600002.SH"])
    assert calls == [{"codes": ["600001.SH", "600002.SH"], "include_intraday": False}]
    assert result["fail"] == 1 and result["quality"]["stock"]["price_volume_mismatch_rows"] == 4


def test_cancel_or_fatal_error_never_reports_successful_quality(market):
    collector = BatchCollector(market)
    with pytest.raises(RuntimeError, match="fatal source error"):
        collector.collect(["600001.SH"], fail=True)
    def cancel():
        raise TaskCancelled()
    with pytest.raises(TaskCancelled):
        collector.collect(["600001.SH"], ctx=SimpleNamespace(check_cancel=cancel))
    assert ledger(market).empty
    assert collector._collection_quality_batch is None
    assert collector.collect(["600002.SH"])["quality"]["stock"]["price_volume_mismatch_rows"] == 2


def test_quality_failure_propagates_without_rolling_back_collection(market, monkeypatch):
    def fail(*args, **kwargs):
        raise RuntimeError("quality unavailable")
    monkeypatch.setattr(DataIntegrityReport, "scan_market_index_quality", fail)
    svc = IngestionService.__new__(IngestionService)
    svc.c, svc.repo = market, MarketRepository(market)
    svc.src = SimpleNamespace(name="fake", get_index_bar=lambda code, start, end: pd.DataFrame([
        {"index_code": code, "trade_date": end, "open": 10, "high": 11, "low": 9, "close": 10}]))
    with pytest.raises(RuntimeError, match="quality unavailable"):
        svc.ingest_indices(date(2024, 1, 2), date(2024, 1, 3), codes=["000001.SH"])
    assert market.query_df("SELECT count(*) FROM index_bar").iloc[0, 0] == 1
    assert svc._collection_quality_batch is None


def test_scoped_scan_representative_history_volume(market):
    # 96 只 × 1000 个交易日；真实 SQL 扫描、规则计算与台账更新，不用 Mock 扫描替代。
    market.execute("DELETE FROM daily_bar")
    market.execute("DELETE FROM stock_basic")
    market.execute("DELETE FROM trade_calendar")
    market.execute("INSERT INTO trade_calendar SELECT DATE '2020-01-01' + i::INTEGER,true FROM range(1000) t(i)")
    market.execute("INSERT INTO stock_basic(code,board,list_date) SELECT (600000+i)::VARCHAR||'.SH','主板',DATE '2020-01-01' FROM range(96) t(i)")
    market.execute("INSERT INTO daily_bar(code,trade_date,open,high,low,close,pre_close,volume,amount) "
                   "SELECT code,trade_date,10,10,10,10,10,100,2000 FROM stock_basic CROSS JOIN trade_calendar")
    result = DataIntegrityReport(market).scan_quality_issues(codes=["600000.SH"], include_intraday=False)
    assert result["price_volume_mismatch_rows"] == 1000
    assert set(ledger(market).code) == {"600000.SH"}


def _backfill_service(market, monkeypatch):
    """清空行情，提供固定的 96 股 × 100 日来源，保留真实清洗、ST、因子和台账。"""
    from backend.services import ingest as module

    market.execute("DELETE FROM daily_bar")
    market.execute("DELETE FROM stock_basic")
    market.execute("DELETE FROM trade_calendar")
    days = list(pd.bdate_range("2024-01-02", periods=100).date)
    codes = [f"{600000 + i}.SH" for i in range(96)]
    calls = []
    ctx = ProgressContext()

    class Transport:
        name = "fake"

        def supports(self, capability):
            return True

        def get_trade_calendar(self, start, end):
            return pd.DataFrame({"trade_date": days, "is_open": True})

        def get_stock_list(self):
            return pd.DataFrame({"code": codes, "code6": [c[:6] for c in codes], "name": codes})

        def get_index_bar(self, code, start, end):
            return pd.DataFrame({"index_code": code, "trade_date": days, "open": 10,
                                 "high": 10, "low": 10, "close": 10})

        def get_daily_bar(self, code, start, end):
            calls.append(code)
            if len(calls) == 9:
                # 4只待提交 + 4只下一窗口预取；第9只前必须完成首批并发布进度，
                # 不允许为了取数/写入重叠而预提交整个股票池。
                assert any("日线采集 1/96" in msg for _, msg in ctx.events)
            return pd.DataFrame({"code": code, "trade_date": days, "open": 10,
                                 "high": 10, "low": 10, "close": 10, "pre_close": 10,
                                 "volume": 100, "amount": 2000, "adj_factor": 1, "turnover_rate": 1})

        def get_st_status(self, code, start, end):
            return pd.DataFrame({"code": code, "trade_date": days, "is_st": False, "trade_status": 1})

    service = IngestionService.__new__(IngestionService)
    service.c, service.repo = market, MarketRepository(market)
    service.s = get_settings().model_copy(deep=True)
    service.src = Transport()
    service._bao = None
    monkeypatch.setattr(service, "_history_window", lambda *args: (days[0], days[-1]))
    monkeypatch.setattr(module, "get_source", lambda name: Transport())
    return service, codes, calls, ctx


def test_first_stock_from_cli_backfill_to_market_query(market, monkeypatch):
    from backend import cli
    from backend.api import stocks

    service, _, calls, _ = _backfill_service(market, monkeypatch)
    monkeypatch.setattr("backend.services.IngestionService", lambda: service)
    monkeypatch.setattr(stocks, "get_client", lambda: market)
    monkeypatch.setattr(stocks, "get_current_context", lambda: None)
    # 单独验证行情读取，隔离异步走势相关快照首算。
    monkeypatch.setattr(stocks.StockBoardCorrelationService, "attach_related_boards", lambda *_: None)
    assert cli.main(["backfill", "--codes", "600000.SH", "--years", "1"]) == 0
    assert calls == ["600000.SH"]
    response = stocks.list_stocks(q="600000").data
    assert response["total"] == 1
    row = response["list"][0]
    assert (row["code"], row["close"], row["is_st"]) == ("600000.SH", 10, False)
    assert response["trade_date"] == row["st_as_of_date"]
    assert market.query_df("SELECT count(*) FROM stock_basic").iloc[0, 0] == 1


def test_backfill_real_collection_to_ledger_with_batch_scale(market, monkeypatch):
    service, codes, calls, ctx = _backfill_service(market, monkeypatch)
    result = service.backfill(codes=codes, concurrency=4, ctx=ctx)
    assert result["ok"] == 96 and result["fail"] == 0 and result["rows"] == 9600
    assert sorted(calls) == codes
    assert result["quality"]["stock"]["price_volume_mismatch_rows"] == 9600
    assert result["quality"]["stock"]["st_status_missing_rows"] == 0
    assert market.query_df("SELECT count(*) FROM daily_bar WHERE adj_factor_clean IS NOT NULL").iloc[0, 0] == 9600
    assert set(ledger(market).query("issue_type == 'capital_gap'").code) == set(codes)
    assert [p for p, _ in ctx.events] == sorted(p for p, _ in ctx.events)
    assert max(p for p, _ in ctx.events) == 0.99
    # 已覆盖的重跑跳过网络，但仍对本次完整计划质检并复用原问题 ID。
    before = ledger(market).id.tolist()
    resumed = service.backfill(codes=codes, concurrency=4)
    assert resumed["skip"] == 96 and len(calls) == 96
    assert ledger(market).id.tolist() == before


@pytest.mark.parametrize("codes,expect_scan", [(None, False), (["600001.SH"], True)])
def test_daily_quality_reuses_completed_full_scopes(market, monkeypatch, codes, expect_scan):
    from backend.services.intraday_archive import IntradayArchiveService
    from backend.services.pipeline import DailyPipeline

    stock = {"intraday": None, "stale_rows": 0}
    index, board = {"index_gap": 0}, {"fund_missing": 0}
    monkeypatch.setattr(IngestionService, "__init__", lambda *args: None)
    monkeypatch.setattr(IngestionService, "update", lambda *args, **kwargs: {
        "quality": {"stock": stock, "market_index": index}, "quality_scopes": {"stock": None}})
    monkeypatch.setattr(IngestionService, "ingest_board", lambda *args, **kwargs: {
        "quality": {"board": board}})
    scans = []
    monkeypatch.setattr(DataIntegrityReport, "scan_quality_issues", lambda *args: scans.append("stock") or {})
    def unexpected(*args, **kwargs):
        raise AssertionError("本轮已检查的全量范围不应再次扫描")
    monkeypatch.setattr(DataIntegrityReport, "scan_market_index_quality", unexpected)
    monkeypatch.setattr(DataIntegrityReport, "scan_board_quality", unexpected)
    monkeypatch.setattr(IntradayArchiveService, "sync", lambda *args: {"intraday_gap": 0})
    result = DailyPipeline(market).run(codes=codes)
    assert result["ok"] and bool(scans) == expect_scan
    assert stock == {"intraday": None, "stale_rows": 0}


def test_daily_quality_only_scans_remaining_stock_objects(market, monkeypatch):
    from backend.services.pipeline import DailyPipeline

    report = DataIntegrityReport(market)
    checked = report.scan_quality_issues(codes=["600001.SH"], include_intraday=False)
    monkeypatch.setattr(IngestionService, "__init__", lambda *args: None)
    monkeypatch.setattr(IngestionService, "update", lambda *args, **kwargs: {
        "quality": {"stock": checked, "market_index": {}},
        "quality_scopes": {"stock": ["600001.SH"]},
    })
    monkeypatch.setattr(IngestionService, "ingest_board", lambda *args, **kwargs: {"quality": {"board": {}}})
    original = DataIntegrityReport.scan_quality_issues
    calls = []
    def scan(rep, **kwargs):
        calls.append(kwargs)
        return original(rep, **kwargs)
    monkeypatch.setattr(DataIntegrityReport, "scan_quality_issues", scan)
    result = DailyPipeline(market).run()
    assert result["ok"]
    assert calls == [{"codes": ["600002.SH"], "include_intraday": False}]
    quality = next(step["detail"] for step in result["steps"] if step["step"] == "数据质检")
    assert quality["price_volume_mismatch_rows"] == 4


def test_daily_nested_collection_stays_within_parent_progress(market, monkeypatch):
    from backend.services.intraday_archive import IntradayArchiveService
    from backend.services.pipeline import DailyPipeline

    monkeypatch.setattr(IngestionService, "__init__", lambda *args: None)
    def update(service, *, ctx, **kwargs):
        ctx.set_phase("daily_bar", phase_total=10, phase_done=10)
        ctx.progress(0.99, "日线收尾完成")
        return {"end": "2024-01-03", "quality": {"stock": {}, "market_index": {}},
                "quality_scopes": {"stock": None}}
    def board(service, *, ctx, **kwargs):
        ctx.set_phase("board_dict", phase_total=2, phase_done=2)
        ctx.progress(0.99, "板块收尾完成")
        return {"quality": {"board": {}}}
    def minutes(service, **kwargs):
        kwargs["progress"](1, "分时检查完成")
        return {}
    monkeypatch.setattr(IngestionService, "update", update)
    monkeypatch.setattr(IngestionService, "ingest_board", board)
    monkeypatch.setattr(IntradayArchiveService, "sync", minutes)
    ctx = ProgressContext()
    result = DailyPipeline(market).run(ctx=ctx)
    assert result["ok"]
    assert [p for p, _ in ctx.events] == sorted(p for p, _ in ctx.events)
    assert next(p for p, msg in ctx.events if msg == "日线收尾完成") < 0.35
    assert next(p for p, msg in ctx.events if msg == "板块收尾完成") < 0.65


@pytest.mark.parametrize("handler", ["_h_backfill", "_h_ingest_date", "_h_enrich_basic"])
def test_legacy_collection_partial_failure_is_resumable_failure(monkeypatch, handler):
    from backend.services import async_task

    result = {"fail": 1, "quality": {"stock": {}}, "quality_scopes": {"stock": ["600001.SH"]}}
    service = SimpleNamespace(backfill=lambda **kwargs: result,
                              ingest_date=lambda *args, **kwargs: result,
                              enrich_basic_dates=lambda **kwargs: 1,
                              ingest_delisted=lambda **kwargs: result)
    monkeypatch.setattr("backend.services.ingest.IngestionService", lambda: service)
    ctx = SimpleNamespace(log=lambda *args: None, progress=lambda *args: None)
    payload = getattr(async_task, handler)({"date": "2024-01-03", "ingest_delisted": True}, ctx)
    assert payload["ok"] is False
    assert "quality_scopes" not in payload["message"]


def test_rebuild_limit_uses_local_bars_without_fetching_listing(market, monkeypatch):
    from backend import cli
    from backend.datasource.akshare_source import AKShareSource

    service = IngestionService.__new__(IngestionService)
    service.c, service.repo = market, MarketRepository(market)
    monkeypatch.setattr("backend.services.IngestionService", lambda: service)
    monkeypatch.setattr(AKShareSource, "get_stock_list", lambda _: pytest.fail("不应联网读取名册"))
    market.execute("UPDATE daily_bar SET adj_factor=1")
    market.execute("INSERT INTO stock_basic(code) VALUES ('000001.SZ')")
    assert cli.main(["rebuild-price-factors", "--limit", "1"]) == 0
    rows = market.query_df("SELECT DISTINCT code FROM daily_bar WHERE adj_factor_clean IS NOT NULL")
    assert rows.code.tolist() == ["600001.SH"]
    with pytest.raises(ValueError, match="不能为空"):
        service.rebuild_price_factors(codes=[])
    market.execute("DELETE FROM daily_bar")
    with pytest.raises(ValueError, match="本地日线为空"):
        cli.main(["rebuild-price-factors", "--limit", "1"])


@pytest.mark.parametrize("failure", ["exception", "empty"])
def test_first_backfill_does_not_mask_index_failures(market, monkeypatch, capsys, failure):
    from backend import cli
    from backend.services.market_benchmark import configured_benchmark_codes

    service, _, _, _ = _backfill_service(market, monkeypatch)

    def unavailable(*args):
        if failure == "empty":
            return pd.DataFrame()
        raise RuntimeError("index unavailable")

    monkeypatch.setattr(service.src, "get_index_bar", unavailable)
    monkeypatch.setattr("backend.services.IngestionService", lambda: service)
    assert cli.main(["backfill", "--codes", "600000.SH", "--years", "1"]) == 1
    output = capsys.readouterr().out
    assert "存在失败项" in output and "stage_failures" in output and "market_index" in output
    assert all(code in output for code in configured_benchmark_codes())
    assert market.query_df("SELECT count(*) FROM index_bar").iloc[0, 0] == 0
    assert market.query_df("SELECT count(*) FROM daily_bar").iloc[0, 0] == 100


@pytest.mark.parametrize("entry", ["backfill", "range", "update"])
@pytest.mark.parametrize("explicit", [False, True])
def test_index_retry_only_replays_failed_window(market, monkeypatch, entry, explicit):
    from backend.services.collection_quality import collection_failed

    service, _, daily, ctx = _backfill_service(market, monkeypatch)
    listing = service.src.get_stock_list().head(1)
    monkeypatch.setattr(service.src, "get_stock_list", lambda: listing)
    downstream = []

    def capture(**kwargs):
        downstream.append(kwargs["codes"])
        return {}

    start, end = service._history_window(1)
    original = service.src.get_index_bar
    failed_code = "000300.SH"
    calls = []

    def fetch(code, lo, hi):
        calls.append((code, lo, hi))
        if code == failed_code and not ctx.checkpoint.get("index_retry"):
            raise RuntimeError("source unavailable")
        return original(code, lo, hi)

    monkeypatch.setattr(service.src, "get_index_bar", fetch)
    if entry != "backfill":
        service.ingest_stock_basic(["600000.SH"])
    if entry == "update":
        monkeypatch.setattr(service, "_resolve_update_end", lambda *a, **kw: end)
        monkeypatch.setattr(service, "ingest_valuation_latest", capture)
        monkeypatch.setattr(service, "ingest_valuation", capture)
        monkeypatch.setattr(service, "review_capital_history", capture)

    def run():
        kwargs = {"codes": ["600000.SH"] if explicit else None, "ctx": ctx, "concurrency": 1}
        if entry == "range":
            return service.ingest_date(start, end, **kwargs)
        if entry == "update":
            return service.update(**kwargs)
        return service.backfill(**kwargs)

    first = run()
    assert first["stage_failures"]["market_index"] == {"failed": 1, "codes": [failed_code]}
    assert collection_failed(first)
    assert first["fail"] == 0 and first["rows"] > 0
    failed = [c for c in calls if c[0] == failed_code]
    assert len(failed) == 1
    assert ctx.checkpoint["index_retry"] == {failed_code: [d.isoformat() for d in failed[0][1:]]}
    assert ctx.checkpoint["stock_targets"] == ["600000.SH"]
    market.execute("INSERT INTO stock_basic(code, name, board, price_limit_pct) "
                   "VALUES ('600001.SH','新增','主板',0.1)")
    calls.clear()
    daily.clear()
    assert not collection_failed(run())
    assert daily == []
    if entry == "update":
        assert downstream == [["600000.SH"]] * 6
    assert calls == failed and ctx.checkpoint["index_retry"] == {}
    assert market.query_df("SELECT count(*) FROM index_bar WHERE index_code=?", [failed_code]).iloc[0, 0] > 0


def test_index_cancel_is_not_a_source_failure(market, monkeypatch):
    service, _, _, ctx = _backfill_service(market, monkeypatch)

    def cancel(*args):
        raise TaskCancelled()

    monkeypatch.setattr(service.src, "get_index_bar", cancel)
    with pytest.raises(TaskCancelled):
        service.backfill(["600000.SH"], ctx=ctx)
    assert not ctx.checkpoint.get("prep_done")
    assert market.query_df("SELECT count(*) FROM daily_bar").iloc[0, 0] == 0


def test_daily_and_async_propagate_index_failure_and_keep_quality(market, monkeypatch):
    from backend.services.async_task import _h_update
    from backend.services.pipeline import DailyPipeline

    error = {"market_index": {"failed": 1, "codes": ["000300.SH"]}}
    monkeypatch.setattr(IngestionService, "__init__", lambda self: None)
    monkeypatch.setattr(IngestionService, "update", lambda *a, **kw: {
        "ok": 1, "fail": 0, "stage_failures": error, "end": "2024-01-03",
    })
    payload = _h_update({}, ProgressContext())
    assert payload["ok"] is False and payload["ingest"]["stage_failures"] == error
    result = DailyPipeline(market).run(board=False)
    assert result["ok"] is False
    assert [step["status"] for step in result["steps"]] == ["failed", "ok"]


@pytest.mark.parametrize("passed", [True, False])
def test_daily_explicit_verification_controls_exit_status(market, monkeypatch, passed):
    from backend import cli
    from backend.services import pipeline
    from backend.services.data_verify import DataVerifier

    monkeypatch.setattr(pipeline, "get_client", lambda: market)
    monkeypatch.setattr(DataVerifier, "run", lambda self, cross: passed)
    assert cli.main(["daily", "--skip-update", "--skip-board", "--verify"]) == (0 if passed else 1)


def test_missing_calendar_retries_before_exempting_empty_indices(market, monkeypatch):
    from backend.services.collection_quality import collection_failed
    from backend.services.market_benchmark import configured_benchmark_codes

    service, _, _, ctx = _backfill_service(market, monkeypatch)
    start, end = service._history_window(1)
    service.ingest_stock_basic(["600000.SH"])
    calendar = service.src.get_trade_calendar(start, end)
    calls = []

    def partial_calendar(*args):
        calls.append(args)
        return calendar.iloc[1:] if len(calls) == 1 else calendar

    original = service.src.get_index_bar
    monkeypatch.setattr(service.src, "get_trade_calendar", partial_calendar)
    monkeypatch.setattr(service.src, "get_index_bar", lambda *a: pd.DataFrame())
    first = service.ingest_date(start, start, ctx=ctx, concurrency=1)
    assert collection_failed(first)
    assert first["stage_failures"]["market_index"]["codes"] == sorted(configured_benchmark_codes())
    assert set(ctx.checkpoint["index_retry"]) == set(configured_benchmark_codes())
    monkeypatch.setattr(service.src, "get_index_bar", original)
    assert not collection_failed(service.ingest_date(start, start, ctx=ctx, concurrency=1))
    assert len(calls) == 2 and ctx.checkpoint["index_retry"] == {}


def test_calendar_interval_requires_coverage_for_both_boundaries(market):
    from backend.common.exceptions import DataSourceError
    from backend.services.eod_dates import has_open_days

    market.execute("DELETE FROM trade_calendar")
    market.execute("INSERT INTO trade_calendar VALUES ('2024-01-05', true), ('2024-01-08', true)")
    assert has_open_days(market, date(2024, 1, 5), date(2024, 1, 7))
    assert not has_open_days(market, date(2024, 1, 6), date(2024, 1, 7))
    assert not has_open_days(market, date(2024, 1, 6), date(2024, 1, 6))
    with pytest.raises(DataSourceError, match="未覆盖"):
        has_open_days(market, date(2024, 1, 9), date(2024, 1, 10))


def test_explicit_partial_listing_preserves_rows_and_reports_missing(market, monkeypatch, capsys):
    from backend import cli

    service, _, daily, _ = _backfill_service(market, monkeypatch)
    monkeypatch.setattr("backend.services.IngestionService", lambda: service)
    rc = cli.main(["backfill", "--codes", "600000.SH,000001.SZ", "--concurrency", "1"])
    output = capsys.readouterr().out
    assert rc == 1 and daily == ["600000.SH"]
    assert "stock_scope" in output and "000001.SZ" in output
    start, end = service._history_window(1)
    result = service.ingest_date(start, end, codes=["000001.SZ"])
    assert result["stage_failures"]["stock_scope"] == {
        "requested": 1, "matched": 0, "failed": 1, "codes": ["000001.SZ"],
    }
    assert result["ok"] == 0 and daily == ["600000.SH"]


def test_factor_missing_bars_never_marked_done_and_can_retry(market, monkeypatch):
    from backend import cli

    service = IngestionService.__new__(IngestionService)
    service.c, service.repo = market, MarketRepository(market)
    monkeypatch.setattr("backend.services.IngestionService", lambda: service)
    market.execute("UPDATE daily_bar SET adj_factor=1")
    ctx = ProgressContext()
    codes = ["600001.SH", "000001.SZ"]
    first = service.rebuild_price_factors(codes, ctx=ctx)
    assert first["fail"] == 1 and first["ok"] == 1
    assert ctx.checkpoint["factor_done_codes"] == ["600001.SH"]
    assert cli.main(["rebuild-price-factors", "--codes", "000001.SZ"]) == 1
    market.execute("INSERT INTO daily_bar(code, trade_date, open, high, low, close, adj_factor) "
                   "VALUES ('000001.SZ','2024-01-02',10,10,10,10,1)")
    retry = service.rebuild_price_factors(codes, ctx=ctx)
    assert retry["fail"] == 0 and retry["ok"] == 1 and retry["rows"] == 1
    assert ctx.checkpoint["factor_done_codes"] == sorted(codes)


def test_board_limit_resume_keeps_original_selection(market, monkeypatch):
    from backend.services.board_ingest import BoardIngestService

    market.execute("INSERT INTO board_dict(board_code,name,board_type,has_members) "
                   "VALUES ('B2','板二','concept',true)")
    seen = []

    def collect(self, **kwargs):
        seen.append(kwargs["board_codes"])
        return {}

    monkeypatch.setattr(BoardIngestService, "__init__", lambda self: setattr(self, "c", market))
    monkeypatch.setattr(BoardIngestService, "ingest_board_members", collect)
    service = IngestionService.__new__(IngestionService)
    service.c = market
    ctx = ProgressContext()
    service.ingest_board(ctx=ctx, limit=1, only=["members"])
    market.execute("INSERT INTO board_dict(board_code,name,board_type,has_members) "
                   "VALUES ('B1','板一','concept',true)")
    service.ingest_board(ctx=ctx, limit=1, only=["members"])
    assert seen == [["B2"], ["B2"]]


def test_missing_scope_reports_in_task_and_empty_checkpoint_stays_empty(market, monkeypatch):
    from backend.services.async_task import _h_stock_ingest

    service, _, calls, ctx = _backfill_service(market, monkeypatch)
    monkeypatch.setattr("backend.services.ingest.IngestionService", lambda: service)
    params = {"recipe": "range_refetch", "date_start": "2024-01-02",
              "codes": ["600000.SH"], "concurrency": 1}
    first = _h_stock_ingest(params, ctx)
    assert first["ok"] is False and "未匹配 1 只" in first["message"]
    assert ctx.checkpoint["stock_targets"] == []
    service.ingest_stock_basic(["600000.SH"])
    assert _h_stock_ingest(params, ctx)["ok"] is False
    assert calls == []
    assert _h_stock_ingest(params, ProgressContext())["ingest"]["ok"] == 1


def test_valuation_repair_distinguishes_no_issue_from_unknown_stock(market, monkeypatch):
    service = IngestionService.__new__(IngestionService)
    service.c, service.repo = market, MarketRepository(market)
    service.s = get_settings()
    monkeypatch.setattr(service, "_source_for", lambda _: SimpleNamespace(name="fake"))
    result = service.repair_invalid_valuation_history(
        codes=["600001.SH", "000001.SZ"], ctx=ProgressContext(), concurrency=1,
    )
    assert result["target"] == 0
    assert result["stage_failures"]["stock_scope"]["codes"] == ["000001.SZ"]
    assert result["quality_scopes"]["stock"] == ["600001.SH"]
