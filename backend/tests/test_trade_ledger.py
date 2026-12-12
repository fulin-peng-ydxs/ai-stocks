"""真实交易账本：顺序、成本、幂等、归属和最新日修正回归。"""

from datetime import date
from decimal import Decimal
from uuid import uuid4

import pytest

from backend.common.exceptions import ConflictError, NotFoundError, StorageError, ValidationError
from backend.services.trade_ledger import assessment, calculate_day, prepare_opening
from backend.services.trade_ledger_service import TradeLedgerService
from backend.storage.trade_ledger_repository import TradeLedgerRepository
from backend.tests.conftest import TEST_OWNER, TEST_TENANT
from backend.tests.test_trade_discipline_t3 import _operation, _published_rule, _seed_market

DAY = date(2026, 10, 23)


@pytest.mark.parametrize("price,quantity,total", [
    ("10.1234", "3", "30.37"), ("0", "100", "0.00"),
    (None, "100", None), ("0.005", "1", "0.01"),
])
def test_opening_cost_is_derived_from_unit_cost(price, quantity, total):
    position = prepare_opening([{"stock_code": "A", "quantity": quantity, "cost_price": price}])[0]
    assert position["cost"] == total


def test_opening_rejects_conflicting_total_precision_and_overflow():
    for extra in ({"cost_price": "10", "cost": "999"}, {"cost_price": "1.00001"},
                  {"cost_price": "9999999999999999", "quantity": "1000"}):
        with pytest.raises(ValidationError):
            prepare_opening([{"stock_code": "A", "quantity": "100", **extra}])


def test_adjustment_unit_cost_and_cash_direction_derive_without_duplicate_inputs():
    result = calculate_day([], [event(kind="position", adjustment_type="transfer",
                                     quantity="3", cost_price="10.1234", note="转入"),
                                event(order=2, kind="cash", adjustment_type="withdrawal",
                                      amount="10", note="出金")], DAY, opening_cash="100")
    assert result["positions"][0]["cost"] == result["events"][0]["amount"] == "30.37"
    assert result["events"][1]["direction"] == "out"
    assert result["cash"] == "90.00"
    assert result["buy_amount"] == "0.00"


@pytest.mark.parametrize("extra", [{"side": "sell"}, {"amount": "1"}, {"cost_price": "1"}])
def test_bonus_rejects_decrease_and_extra_cost(extra):
    with pytest.raises(ValidationError):
        calculate_day([], [event(kind="position", adjustment_type="bonus", note="送股", **extra)], DAY)


def event(code="A", side="buy", order=1, **extra):
    return {"event_id": f"event-{order}", "stock_code": code, "side": side,
            "quantity": "100", "price": "10", "fee": "0", "display_order": order,
            "operated_at": f"{DAY}T10:{order:02d}:00+08:00", **extra}


def test_order_determines_intraday_peak_and_partial_sell_keeps_stock():
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "cost": "900"},
                               {"stock_code": "B", "quantity": "100", "cost": "1000"}])
    buy_then_sell = calculate_day(opening, [event("C"), event("A", "sell", 2)], DAY)
    sell_then_buy = calculate_day(opening, [event("A", "sell"), event("C", order=2)], DAY)
    assert buy_then_sell["peak_positions"] == 3
    assert sell_then_buy["peak_positions"] == 2
    assert len(buy_then_sell["positions"]) == len(sell_then_buy["positions"]) == 2
    partial = calculate_day(opening, [event("A", "sell", quantity="50")], DAY)
    assert partial["peak_positions"] == len(partial["positions"]) == 2
    assert partial["realized_pnl"] == "50.00"


def test_automatic_amount_rounding_manual_override_and_fee():
    auto = calculate_day([], [event(price="10.1234", quantity="3", fee="5")], DAY, opening_cash="100")
    assert auto["buy_amount"] == "30.37"
    assert auto["cash"] == "64.63"
    assert auto["positions"][0]["cost"] == "35.37"
    manual = calculate_day([], [event(price="10.1234", quantity="3", fee="5",
                                      amount_mode="manual", amount="30.38")], DAY)
    assert manual["events"][0]["computed_amount"] == "30.37"
    assert manual["buy_amount"] == "30.38"


def test_cannot_sell_new_purchase_or_more_than_available():
    with pytest.raises(ValidationError, match="数量不足"):
        calculate_day([], [event(), event(side="sell", order=2)], DAY)
    opening = prepare_opening([{"stock_code": "A", "quantity": "50"}])
    with pytest.raises(ValidationError, match="数量不足"):
        calculate_day(opening, [event(side="sell")], DAY)


def test_unknown_opening_cost_is_not_zero_profit():
    opening = prepare_opening([{"stock_code": "A", "quantity": "100"}])
    result = calculate_day(opening, [event(side="sell")], DAY)
    assert result["realized_pnl"] is None
    assert result["cash"] is None


@pytest.mark.parametrize("positive,negative,complete,expected", [
    (0, 0, True, "complied"), (1, 1, True, "partial"), (0, 1, True, "breached"),
    (1, 0, False, None), (0, 1, False, None),
])
def test_assessment_has_separate_completeness(positive, negative, complete, expected):
    assert assessment(positive, negative, complete=complete) == expected


def test_one_breached_trade_does_not_create_partial_from_other_passing_conditions():
    result = calculate_day([], [event(issues=["选股不符合"])], DAY)
    assert result["assessment"] == "breached"


def test_initial_limit_and_buy_caused_limit_are_explicit():
    rule = {"rule_id": "r", "version_no": 1, "name": "纪律", "max_positions": 1}
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "rule_id": "r"},
                               {"stock_code": "B", "quantity": "100", "rule_id": "r"}])
    assert calculate_day(opening, [], DAY, rules=[rule])["assessment"] == "breached"
    result = calculate_day(opening[:1], [event("C", rule_id="r")], DAY, rules=[rule])
    assert result["events"][0]["compliance_status"] == "breached"
    assert result["assessment"] == "breached"



def test_rule_limits_use_owned_positions_and_keep_manual_violation_separate():
    rules = [{"rule_id": rid, "version_no": 1, "name": rid, "max_positions": 1}
             for rid in ("dividend", "trend")]
    result = calculate_day([], [event("A", rule_id="dividend", issues=["选股条件不符合"]),
                                event("B", order=2, rule_id="trend")], DAY, rules=rules)
    assert result["peak_positions"] == 2
    assert [e["peak_positions"] for e in result["evaluations"]] == [1, 1]
    assert [e["assessment"] for e in result["evaluations"]] == ["breached", "complied"]
    assert result["events"][1]["issues"] == []
    assert result["events"][0]["issues"] == ["选股条件不符合"]
    assert result["assessment"] == "partial"


