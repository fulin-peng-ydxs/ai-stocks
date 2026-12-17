"""独立采集命令的执行范围及结果，真实回填链路由 test_collection_quality 覆盖。"""

from types import SimpleNamespace

import pytest

from backend import cli
from backend.services.collection_quality import collection_failed


@pytest.mark.parametrize("command", [
    "backfill", "update", "refetch-daily", "valuation", "rebuild-price-factors", "board",
])
@pytest.mark.parametrize("option", [["--codes", ""], ["--codes", " , "], ["--limit", "0"]])
def test_empty_explicit_scope_cannot_become_market_wide(command, option):
    with pytest.raises(SystemExit) as error:
        cli.build_parser().parse_args([command, *option])
    assert error.value.code == 2


def test_limit_rejects_empty_listing(monkeypatch):
    import pandas as pd

    from backend.datasource.akshare_source import AKShareSource

    monkeypatch.setattr(AKShareSource, "get_stock_list", lambda _: pd.DataFrame({"code": []}))
    args = cli.build_parser().parse_args(["backfill", "--limit", "1"])
    with pytest.raises(ValueError, match="名册为空"):
        cli._resolve_codes(args)


@pytest.mark.parametrize(("args", "method"), [
    (["backfill"], "backfill"),
    (["update"], "update"),
    (["valuation"], "ingest_valuation"),
    (["valuation", "--fill-gaps"], "ingest_valuation_gaps"),
    (["rebuild-price-factors"], "rebuild_price_factors"),
    (["refetch-daily", "--start", "2024-01-02"], "ingest_date"),
    (["delisted"], "ingest_delisted"),
])
def test_ingestion_exit_code_follows_report(monkeypatch, args, method, capsys):
    report = {"ok": 1, "fail": 1}
    service = SimpleNamespace(**{method: lambda **_: report})
    monkeypatch.setattr("backend.services.IngestionService", lambda: service)
    assert cli.main(args) == 1
    assert "存在失败项" in capsys.readouterr().out
    report.update(ok=0, fail=0, skip=1)
    assert cli.main(args) == 0
    report["stage_failures"] = {"price_factors": {"failed": 1}}
    assert cli.main(args) == 1


def test_boolean_failure_is_not_a_zero_count():
    assert collection_failed({"ok": False})
    assert not collection_failed({"ok": 0, "skip": 1})


@pytest.mark.parametrize("command", [
    "backfill", "update", "refetch-daily", "valuation", "rebuild-price-factors", "board", "indicators",
])
def test_codes_and_limit_are_mutually_exclusive(command):
    codes = "309121,881121" if command == "board" else "600000.SH,000001.SZ"
    with pytest.raises(SystemExit) as exc:
        cli.build_parser().parse_args([command, "--codes", codes, "--limit", "1"])
    assert exc.value.code == 2


@pytest.mark.parametrize(("commands", "option", "maximum"), [
    (["backfill", "delisted", "valuation"], "--years", 30),
    (["backfill", "update", "refetch-daily", "valuation", "board"], "--concurrency", 16),
])
def test_cli_bounds_match_collection_contract(commands, option, maximum):
    parser = cli.build_parser()
    for command in commands:
        for value in [1, maximum]:
            parsed = parser.parse_args([command, option, str(value)])
            assert getattr(parsed, option[2:]) == value
        for invalid in ["0", "-1", "1.5", "NaN", str(maximum + 1)]:
            with pytest.raises(SystemExit) as exc:
                parser.parse_args([command, option, invalid])
            assert exc.value.code == 2


def test_stock_cli_validates_entire_list_before_starting():
    parser = cli.build_parser()
    for command in ["backfill", "update", "refetch-daily", "valuation", "rebuild-price-factors"]:
        with pytest.raises(SystemExit) as exc:
            parser.parse_args([command, "--codes", "600000.SH,INVALID"])
        assert exc.value.code == 2
        args = parser.parse_args([command, "--codes", "600000.sh, 000001.SZ,600000.SH"])
        assert args.codes == ["600000.SH", "000001.SZ"]


@pytest.mark.parametrize(("kind", "params"), [
    ("backfill", {"years": 31}), ("update", {"codes": []}),
    ("ingest_date", {"codes": ["600000.SH", "bad"]}), ("update", {"concurrency": 17}),
    ("update", {"concurrency": 0}), ("board", {"concurrency": 0}),
    ("update", {"limit": 1}), ("board", {"codes": " , "}),
    ("board", {"limit": 1, "codes": ["309121"]}), ("board", {"limit": -1}),
    ("board", {"concurrency": 17}),
])
def test_unsafe_task_scope_rejected_before_submission_and_schedule(kind, params):
    from backend.scheduler.scheduler import ScheduledJobService
    from backend.services.async_task import AsyncTaskService

    tasks = AsyncTaskService.__new__(AsyncTaskService)
    jobs = ScheduledJobService.__new__(ScheduledJobService)
    with pytest.raises(ValueError):
        tasks.create(kind, params)
    with pytest.raises(ValueError):
        jobs._validate("job", kind, params, "daily", {"time": "08:00"}, "time", [], None, None, None)


def test_bse_opt_in_only_affects_ingestion(monkeypatch):
    from backend.config import get_settings
    from backend.services.stock_codes import normalize_stock_code
    from backend.services.stock_ingest import normalize_stock_ingest_params

    settings = get_settings().model_copy(deep=True)
    monkeypatch.setattr("backend.config.get_settings", lambda: settings)
    settings.universe.include_bse = False
    with pytest.raises(SystemExit):
        cli.build_parser().parse_args(["backfill", "--codes", "920001.BJ"])
    settings.universe.include_bse = True
    args = cli.build_parser().parse_args(["backfill", "--codes", "920001.bj"])
    assert args.codes == normalize_stock_ingest_params(
        {"recipe": "history_backfill", "codes": ["920001.bj"]})["codes"] == ["920001.BJ"]
    with pytest.raises(ValueError):
        normalize_stock_code("920001.BJ")


@pytest.mark.parametrize("entry", ["ingest_delisted", "rebuild_price_factors", "ingest_board"])
def test_service_rejects_conflicting_scopes_before_io(entry):
    from backend.services.ingest import IngestionService

    service = IngestionService.__new__(IngestionService)
    scope = {"board_codes": ["309121"]} if entry == "ingest_board" else {"codes": ["600000.SH"]}
    with pytest.raises(ValueError, match="不能同时指定"):
        getattr(service, entry)(**scope, limit=1)
