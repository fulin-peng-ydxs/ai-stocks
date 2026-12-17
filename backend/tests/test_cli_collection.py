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