def test_same_stock_across_groups_is_deduplicated_inside_each_rule():
    rules = [{"rule_id": rid, "version_no": 1, "name": rid, "max_positions": 1}
             for rid in ("first", "second")]
    opening = prepare_opening([
        {"stock_code": "A", "quantity": "100", "rule_id": "first", "stock_rule_id": "one"},
        {"stock_code": "A", "quantity": "100", "rule_id": "first", "stock_rule_id": "two"},
        {"stock_code": "A", "quantity": "100", "rule_id": "second"},
        {"stock_code": "B", "quantity": "100"},
    ])
    result = calculate_day(opening, [], DAY, rules=rules)
    assert result["peak_positions"] == 2
    assert [e["peak_positions"] for e in result["evaluations"]] == [1, 1]
    assert all(e["issues"] == [] for e in result["evaluations"])
    assert result["assessment"] == "complied"


def test_only_buy_causing_own_rule_to_exceed_limit_is_breached():
    rules = [{"rule_id": rid, "version_no": 1, "name": rid, "max_positions": 1}
             for rid in ("first", "second")]
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "rule_id": "first"}])
    result = calculate_day(opening, [event("B", rule_id="second"),
                                    event("C", order=2, rule_id="first")], DAY, rules=rules)
    assert result["events"][0]["compliance_status"] == "complied"
    assert result["events"][1]["issues"] == ["本规则持仓2只，超过上限1只"]
    assert [e["issues"] for e in result["evaluations"]] == [[], []]
    assert [e["peak_positions"] for e in result["evaluations"]] == [2, 1]


def test_linked_check_does_not_inherit_other_rules_existing_position_breach():
    rules = [{"rule_id": rid, "version_no": 1, "name": rid, "max_positions": 1}
             for rid in ("first", "second")]
    opening = prepare_opening([{"stock_code": code, "quantity": "100", "rule_id": "second"}
                               for code in ("A", "B")])
    result = calculate_day(opening, [event("C", rule_id="first", rule_checks=[
        {"rule_id": "second", "issues": [], "warnings": []},
    ])], DAY, rules=rules)
    assert len(result["positions"]) == 3
    assert result["events"][0]["issues"] == []
    assert result["events"][0]["rule_checks"][0]["issues"] == []
    assert result["evaluations"][1]["issues"] == ["本规则持仓2只，超过上限1只"]
    assert result["evaluations"][1]["breached_count"] == 1
    assert [e["peak_positions"] for e in result["evaluations"]] == [1, 2]


def test_add_to_existing_stock_does_not_repeat_opening_position_breach():
    rule = {"rule_id": "r", "version_no": 1, "name": "纪律", "max_positions": 1}
    opening = prepare_opening([{"stock_code": code, "quantity": "100", "rule_id": "r"}
                               for code in ("A", "B")])
    result = calculate_day(opening, [event("A", rule_id="r")], DAY, rules=[rule])
    assert result["events"][0]["issues"] == []
    assert result["evaluations"][0]["breached_count"] == 1
    assert result["evaluations"][0]["peak_positions"] == 2


@pytest.mark.parametrize("sell_first,expected_peak,breached", [(True, 1, False), (False, 2, True)])
def test_rule_peak_obeys_real_trade_order(sell_first, expected_peak, breached):
    rules = [{"rule_id": rid, "version_no": 1, "name": rid, "max_positions": 1}
             for rid in ("first", "second")]
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "rule_id": "first"},
                               {"stock_code": "B", "quantity": "100", "rule_id": "second"}])
    actions = [("A", "sell"), ("C", "buy")] if sell_first else [("C", "buy"), ("A", "sell")]
    result = calculate_day(opening, [event(code, side, index, rule_id="first")
                                    for index, (code, side) in enumerate(actions, 1)], DAY, rules=rules)
    assert result["evaluations"][0]["peak_positions"] == expected_peak
    assert any(e["issues"] for e in result["events"]) == breached
    assert result["evaluations"][1]["assessment"] == "complied"
    assert result["evaluations"][1]["peak_positions"] == 1


def test_unrelated_stock_group_budget_does_not_attach_to_new_buy():
    rule = {"rule_id": "r", "version_no": 1, "name": "纪律", "stock_rules": [
        {"detail_id": "old", "name": "原分组", "max_capital": "100"},
        {"detail_id": "new", "name": "新分组", "max_capital": "2000"},
    ]}
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "cost": "200",
                                "rule_id": "r", "stock_rule_id": "old"}])
    result = calculate_day(opening, [event("B", rule_id="r", stock_rule_id="new")], DAY, rules=[rule])
    assert result["events"][0]["issues"] == []
    assert result["evaluations"][0]["issues"] == ["原分组持仓成本200.00元，超过资金上限"]


def test_position_adjustment_only_changes_limits_of_its_own_rule():
    rules = [{"rule_id": rid, "version_no": 1, "name": rid, "max_positions": 1}
             for rid in ("first", "second")]
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "rule_id": "first"}])
    result = calculate_day(opening, [event("B", kind="position", adjustment_type="transfer",
                                         amount=None, note="转入", rule_id="first")], DAY, rules=rules)
    assert result["evaluations"][0]["issues"] == ["本规则持仓2只，超过上限1只"]
    assert result["evaluations"][1]["issues"] == []
    assert result["evaluations"][1]["peak_positions"] == 0

def test_adjustments_are_not_trade_amounts_and_need_reason():
    result = calculate_day([], [event(kind="position", adjustment_type="transfer", amount="500", note="转入"),
                                event(order=2, kind="cash", adjustment_type="deposit", direction="in", amount="200", note="入金")],
                           DAY, opening_cash="1000")
    assert result["cash"] == "1200.00"
    assert result["buy_amount"] == result["fee"] == "0.00"
    assert result["positions"][0]["cost"] == "500.00"
    with pytest.raises(ValidationError, match="原因"):
        calculate_day([], [event(kind="position", amount="500")], DAY)


def test_duplicate_ids_order_and_missing_time_are_rejected():
    for events in ([event(), event()], [event(operated_at=None)],
                   [event(), event(order=2, event_id="event-2", display_order=1)]):
        with pytest.raises(ValidationError):
            calculate_day([], events, DAY)


def ledger(pg, market, *, owner=TEST_OWNER):
    return TradeLedgerService(TradeLedgerRepository(pg, tenant_id=TEST_TENANT, owner_user_id=owner), market)


def submit_payload(context, events):
    return {"request_id": uuid4().hex, "expected_account_revision": context["account_revision"],
            "expected_revision": context["current_revision_no"], "events": events, "omissions": []}


