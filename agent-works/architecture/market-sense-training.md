# 盘感训练

盘感训练通过随机股票盲测、逐日揭示与人工交易，形成回合结算和跨局成长记录。本文说明回合状态、撮合、复权基准及资产读写；训练与策略回测使用各自的成交时点。

参考：[回测](backtest.md) · [ST 与市场规则](st-status.md) · [权限与租户](system-rbac-tenant.md) · [设计规范](../../DESIGN.md)。

## 核心技术

**回合固定复权基准（关键设计）**。训练撮合与回测不同：回测用 hfq（后复权单调无需 rebase），训练需要在进行中实时展示价格且 K 线不能跳变。解决方案：每回合在开局时取 `start_date` 当日 `adj_factor_clean` 固定为 `base_factor`（`training_service.py`），回合内所有 OHLC 均按 `raw_price × (factor / base_factor)` 缩放——即以 start_date 为基准的前复权。好处：① 价格绝对值在回合内稳定，无跳变；② 用原始价判涨跌停，不受复权干扰；③ 回合结束后回看与训练时所见价位一致。

**买 T+0 / 卖 T+1 撮合模型（贴近真实 + 防未来）**。区分买卖时点，匹配 A 股交易制度（当日可买、当日买入次日才可卖）：

- **买入 T+0（`_execute_buy_now`）**：用户在 cursor 日（含当日收盘）尾盘决策买入，**当日即按收盘价即时成交**。用**原始收盘价**调 `broker.can_buy_at_open` 判收盘是否封涨停（封板买不到），通过后按前复权展示价计费、更新 cash/pos，插 `training_trade`（决策日=成交日=cursor_date）。成交价是已发生的当日收盘价，非未来函数。
- **卖出 T+1（`place_intent` → `_settle_pending`）**：当日提交卖出意图（手数+理由），序列化为 JSON 存入 `training_round.pending`，**不立即成交**。揭示下一日（`reveal`）时调 `_settle_pending`：取 next_date 原始行情，用**原始价**调 `broker.can_sell_at_open` 判可成交（开盘封跌停无法成交），通过后按前复权展示价计费、插 `training_trade`。成交价取"揭示那一刻"才知道的次日开盘价，无法预知；当日买入的仓位最早次日开盘卖出，天然满足 T+1。

`_settle_pending` 仍保留 buy 分支，仅兼容历史遗留的 buy pending（按次日开盘价结算），新会话买入不再走此路径（`training_service.py`）。

**盲测脱敏（双层保护）**。① 服务层：`_bars_for_view(reveal_dates=False)`（`training_service.py`）将 `date` 字段替换为相对日标签 `D±N`，response 中不含 `code`/`name`/真实日期；`get_view`（running 态）固定走脱敏路径，仅 `get_detail`（completed 态）才展示真实身份。② API 层：`reveal` 接受 `cursor_idx` 乐观校验——前端已知的游标与服务端不符则拒绝，防多标签页并发推进导致状态错乱（`training_service.py`）。盲测阶段仍返回回合所属**板块（主板/创业板/科创板）**：其为宽泛分类且与选股过滤同口径，不指向具体个股，供训练台标注用。

**点时安全 K 线**。`_bars_for_view` 查询条件严格为 `trade_date <= cursor_date`（`training_service.py`），从不返回 cursor 之后的 bar；`adj_factor_clean` 用 `COALESCE(adj_factor_clean, adj_factor)` 兜底，与全系统口径一致（`qfq-factor-rootfix` 规范）。

**训练 MACD 脱敏附带**。`_bars_for_view` 末尾对返回 bars 的脱敏前复权 close 直接计算 `compute_macd`（12/26/9，严格后向），每根 bar 附 `macd_diff/macd_dea/macd_hist`（保留 3 位小数，暖机不足为 null）与 `macd_golden_cross/macd_dead_cross`（金叉/死叉信号，个股详情 MACD 面板同款）。不在前端走 `/api/stocks/{code}/indicators`（会按真实 code 查询，泄盲测身份）；数值与真实 qfq 有基准差异但方向/形态一致，训练中与结算回看共用。

**综合评分公式**（`_settle_session`，`training_service.py`）：
```
score = 超额收益得分×0.40 + 绝对收益得分×0.25 + 回撤控制得分×0.20 + 胜率得分×0.15
```
各维度线性映射到 0~100：超额 = `clamp01((ret - bench + 0.10) / 0.20)`，绝对 = `clamp01((ret + 0.20) / 0.40)`，回撤 = `clamp01((mdd + 0.25) / 0.25)`，胜率 = `win_rate`。评级阈值 S≥90 / A≥80 / B≥70 / C≥60 / D<60。multi 模式各回合独立账户，整局收益取各回合平均。

**资金曲线回放**（`_round_equity_curve`，`training_service.py`）：按成交记录逐日模拟 cash 与 pos 变化，用前复权收盘价估值；最大回撤 `_max_drawdown`（`training_service.py`）按峰值跌幅算，供结算统计与评分使用。

**随机抽样校验**（`create_session`）：最大重试 80 次（`MAX_PICK_RETRY`），每次随机起点 → `MarketRepository.get_universe_asof` 取当日候选池 → 校验：起点前 ≥60 历史交易日（`MIN_HISTORY`）、起点后有 ≥window_days 连续交易日数据、窗口内不退市；multi 模式用 `used_codes` 集合去重。

训练默认硬性股票池来自 `get_effective_settings().universe`，前端只显式暴露“排除 ST”和“板块”两个筛选项。ST 过滤和训练撮合的涨跌停比例均读取 `stock_st_status_daily` 准确点时事实；缺失、非权威或刷新未发布时失败关闭：

| 规则 | 默认值 / 口径 |
|------|---------------|
| 板块 | 主板、创业板、科创板；不含北交所 |
| ST | 默认排除 ST；前端可关闭 |
| 上市天数 | 默认至少 60 个交易日 |
| 当日可用行情 | 起点日必须有 `daily_bar`，停牌或无行情不会入池 |
| 一字涨停 | 默认排除开盘一字涨停股（`is_one_word=true` 且 `limit_status=1`） |
| 流通市值 | 默认 `5e9 <= float_mv <= 4e10` |
| 数据窗口 | 起点前历史 ≥60 日，起点后可揭示窗口 ≥配置的 `window_days` |

---

## 业务架构

训练从建局到揭晓按以下状态推进。

```
create_session()
  → training_session (running, cur_round=0)
  → N × training_round (first: running, rest: pending)
  → get_view()  ← 返回首回合盲测视图

──── 回合内循环 ────
place_intent(buy)                       place_intent(sell)
  → _execute_buy_now()                    → training_round.pending = {sell, hands, reason}
    ← 当日收盘价即时成交（T+0）            → 校验持仓
    → training_trade (INSERT)
    → training_round (UPDATE cash/pos)

reveal()
  → _settle_pending()  ← next_date 开盘价结算 pending 卖出（T+1）/失败
    → training_trade (INSERT)
    → training_round (UPDATE cash/pos)
  → cursor_date 前移, cursor_idx+1
  → 返回新 K 线 + fill_msg

settle_round()  ← 到达末日后触发
  → 强制平仓 (auto_close=True)
  → 计算 round_return + benchmark_return
  → 推进 cur_round 或触发 _settle_session()
──────────────────

_settle_session()
  → 汇总各回合 → 评分/评级 → completed
  → get_detail()  ← 揭晓真实身份，返回完整详情
```

训练命令由[训练路由](../../backend/api/training.py)接入。未成交的卖出意图可撤销。窗口按个股实际交易日推进，自然跳过停牌日。结算时先清除待处理意图，若缺行情或开盘封跌停，则返回未成交原因，现金与持仓不变，订单不会自动重挂。
**涉及表**（当前事实源为 `backend/storage/pg_ddl.py` 的 `DDL_TRAINING_SESSION`、`DDL_TRAINING_ROUND`、`DDL_TRAINING_TRADE`；`backend/storage/ddl.py` 仅保留迁移用旧 DuckDB 定义）：
- `training_session`：一局训练，含配置快照（mode/n_rounds/window_days/initial_capital/filters/fee_enabled）、运行状态（status/cur_round）、汇总指标（total_return/score/grade/win_rate/max_drawdown/n_trades）、复盘笔记（review_note）。
- `training_round`：一个回合，含真实股票信息（code/start_date/end_date，running 态对前端不可见）、`base_factor`（复权基准）、`price_limit_pct`（涨跌停板块倍率）、实时账户状态（cash/pos_shares/pos_cost/pos_avg_price/realized_pnl）、pending JSON（T+1 意图）、游标（cursor_date/cursor_idx）。
- `training_trade`：逐笔成交，含 decide_date（决策日）/ fill_date（成交日）/ rel_day（相对日，盲测展示用）/ 前复权展示价 / 手数 / 费用 / pnl / return_pct / reason / auto_close。

三表均带 `tenant_id + owner_user_id`：主键依次为 `(tenant_id, owner_user_id, id)`、`(tenant_id, owner_user_id, session_id, seq)`、`(tenant_id, owner_user_id, session_id, round_seq, seq)`。会话、回合和成交关联以及读写均必须携带同一归属。

[视图契约](../../frontend/src/api/training.ts)按会话状态隔离数据。

- `RunningView`：running 态视图，`round` 字段中含脱敏 bars（相对日标签）+ markers + 账户状态 + 板块（宽泛分类），无 code/name/真实日期。
- `DetailView`：completed 态视图，`rounds` 数组含真实身份 + 真实日期 + equity_curve，交易记录含 decide_date/fill_date。

## 默认值与历史边界

- `usePageSettings` 保存训练默认值。本局模式和板块从默认值派生，临时调整不回写。日期范围只对本局生效，留空使用全部历史。多只模式按回合数抽样，每回合重置资金。
- 训练复用 `config.backtest.cost` 费率和撮合判定，只读行情，不写回测资产。收益基准是本回合满仓持有该股，不能替换为回测的对比指数。
- 完成后才能按真实身份复盘，复盘笔记可继续编辑。历史列表按时间倒序分页，成长曲线按完成时间升序统计整局评分和收益。删除一局会连同其回合和成交记录一起删除。