def test_reset_removes_all_records_preserves_rules_and_rejects_old_writes(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    rid = _published_rule(service.discipline)
    rule_before = service.discipline.get_rule(rid)
    # 兼容旧版只读历史：连同成交、原因引用和全部修订一起删除。
    old = service.discipline.submit_checkin(rid, dates[0], {
        "assessment": "breached", "no_operation": False, "violation_detail": "漏单",
        "reason_code": "other", "operations": [_operation(dates[0])],
    })
    service.initialize(dates[0], [{"stock_code": "600000.SH", "quantity": "100"}], "5000", 0)
    stale = submit_payload(service.context(dates[0]), [])
    service.submit(dates[0], stale)
    service.submit(dates[0], submit_payload(service.context(dates[0]), []))
    service.withdraw(dates[0], service.context(dates[0])["account_revision"])
    revision = service.context(dates[0])["account_revision"]
    with pytest.raises(ConflictError):
        service.reset(revision - 1)
    assert service.repo.history(include_withdrawn=True)["total"] == 1
    assert service.reset(revision) == {"account_revision": revision + 1}
    empty = service.context(dates[0])
    assert empty["initialized_on"] is None and empty["cash"] is None
    assert empty["positions"] == empty["opening_positions"] == []
    assert empty["snapshot"] is None and empty["current_revision_no"] == 0
    assert service.repo.history(include_withdrawn=True)["total"] == 0
    for table in ("trade_discipline_operation", "trade_discipline_violation",
                  "trade_discipline_checkin_revision", "trade_discipline_checkin",
                  "trade_discipline_ledger_revision", "trade_discipline_ledger_day"):
        assert pg.query_df(f"SELECT count(*) AS n FROM {table} "
                           "WHERE tenant_id=%s AND owner_user_id=%s", service.repo.owner).iloc[0]["n"] == 0
    with pytest.raises(NotFoundError):
        service.repo.get_checkin_by_id(old["checkin_id"])
    assert service.discipline.get_rule(rid) == rule_before
    with pytest.raises(ConflictError):
        service.initialize(dates[0], [], None, 0)
    service.initialize(dates[0], [], None, revision + 1)
    with pytest.raises(ConflictError):
        service.submit(dates[0], stale)
    service.submit(dates[0], submit_payload(service.context(dates[0]), []))
    assert service.repo.history()["total"] == 1


def test_reset_availability_tracks_opening_and_legacy_records_not_rules_or_revision(pg, market):
    from datetime import timedelta

    target = _seed_market(market)[0]
    service = ledger(pg, market)
    assert service.context(target)["has_resettable_records"] is False
    rid = _published_rule(service.discipline)
    assert service.context(target)["has_resettable_records"] is False
    with pytest.raises(ValidationError, match="没有可重置"):
        service.reset(0)
    assert service.context(target)["account_revision"] == 0
    service.discipline.submit_checkin(rid, target, {
        "assessment": "complied", "no_operation": True, "operations": [],
    })
    assert service.context(target)["initialized_on"] is None
    assert service.context(target)["has_resettable_records"] is True
    service.reset(0)
    assert service.context(target)["has_resettable_records"] is False
    with pytest.raises(ValidationError, match="没有可重置"):
        service.reset(1)
    assert service.context(target)["account_revision"] == 1
    # 空仓、未填资金也有可重置的期初起算配置；查看起算日前不能误判无数据。
    service.initialize(target, [], None, 1)
    before = service.context(target - timedelta(days=1))
    assert before["positions"] == [] and before["has_resettable_records"] is True
    service.reset(2)
    assert service.context(target)["has_resettable_records"] is False


def test_reset_availability_includes_withdrawn_history_without_opening_data(pg, market):
    target = _seed_market(market)[0]
    service = ledger(pg, market)
    service.initialize(target, [], None, 0)
    service.submit(target, submit_payload(service.context(target), []))
    service.withdraw(target, 2)
    # 构造合法的无期初、仅保留已撤回历史状态，单独验证历史存在性分支。
    pg.execute("UPDATE trade_discipline_account SET initialized_on=NULL "
               "WHERE tenant_id=%s AND owner_user_id=%s AND id=%s", service.repo.scope)
    assert service.repo.history()["total"] == 0
    assert service.context(target)["has_resettable_records"] is True
    service.reset(3)
    assert service.context(target)["has_resettable_records"] is False


def test_reset_is_owner_scoped_and_transactional(pg, market, monkeypatch):
    from backend.tests.conftest import clean_owner

    target = _seed_market(market)[0]
    services = [ledger(pg, market), ledger(pg, market, owner="reset_other"),
                TradeLedgerService(TradeLedgerRepository(
                    pg, tenant_id="reset_other_tenant", owner_user_id=TEST_OWNER), market)]
    try:
        for service in services:
            service.initialize(target, [{"stock_code": "600000.SH", "quantity": "100"}], "5000", 0)
            service.submit(target, submit_payload(service.context(target), []))
        original = services[0].repo.reset_records

        def fail_after_deletes(conn):
            original(conn)
            raise RuntimeError("模拟事务失败")

        with monkeypatch.context() as patch:
            patch.setattr(services[0].repo, "reset_records", fail_after_deletes)
            with pytest.raises(StorageError, match="模拟事务失败"):
                services[0].reset(2)
        assert services[0].context(target)["account_revision"] == 2
        assert services[0].repo.history()["total"] == 1
        services[0].reset(2)
        assert services[0].context(target)["has_resettable_records"] is False
        for service in services[1:]:
            assert service.context(target)["has_resettable_records"] is True
            assert Decimal(service.context(target)["positions"][0]["quantity"]) == 100
            assert service.repo.history()["total"] == 1
    finally:
        for service in services[1:]:
            clean_owner(pg, *service.repo.owner)


def test_concurrent_reset_accepts_the_confirmed_account_revision_once(pg, market):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    target = _seed_market(market)[0]
    service = ledger(pg, market)
    service.initialize(target, [], "5000", 0)
    barrier = Barrier(2)

    def reset_once():
        barrier.wait(timeout=5)
        try:
            return service.reset(1)
        except ConflictError:
            return "conflict"

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(lambda _: reset_once(), range(2)))
    assert results.count("conflict") == 1
    assert {"account_revision": 2} in results
    assert service.context(target)["account_revision"] == 2


def _quick_rules(service):
    from backend.tests.test_trade_discipline_t3 import _rule_payload

    ids = []
    for name in ("快捷第一套", "快捷第二套"):
        rid = service.discipline.create_rule(_rule_payload(name))["id"]
        service.discipline.publish_rule(rid, expected_revision=1)
        ids.append(rid)
    return ids


def test_quick_confirms_only_selected_rule_then_merges_without_double_posting(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    first, second = _quick_rules(service)
    service.initialize(dates[0], [{"stock_code": "600000.SH", "quantity": "100",
                                  "cost_price": "10", "rule_id": first,
                                  "stock_rule_id": "stock-1"}], "9000", 0)
    assert not service.quick_no_operation(first, dates[0])["idempotent"]
    summary = service.summary(dates[0])
    states = {row["rule_id"]: row for row in summary["rules"]}
    assert (summary["completed"], summary["pending"]) == (1, 1)
    assert states[first]["assessment"] == "complied"
    assert states[second]["checkin_id"] is None
    assert states[second]["assessment"] is states[second]["no_operation"] is None
    original = service.context(dates[0])["snapshot"]
    assert original["confirmed_rule_ids"] == [first]
    assert original["assessment"] is None and not original["complete"]
    assert service.repo.history(assessment="pending")["total"] == 1
    assert service.quick_no_operation(first, dates[0])["idempotent"]
    assert service.context(dates[0])["current_revision_no"] == 1
    assert not service.quick_no_operation(second, dates[0])["idempotent"]
    current = service.context(dates[0])
    assert current["current_revision_no"] == 2
    assert current["snapshot"]["positions"] == original["positions"]
    assert current["snapshot"]["cash"] == "9000.00"
    assert current["snapshot"]["events"] == []
    assert current["snapshot"]["assessment"] == "complied"
    assert service.summary(dates[0])["completed"] == 2
    assert {r["status"] for r in service.summary(dates[0])["rules"]} == {"submitted"}
    assert service.revisions(dates[0], 1)["snapshot"] == original


@pytest.mark.parametrize("same_rule", [False, True])
def test_quick_concurrent_confirmations_are_atomic_and_idempotent(pg, market, same_rule):
    from concurrent.futures import ThreadPoolExecutor

    dates = _seed_market(market)
    service = ledger(pg, market)
    first, second = _quick_rules(service)
    service.initialize(dates[0], [], "10000", 0)
    with ThreadPoolExecutor(max_workers=2) as pool:
        results = list(pool.map(
            lambda rid: ledger(pg, market).quick_no_operation(rid, dates[0]),
            [first, first if same_rule else second],
        ))
    assert sum(row["idempotent"] for row in results) == int(same_rule)
    assert service.summary(dates[0])["completed"] == (1 if same_rule else 2)
    assert service.context(dates[0])["current_revision_no"] == (1 if same_rule else 2)


def test_quick_rule_validation_does_not_confirm_or_block_other_rule(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    first, second = _quick_rules(service)
    # 第一套缺少持仓成本，资金上限核对不完整；第二套仍可独立确认。
    service.initialize(dates[0], [{"stock_code": "600000.SH", "quantity": "100",
                                  "rule_id": first, "stock_rule_id": "stock-1"}], None, 0)
    with pytest.raises(ConflictError, match="本规则已有持仓"):
        service.quick_no_operation(first, dates[0])
    assert service.context(dates[0])["snapshot"] is None
    service.quick_no_operation(second, dates[0])
    assert service.summary(dates[0])["completed"] == 1
    with pytest.raises(ConflictError, match="本规则已有持仓"):
        service.quick_no_operation(first, dates[0])
    assert service.context(dates[0])["current_revision_no"] == 1
    with pytest.raises(NotFoundError):
        service.quick_no_operation("foreign-rule", dates[0])


def test_partial_quick_can_continue_formal_submit_and_withdraw(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    first, second = _quick_rules(service)
    service.initialize(dates[0], [], "100000", 0)
    service.quick_no_operation(first, dates[0])
    operation = dict(_operation(dates[0]), event_id="after-quick", rule_id=second)
    saved = service.submit(dates[0], submit_payload(service.context(dates[0]), [operation]))
    assert saved["confirmed_rule_ids"] == sorted([first, second])
    assert len(saved["positions"]) == 1 and saved["positions"][0]["quantity"] == "1000"
    assert service.summary(dates[0])["completed"] == 2
    with pytest.raises(ConflictError, match="已有成交"):
        service.quick_no_operation(second, dates[0])
    assert service.quick_no_operation(first, dates[0])["idempotent"]
    service.withdraw(dates[0], service.context(dates[0])["account_revision"])
    assert service.summary(dates[0])["completed"] == 0
    service.quick_no_operation(second, dates[0])
    assert service.summary(dates[0])["completed"] == 1
    assert service.context(dates[0])["snapshot"]["confirmed_rule_ids"] == [second]


def test_quick_uninitialized_foreign_and_older_pending_date_are_closed(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    first, second = _quick_rules(service)
    with pytest.raises(ConflictError, match="初始化"):
        service.quick_no_operation(first, dates[0])
    service.initialize(dates[0], [], None, 0)
    foreign = ledger(pg, market, owner=f"foreign_{uuid4().hex}")
    try:
        with pytest.raises(ConflictError, match="初始化"):
            foreign.quick_no_operation(first, dates[0])
    finally:
        pg.execute("DELETE FROM trade_discipline_account WHERE tenant_id=%s AND owner_user_id=%s",
                   list(foreign.repo.owner))
    service.quick_no_operation(first, dates[0])
    service.quick_no_operation(first, dates[1])
    with pytest.raises(ConflictError, match="最新交易日"):
        service.quick_no_operation(second, dates[0])


def test_legacy_snapshot_without_confirmation_fields_keeps_original_completion(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    first, second = _quick_rules(service)
    service.initialize(dates[0], [], None, 0)
    saved = service.submit(dates[0], submit_payload(service.context(dates[0]), []))
    legacy = {key: value for key, value in saved.items()
              if key not in {"confirmed_rule_ids", "submission_source", "revision_no"}}
    for evaluation in legacy["evaluations"]:
        evaluation.pop("confirmed")
    # 用不可变新修订模拟升级前格式，不改写真实历史或任何非本例归属。
    with service.repo.transaction() as conn:
        service.repo.account(conn, lock=True)
        service.repo.save(conn, dates[0], 2, uuid4().hex, "legacy-fixture", legacy)
    assert service.summary(dates[0])["completed"] == 2
    for rid in (first, second):
        assert service.quick_no_operation(rid, dates[0])["idempotent"]
    assert service.context(dates[0])["current_revision_no"] == 2


def test_context_batches_daily_st_display_for_saved_omissions_and_adjustments(pg, market, monkeypatch):
    from backend.services.stock_st_status import StockSTStatusService
    from backend.tests.test_st_status_pipeline import _fact

    dates = _seed_market(market)
    market.execute("INSERT INTO stock_basic(code,name,board) VALUES ('600001.SH','第二只','主板')")
    StockSTStatusService(market).upsert_facts([
        _fact("600000.SH", dates[0], False), _fact("600001.SH", dates[0], True),
        _fact("600000.SH", dates[1], True),
    ], change_reason="test_display")
    service = ledger(pg, market)
    first, second = _quick_rules(service)
    context = service.initialize(dates[0], [], None, 0)
    content = submit_payload(context, [{
        "event_id": "display-dividend", "kind": "cash", "adjustment_type": "dividend",
        "stock_code": "600001.SH", "amount": "100", "note": "分红", "display_order": 1,
        "operated_at": f"{dates[0]}T10:00:00+08:00",
    }])
    content["omissions"] = [{"kind": "missed_buy", "stock_code": "600000.SH", "rule_id": rid}
                            for rid in (first, second)]
    saved = service.submit(dates[0], content)
    calls = []
    original = service.discipline._st_statuses

    def read_statuses(trade_date, codes):
        calls.append((trade_date, codes))
        return original(trade_date, codes)

    monkeypatch.setattr(service.discipline, "_st_statuses", read_statuses)
    loaded = service.context(dates[0])
    options = {row["code"]: row for row in loaded["stock_options"]}
    assert calls == [(dates[0], ["600000.SH", "600001.SH"])]
    assert options["600000.SH"]["is_st"] is False
    assert options["600001.SH"]["is_st"] is True
    assert options["600000.SH"]["st_as_of_date"] == dates[0].isoformat()
    assert options["600000.SH"]["name"] == "浦发银行"
    assert loaded["snapshot"] == {key: value for key, value in saved.items() if key != "revision_no"}
    assert service.repo.day(dates[0])["snapshot"] == loaded["snapshot"]
    assert service.revisions(dates[0], 1)["stock_options"] == loaded["stock_options"]
    assert service.context(dates[1])["stock_options"] == []


def test_real_service_initialization_idempotency_amendment_and_latest_day(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    rule_id = _published_rule(service.discipline)
    context = service.initialize(dates[0], [], "100000", 0)
    operation = dict(_operation(dates[0]), event_id="actual-fill", rule_id=rule_id)
    payload = submit_payload(context, [operation])
    first = service.submit(dates[0], payload)
    assert first["positions"][0]["quantity"] == "1000"
    assert first["buy_amount"] == "10123.40"
    assert service.submit(dates[0], payload)["idempotent"]
    changed = dict(payload, review_note="不同内容")
    with pytest.raises(ConflictError, match="不同内容"):
        service.submit(dates[0], changed)
    context = service.context(dates[0])
    operation["quantity"] = "2000"
    amended = service.submit(dates[0], submit_payload(context, [operation]))
    assert amended["positions"][0]["quantity"] == "2000"
    assert service.revisions(dates[0], 1)["snapshot"]["positions"][0]["quantity"] == "1000"
    next_day = service.context(dates[1])
    service.submit(dates[1], submit_payload(next_day, []))
    assert not service.context(dates[0])["can_edit"]
    with pytest.raises(ConflictError, match="最新交易日"):
        service.submit(dates[0], submit_payload(service.context(dates[0]), []))
    context = service.context(dates[1])
    service.withdraw(dates[1], context["account_revision"])
    assert service.context(dates[0])["can_edit"]


def test_cross_owner_and_uninitialized_are_closed(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    service.initialize(dates[0], [], None, 0)
    foreign = ledger(pg, market, owner=f"foreign_{uuid4().hex}")
    assert foreign.context(dates[0])["initialized_on"] is None
    with pytest.raises(ValidationError, match="初始化"):
        foreign.submit(dates[0], submit_payload(foreign.context(dates[0]), []))
    # 失败写入只创建本例临时账户身份，按精确归属清除。
    pg.execute("DELETE FROM trade_discipline_account WHERE tenant_id=%s AND owner_user_id=%s",
               list(foreign.repo.owner))


def test_rebuild_all_owners_in_isolated_schema_preserves_latest_and_drafts(pg):
    """全用户重置仅在本例独立模式演练，绝不清理共享开发库真实用户。"""
    from psycopg import sql

    from backend.devtools.trade_discipline_reset import _rebuild
    from backend.storage.pg_ddl import _ASSET_TABLES
    from backend.tests.test_trade_discipline_t3 import _rule_payload

    schema = f"pytest_ledger_reset_{uuid4().hex}"
    with pg.transaction() as conn:
        conn.execute(sql.SQL("CREATE SCHEMA {}").format(sql.Identifier(schema)))
        conn.execute(sql.SQL("SET LOCAL search_path TO {},public").format(sql.Identifier(schema)))
        for name, ddl in _ASSET_TABLES.items():
            if name.startswith("trade_discipline_"):
                conn.execute(ddl)
        for owner, status in (("one", "active"), ("two", "archived")):
            repo = TradeLedgerRepository(pg, tenant_id="isolated", owner_user_id=owner)
            conn.execute("INSERT INTO trade_discipline_rule(id,tenant_id,owner_user_id,status) "
                         "VALUES ('same-id','isolated',%s,'unpublished')", [owner])
            version = _rule_payload()
            version["normalized_name"] = "first"
            repo.insert_version(conn, "same-id", 1, version)
            version.update(name=f"{owner}-latest", normalized_name=f"{owner}-latest")
            repo.insert_version(conn, "same-id", 2, version)
            repo.update_lifecycle(conn, "same-id", status=status, name=version["name"],
                                  normalized_name=version["normalized_name"], latest_version_no=2)
            conn.execute("INSERT INTO trade_discipline_rule_draft "
                         "(tenant_id,owner_user_id,rule_id,draft_revision,source_version_no) "
                         "VALUES ('isolated',%s,'same-id',1,2)", [owner])
        conn.execute("CREATE TABLE unrelated_business(value TEXT)")
        conn.execute("INSERT INTO unrelated_business VALUES ('keep')")
        result = _rebuild(conn, pg, DAY)
        assert result["owners"] == result["retained_rules"] == 2
        rows = conn.execute("SELECT owner_user_id,name,version_no FROM trade_discipline_rule_version "
                            "ORDER BY owner_user_id").fetchall()
        assert rows == [("one", "one-latest", 1), ("two", "two-latest", 1)]
        assert conn.execute("SELECT status FROM trade_discipline_rule ORDER BY owner_user_id").fetchall() == [
            ("active",), ("archived",),
        ]
        assert conn.execute("SELECT source_version_no,draft_revision FROM trade_discipline_rule_draft").fetchall() == [(1, 2), (1, 2)]
        assert conn.execute("SELECT value FROM unrelated_business").fetchone()[0] == "keep"
        conn.execute(sql.SQL("DROP SCHEMA {} CASCADE").format(sql.Identifier(schema)))


def test_one_trade_can_be_checked_by_two_rules_without_double_posting(pg, market):
    from backend.tests.test_trade_discipline_t3 import _rule_payload

    dates = _seed_market(market)
    service = ledger(pg, market)
    first_rule = _published_rule(service.discipline)
    second_rule = service.discipline.create_rule(_rule_payload("第二套纪律"))["id"]
    service.discipline.publish_rule(second_rule, expected_revision=1)
    context = service.initialize(dates[0], [], "100000", 0)
    operation = dict(_operation(dates[0]), event_id="one-real-trade", rule_id=first_rule,
                     rule_checks=[{"rule_id": second_rule, "stock_rule_id": "stock-1",
                                   "action_rule_id": "buy-1", "action_matches": False}])
    payload = submit_payload(context, [operation])
    result = service.submit(dates[0], payload)
    assert len(result["events"]) == 1
    assert result["positions"][0]["quantity"] == "1000"
    assert {row["rule_id"]: row["assessment"] for row in result["evaluations"]} == {
        first_rule: "complied", second_rule: "breached",
    }
    assert result["assessment"] == "breached"
    assert service.submit(dates[0], payload)["idempotent"]


def test_representative_day_load_calculate_and_persist_thousand_fills(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    rule_id = _published_rule(service.discipline)
    context = service.initialize(dates[0], [{"stock_code": "600000.SH", "quantity": "5000",
                                           "cost": "40000", "rule_id": rule_id,
                                           "stock_rule_id": "stock-1"}], "100000", 0)
    events = [dict(_operation(dates[0], side="buy" if i % 2 == 0 else "sell"),
                   event_id=f"fill-{i}", rule_id=rule_id, price="10", quantity="1", fee="0",
                   display_order=i + 1) for i in range(1000)]
    result = service.submit(dates[0], submit_payload(context, events))
    assert len(result["events"]) == 1000
    assert result["positions"][0]["quantity"] == "5000"
    assert result["cash"] == "100000.00"
    assert result["buy_amount"] == result["sell_amount"] == "5000.00"
    saved = service.revisions(dates[0], 1)["snapshot"]
    assert len(saved["events"]) == 1000
    assert saved["assessment"] == "complied"
    history = service.repo.history()
    assert history["list"][0]["snapshot"]["operation_count"] == 1000
    assert history["list"][0]["snapshot"]["events"] == []


def test_computed_amount_overflow_is_input_error():
    with pytest.raises(ValidationError, match="成交金额"):
        calculate_day([], [event(price="9999999999999999", quantity="9999999999999999")], DAY)


def test_dividend_is_separate_from_capital_and_needs_stock(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    context = service.initialize(dates[0], [], "1000", 0)
    operation = dict(event(kind="cash", adjustment_type="dividend", direction="in",
                           amount="25", note="现金分红"), operated_at=f"{dates[0]}T10:00:00+08:00")
    operation.pop("stock_code")
    with pytest.raises(ValidationError, match="股票"):
        service.submit(dates[0], submit_payload(context, [operation]))
    operation["stock_code"] = "600000.SH"
    result = service.submit(dates[0], submit_payload(context, [operation]))
    assert result["cash"] == "1025.00"
    assert result["dividend"] == "25.00"
    assert result["capital_flow"] == result["buy_amount"] == "0.00"


def test_supplemental_stock_condition_false_is_breach(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    rule_id = _published_rule(service.discipline)
    context = service.initialize(dates[0], [], None, 0)
    operation = dict(_operation(dates[0]), event_id="stock-extra-check", rule_id=rule_id,
                     stock_matches=False)
    result = service.submit(dates[0], submit_payload(context, [operation]))
    assert result["assessment"] == "breached"
    assert "不符合补充选股条件" in result["events"][0]["issues"]


def test_context_before_opening_date_does_not_expose_future_positions(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    service.initialize(dates[1], [{"stock_code": "600000.SH", "quantity": "100", "cost": "1000"}], "500", 0)
    earlier = service.context(dates[0])
    assert earlier["positions"] == earlier["opening_positions"] == []
    assert earlier["cash"] is earlier["opening_cash"] is None
    assert not earlier["can_edit"]


def test_opening_same_stock_can_split_by_rule_but_count_only_once():
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "cost": "900", "rule_id": "one", "stock_rule_id": "s"},
                               {"stock_code": "A", "quantity": "200", "cost": "2000", "rule_id": "two", "stock_rule_id": "s"}])
    result = calculate_day(opening, [event(side="sell", quantity="150", rule_id="two", stock_rule_id="s")], DAY)
    assert result["peak_positions"] == 1
    assert [(p["rule_id"], p["quantity"]) for p in result["positions"]] == [("one", "100"), ("two", "50")]
    assert result["realized_pnl"] == "0.00"
    with pytest.raises(ValidationError, match="不能重复"):
        prepare_opening([opening[0], opening[0]])


@pytest.mark.parametrize("side,delta,expected", [("sell", "150", ["50.0000", "100.0000"]),
                                                 ("buy", "300", ["200.0000", "400.0000"])])
def test_split_preserves_cost_and_allocates_quantity_across_groups(side, delta, expected):
    opening = prepare_opening([
        {"stock_code": "A", "quantity": "100", "cost": "1000", "rule_id": "one"},
        {"stock_code": "A", "quantity": "200", "cost": None, "rule_id": "two"},
    ])
    result = calculate_day(opening, [event(kind="position", adjustment_type="split", side=side,
                                           quantity=delta, amount=None, note="拆并股")], DAY, opening_cash="500")
    assert [p["quantity"] for p in result["positions"]] == expected
    assert [p["available_quantity"] for p in result["positions"]] == expected
    assert [p["cost"] for p in result["positions"]] == ["1000.00", None]
    assert result["cash"] == "500.00"
    assert result["buy_amount"] == result["sell_amount"] == "0.00"
    assert result["calculation_version"] == "ledger-v4"


def test_split_keeps_new_bought_shares_unavailable_and_rejects_zero_position():
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "cost": "1000"}])
    result = calculate_day(opening, [event(), event(kind="position", adjustment_type="split", side="sell",
                          order=2, quantity="100", amount=None, note="合股")], DAY)
    assert result["positions"][0]["quantity"] == "100"
    assert result["positions"][0]["available_quantity"] == "50.0000"
    assert result["positions"][0]["cost"] == "2000.00"
    for quantity, amount in (("100", None), ("50", "100")):
        with pytest.raises(ValidationError, match="拆并股"):
            calculate_day(opening, [event(kind="position", adjustment_type="split", side="sell",
                                         quantity=quantity, amount=amount, note="合股")], DAY)


def test_partial_sell_does_not_count_existing_buy_limit_breach_again():
    rule = {"rule_id": "r", "version_no": 1, "name": "纪律", "max_positions": 1}
    opening = prepare_opening([{"stock_code": "A", "quantity": "100", "cost": "1000", "rule_id": "r"}])
    result = calculate_day(opening, [event("B", rule_id="r"),
                                    event("A", side="sell", order=2, rule_id="r", quantity="50")], DAY, rules=[rule])
    evaluation = result["evaluations"][0]
    assert evaluation["assessment"] == "partial"
    assert evaluation["breached_count"] == evaluation["compliant_count"] == 1
    assert evaluation["issues"] == []


def test_non_trade_adjustments_reject_trade_checks_and_incomplete_group(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    rule_id = _published_rule(service.discipline)
    context = service.initialize(dates[0], [], None, 0)
    adjustment = dict(event(kind="cash", adjustment_type="deposit", direction="in", amount="50", note="入金"),
                      operated_at=f"{dates[0]}T10:00:00+08:00")
    adjustment["rule_checks"] = [{"rule_id": rule_id, "stock_rule_id": "stock-1", "action_rule_id": "buy-1"}]
    with pytest.raises(ValidationError, match="非交易调整"):
        service.submit(dates[0], submit_payload(context, [adjustment]))
    adjustment.update(kind="position", adjustment_type="transfer", rule_id=rule_id, rule_checks=[])
    with pytest.raises(ValidationError, match="分组"):
        service.submit(dates[0], submit_payload(context, [adjustment]))
    assert service.context(dates[0])["current_revision_no"] == 0


def test_opening_rejects_disabled_stock_group(pg, market):
    from backend.tests.test_trade_discipline_t3 import _rule_payload

    dates = _seed_market(market)
    service = ledger(pg, market)
    payload = _rule_payload()
    payload["stock_rules"].append({**payload["stock_rules"][0], "detail_id": "disabled",
                                  "name": "已停用分组", "display_order": 2, "enabled": False})
    rule_id = service.discipline.create_rule(payload)["id"]
    service.discipline.publish_rule(rule_id, expected_revision=1)
    with pytest.raises(ValidationError, match="启用"):
        service.initialize(dates[0], [{"stock_code": "600000.SH", "quantity": "100",
                           "rule_id": rule_id, "stock_rule_id": "disabled"}], None, 0)
    assert service.context(dates[0])["initialized_on"] is None


def test_withdrawn_day_is_auditable_but_excluded_by_default(pg, market):
    dates = _seed_market(market)
    service = ledger(pg, market)
    context = service.initialize(dates[0], [], None, 0)
    service.submit(dates[0], submit_payload(context, []))
    service.withdraw(dates[0], service.context(dates[0])["account_revision"])
    assert service.repo.history()["total"] == 0
    history = service.repo.history(include_withdrawn=True)
    assert history["total"] == 1
    assert history["list"][0]["withdrawn"] is True
    assert service.revisions(dates[0], 1)["snapshot"]["events"] == []
    assert service.context(dates[0])["latest_trade_date"] is None


def test_rule_resolution_uses_same_database_snapshot_as_account(pg, market):
    from backend.storage.pg_client import PostgresClient
    dates = _seed_market(market)
    service = ledger(pg, market)
    with service.repo.transaction() as conn:
        conn.execute("SET TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY")
        service.repo.account(conn)  # 固定读快照，随后在另一连接发布不能穿透当前快照。
        # 同一客户端的嵌套事务现在复用连接；用独立客户端提交才能模拟并发发布。
        writer = PostgresClient(pg.conninfo)
        try:
            rule_id = _published_rule(ledger(writer, market).discipline)
        finally:
            writer.close()
        assert service._rules(dates[0], conn) == []
    assert service.context(dates[0])["rules"][0]["rule_id"] == rule_id


def test_rule_scoped_limits_preview_save_amend_and_history(pg, market):
    from backend.tests.test_trade_discipline_t3 import _rule_payload

    dates = _seed_market(market)
    for code in ("600001.SH", "600002.SH"):
        market.execute("INSERT INTO stock_basic(code,name,board) VALUES (?,?,'主板')", [code, code])
        market.execute("INSERT INTO daily_bar(code,trade_date) VALUES (?,?)", [code, dates[0]])
    service = ledger(pg, market)
    rule_ids = []
    for name in ("分红纪律", "趋势纪律"):
        rule_id = service.discipline.create_rule(dict(_rule_payload(name), max_positions=1))["id"]
        service.discipline.publish_rule(rule_id, expected_revision=1)
        rule_ids.append(rule_id)
    context = service.initialize(dates[0], [], None, 0)
    events = [dict(_operation(dates[0]), event_id=f"scoped-{index}", rule_id=rid,
                   stock_code=code, display_order=index + 1)
              for index, (rid, code) in enumerate(zip(rule_ids, ("600000.SH", "600001.SH"), strict=True))]
    content = submit_payload(context, events)
    preview = service.submit(dates[0], content, preview=True)
    assert preview["assessment"] == "complied"
    assert preview["peak_positions"] == 2
    assert [r["peak_positions"] for r in preview["evaluations"]] == [1, 1]
    saved = service.submit(dates[0], content)
    assert saved["evaluations"] == preview["evaluations"]
    assert saved["calculation_version"] == "ledger-v4"
    original = service.revisions(dates[0], 1)["snapshot"]
    events.append(dict(_operation(dates[0]), event_id="scoped-extra", rule_id=rule_ids[0],
                       stock_code="600002.SH", display_order=3))
    revised = service.submit(dates[0], submit_payload(service.context(dates[0]), events))
    results = {row["rule_id"]: row for row in revised["evaluations"]}
    assert results[rule_ids[0]]["peak_positions"] == 2
    assert results[rule_ids[0]]["assessment"] == "partial"
    assert results[rule_ids[1]]["peak_positions"] == 1
    assert results[rule_ids[1]]["assessment"] == "complied"
    assert revised["events"][1]["issues"] == []
    assert revised["events"][2]["issues"] == ["本规则持仓2只，超过上限1只"]
    assert service.revisions(dates[0], 1)["snapshot"] == original
    assert {row["rule_id"]: row["assessment"] for row in service.summary(dates[0])["rules"]} == {
        rule_ids[0]: "partial", rule_ids[1]: "complied",
    }


def test_buy_and_sell_fees_are_allocated_once_to_cost_cash_and_profit():
    bought = calculate_day([], [event(quantity="100", price="10", fee="5")], DAY, opening_cash="2000")
    assert bought["positions"][0]["cost"] == "1005.00"
    assert bought["cash"] == "995.00"
    # 估值使用真实服务入口，确认浮动盈亏以含买入费用的剩余成本为基准。
    import pandas as pd

    class Quotes:
        def query_df(self, _sql, _params):
            return pd.DataFrame([{"code": "A", "trade_date": DAY, "close": 11}])

    service = TradeLedgerService.__new__(TradeLedgerService)
    service.discipline = type("Discipline", (), {"market": Quotes()})()
    marked = service._marked_positions(bought["positions"], DAY, {"A": Decimal(0)})
    assert marked[0]["market_value"] == "1100.00"
    assert marked[0]["unrealized_pnl"] == "95.00"
    sold = calculate_day(bought["positions"], [event(side="sell", quantity="40", price="12", fee="2")],
                         DAY, opening_cash=bought["cash"])
    assert sold["positions"][0]["cost"] == "603.00"
    assert sold["realized_pnl"] == "76.00"  # 480 - 2 - 402（402中包含已分摊买入费用2元）
    assert sold["cash"] == "1473.00"
    assert sold["net_outflow"] == "-478.00"
    marked = service._marked_positions(sold["positions"], DAY, {"A": Decimal(sold["realized_pnl"])})
    assert marked[0]["market_value"] == "660.00"
    assert marked[0]["unrealized_pnl"] == "57.00"
    assert marked[0]["total_pnl"] == "133.00"
    assert sold["realized_pnl"] == "76.00"


def test_position_total_profit_includes_sales_and_only_current_valid_revisions(pg, market):
    _seed_market(market)
    code = "603706.SH"
    market.execute("INSERT INTO stock_basic(code,name,board) VALUES (?,?,'主板')", [code, "东方环宇"])
    fills = [(13, "buy", "100", "28.20"), (16, "buy", "100", "25.49"),
             (17, "buy", "100", "22.48"), (18, "buy", "100", "20.92"),
             (19, "sell", "300", "21.70")]
    for day in (13, 16, 17, 18, 19, 20):
        target = date(2026, 11, day)
        market.execute("INSERT INTO trade_calendar(trade_date,is_open) VALUES (?,TRUE) "
                       "ON CONFLICT DO NOTHING", [target])
        close = "22.48" if day == 17 else "21.54"
        market.execute("INSERT INTO daily_bar(code,trade_date,close) VALUES (?,?,?)", [code, target, close])
    service = ledger(pg, market)
    service.initialize(date(2026, 11, 13), [], None, 0)
    last_fill = None
    for day, side, quantity, price in fills:
        target = date(2026, 11, day)
        last_fill = event(code, side, kind="trade", quantity=quantity, price=price, fee="5",
                          event_id=f"actual-{day}",
                          operated_at=f"{target}T14:00:00+08:00")
        service.submit(target, submit_payload(service.context(target), [last_fill]))
    target = date(2026, 11, 19)
    original = service.revisions(target, 1)["snapshot"]
    position = service.context(date(2026, 11, 20))["positions"][0]
    assert (position["quantity"], position["cost"], position["market_value"]) == ("100", "2432.25", "2154.00")
    assert position["unrealized_pnl"] == "-278.25"
    assert position["total_pnl"] == "-1070.00"
    assert service.context(date(2026, 11, 17))["positions"][0]["total_pnl"] == "-888.00"
    assert service.revisions(target, 1)["snapshot"] == original
    # 同日修正只替换有效成交，旧修订不累加；手工金额也必须按实际交割金额记账。
    revised = dict(last_fill, amount_mode="manual", amount="6540")
    service.submit(target, submit_payload(service.context(target), [revised]))
    assert service.context(target)["positions"][0]["total_pnl"] == "-1040.00"
    assert ledger(pg, market, owner="other").context(target)["positions"] == []
    other_tenant = TradeLedgerService(TradeLedgerRepository(pg, tenant_id="other", owner_user_id=TEST_OWNER), market)
    assert other_tenant.context(target)["positions"] == []
    service.withdraw(target, service.context(target)["account_revision"])
    position = service.context(target)["positions"][0]
    assert position["quantity"] == "400"
    assert position["total_pnl"] == "-1113.00"
    assert service.revisions(target, 1)["snapshot"] == original


@pytest.mark.parametrize("known_cost", [True, False])
def test_position_profit_includes_dividends_but_not_deposits_or_transfers(pg, market, known_cost):
    dates = _seed_market(market)
    service = ledger(pg, market)
    context = service.initialize(dates[0], [{"stock_code": "600000.SH", "quantity": "100",
                                          "cost_price": "10" if known_cost else None}], None, 0)
    market.execute("UPDATE daily_bar SET close=12 WHERE code='600000.SH'")
    events = [event("600000.SH", "sell", kind="trade", quantity="40", price="9", fee="2",
                    operated_at=f"{dates[0]}T10:00:00+08:00"),
              event("600000.SH", order=2, kind="cash", adjustment_type="dividend", amount="5", note="现金分红",
                    operated_at=f"{dates[0]}T10:01:00+08:00"),
              event(order=3, kind="cash", adjustment_type="deposit", amount="10000", note="入金",
                    operated_at=f"{dates[0]}T10:02:00+08:00"),
              event("600000.SH", order=4, kind="position", adjustment_type="transfer", side="sell",
                    quantity="10", note="转出不算卖出收益", operated_at=f"{dates[0]}T10:03:00+08:00")]
    service.submit(dates[0], submit_payload(context, events))
    # 余仓50股浮盈100，卖出亏42，分红5；入金和转出不创造盈亏。
    position = service.context(dates[1])["positions"][0]
    assert position["total_pnl"] == ("63.00" if known_cost else None)


def test_marked_positions_merge_stock_groups_without_double_counting_profit():
    import pandas as pd

    class Quotes:
        def query_df(self, _sql, _params):
            return pd.DataFrame([{"code": "A", "trade_date": DAY, "close": 12}])

    service = TradeLedgerService.__new__(TradeLedgerService)
    service.discipline = type("Discipline", (), {"market": Quotes()})()
    positions = prepare_opening([
        {"stock_code": "A", "quantity": "100", "cost": "1000", "rule_id": "r1"},
        {"stock_code": "A", "quantity": "200", "cost": "2200", "rule_id": "r2"},
    ])
    marked = service._marked_positions(positions, DAY, {"A": Decimal(-500)})
    assert len(marked) == 1
    assert marked[0]["quantity"] == marked[0]["available_quantity"] == "300"
    assert marked[0]["cost"] == "3200.00"
    assert marked[0]["total_pnl"] == "-100.00"
    assert marked[0]["rule_ids"] == ["r1", "r2"]
    assert positions[0]["quantity"] == "100"  # 展示汇总不能改变原始分组账本。
    assert service._marked_positions(positions, DAY, {})[0]["total_pnl"] is None
