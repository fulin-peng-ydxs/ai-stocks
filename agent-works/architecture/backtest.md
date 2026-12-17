# 回测

回测使用点时选股和事件驱动撮合，产出净值、绩效与逐笔成交，并通过分层命中率减同期全市场 base rate 衡量评分的预测力。本文解释输入、撮合记账、结果复用及评分验证。

参考：[技术指标](technical-indicators.md) · [ST 与市场规则](st-status.md) · [设计规范](../../DESIGN.md) · [项目命令与服务保护](../../AGENTS.md) · [E2E 指南](../e2e-automation/guide.md)。

## 核心技术

**事件驱动引擎（逐日先卖后买）**。`backend/backtest/engine.py::BacktestEngine.run` 按交易日逐日循环：执行日 `D` 成交的是信号日 `D-1` 做出的决策，`T` 日选股/卖出判定、`T+1` 开盘成交。每日四步：①评估并执行卖出；②选股+买入；③估值；④记账资金曲线。卖出在买入之前，先释放仓位再填新仓。

**撮合 Broker 与成本模型**。`backend/backtest/broker.py` 是防撮合失真的核心：
- 可成交性按传入的 `pct` 判定。`backend/market_rules.py::limit_prices` 用 `Decimal(..., ROUND_HALF_UP)` 按 `pre_close×(1±pct)` 取到分算涨跌停价；`can_buy_at_open` 要求开盘价严格低于涨停价（开盘即封涨停买不到），`can_sell_at_open` 要求开盘价严格高于跌停价（封死跌停卖不出）。`pct` 在 `engine._load_prices` 中通过共享 `backend.market_rules.price_limit_pct_for` 按代码、交易日、板块与准确点时 ST 事实生成；历史限幅与规则生效日统一见 [ST 架构](st-status.md)，不得把当前板块比例投影至全部历史。区间存在缺失、非权威事实或未发布刷新批次时回测直接失败，不按当前名称或默认非 ST 继续运行。回测签名中的 ST 数据版本保留事实更新时间的微秒精度并包含刷新发布状态，源端短时间内连续纠错后不会错误复用旧运行。
- 停牌（执行日无 bar）不可成交，触发卖出但封死/停牌 → 加入 `pending_sells` 顺延到下一可交易日（`BacktestEngine.run`）。
- 整手取整：买入按 100 股整手 floor，现金不足时逐步缩减 `lot_size`（`Broker.buy`）。
- 方向性滑点：买入价上浮 `×(1+slippage)`、卖出价下浮 `×(1-slippage)`（`Broker.buy/sell_all`）。
- 费用：佣金双边（费率/最低值取大）+ 印花税（仅卖）+ 过户费（`Broker._buy_costs/_sell_costs`）。默认参数见 `backend/config/settings.py::CostConfig`（佣金率 0.00025/最低 5 元、印花税 0.001、过户费 0.00001、滑点 0.002）。

**复权一致：后复权记账 + 原始价判可成交性**。`engine._load_prices` 与 `forward.compute_forward_returns` 统一消费 `backend/price_adjustment.py`：选择 `COALESCE(adj_factor_clean, adj_factor)` 后校验为正有限数，再计算后复权价格；输入缺失或非法时抛出 `DataQualityError`，不默认补 1。成交/估值/净值/收益率统一在后复权（hfq）基准下进行，无需随查询截止日重定基准；涨跌停可成交性仍用**原始** `open`/`pre_close` 判定，因为涨跌停是按原始价 round 到分的市场规则。批量读取和向量计算保留，不改成逐股查询。价格消费版本纳入新运行签名，旧用户回测资产不自动重算；消费与展示的完整契约见 [采集架构](stock-collection.md#价格消费与复权换算)。

**前向收益（hfq、无未来函数）**。`backend/backtest/forward.py::compute_forward_returns` 回答「信号后 N 日内最高摸到多少涨幅」：入场价取信号日**下一根可得 bar** 的 hfq 开盘价（`shift(-1)`，停牌自然顺延到复牌首日，与撮合一致），窗口 `[T+1..T+N]` 内 hfq high 的反向滚动最大。比值消去公共复权基准故等于真实复权收益；`adj_factor` 是历史已知值，用未来 N 日价格是「评估」而非「信号生成」，无未来函数。右沿数据不足完整 N 日窗口的信号标 `eval_<N>=False`（按市场日历判定），默认从命中率中排除以免低估。

**评分验证的分层超额 / base rate**。`backend/backtest/signal.py::SignalAnalyzer.analyze`：区间逐日全市场打分→分档（主升浪核心/龙头候选/观察），对每个 `(code, 信号日)` 算前向最大涨幅，`base_rate(N,X)` = 同期**全部已评分票**的无条件命中率，各分档命中率减 base rate 即**超额命中率**，并附样本量 `n` 与 `reliable`（`n≥min_samples`，默认 30）。base rate 必算——牛市里随便选都高命中，唯有超额能反映模型真实能力。base rate 口径含退市股（全市场截面派生），防幸存者偏差。

**防未来机制（贯穿）**。① `BacktestEngine.run` 保证 `T` 日决策、`T+1` 成交；② `_load_prices` 为卖出旧式信号 `below_ma` 计算后向滚动均线；③ `backend/backtest/precompute.py::HitPrecomputer` 虽用 `≤date_end` 全序列，但每个调仓日只读该日及之前的布尔值；④ 前向收益仅用于事后评估，不回流进信号。

**证券更码**。点时股票池与指标横截面统一读取 `backend/market_identity.py`，生效日前只纳入旧代码，当日起只纳入新代码；历史图表和暖机输入保留连续行情。更码日持仓沿用原股份、现金、成本和入场记录，不新增买卖或费用。新旧代码可能拥有不同后复权基准，撮合引擎仅使用生效日前共同交易日的原始收盘核验与有效因子比校准后续报价；锚点缺失或冲突时拒绝运行。T 日旧码选股与卖出条件仍在 T 日求值，T+1 按当日真实代码成交，延期卖出同步迁移。逐笔 `exit_detail` 保留原因及更码记录；前向收益跨更码时改用同一证券连续 HFQ 序列，不将旧码停止当成真实退市。身份版本纳入指标/评分缓存及新回测签名，既有用户历史记录保留。

**稳健性测试**。`backend/backtest/robustness.py` 复用 `BacktestService.run_strategy(persist=False)` 不污染历史：`param_sweep` 固定其它参数扫单参数多取值看绩效是否平滑；`in_out_sample` 区间一分为二做样本内外切分防过拟合；同期基准（默认中证 500，可选沪深 300、上证指数、科创 50、深证成指、创业板指）即天然对照组，超额即相对全市场的优势。

**性能优化**。① `HitPrecomputer` 一次批量读取有界历史行情，把 AST 的 expr 叶子算成 `(code,date)->bool` 查找表，并通过 `attach_range_columns` 一次补齐所有注册表 `ind` 叶子；绝对价格阈值表达式会在运行前按价格量纲明确拒绝，避免统一 qfq 基准导致静默误判。② 策略回测、买卖树和分层分析共享同一 `IndicatorEngine` 实例，区间快照及同一 `key+params` 表达式实例只计算一次。

## 业务架构

回测分两条路径（API `kind` 区分，见 `backend/api/backtest.py::BacktestRunIn`）：

**① 策略回测（`kind=strategy`）**——`BacktestEngine.run`。输入：筛选方案（候选池）+ 评分方案（排序）+ 买卖方案（买/卖/兜底）+ 本金/TopN/调仓周期/行业上限/基准。流程产出净值曲线、绩效、逐笔成交（含 `exit_reason` 与部分命中时的 `exit_detail` 命中指标标签）。当前回测页要求新运行明确选择评分方案和买卖方案；后端仍保留未传买卖方案时的旧式信号兼容能力，用于读取旧历史或内部调用。同时附带同区间的分层分析（`BacktestService.run_strategy`）。

**② 评分验证（`kind=score_check`，旧值 `signal` 兼容）**——`SignalAnalyzer.analyze`。输入：评分方案 + 持有期（horizons）+ 涨幅阈值（thresholds）。输出分层命中率与超额命中率，纯向量化、与卖出规则解耦，不涉及撮合/资金。

运行时按 `private / tenant / public` 可见性解析所用方案的真实 owner 和版本。公开方案优先传 opaque `profile_ref`，不能退回当前用户的同名私有 id。运行结果归当前执行者。

### 运行编排与签名去重

`backend/services/backtest_service.py::BacktestService.run_strategy/run_signal` 执行计算、绩效和分层分析并落库。`prepare` 通过 `_signature` 对日期、三类方案及版本、全部数值参数生成签名，查询同条件已完成历史，供页面选择“加载历史/重跑覆盖”。落库前 `_purge_signature` 清理同签名旧记录，使同一归属下每组条件只保留一份历史。

签名同时包含请求日期区间内的股本/市值修订版本 `capital_data_version`；修复后的新回测不复用旧输入结果。已保存回测报告保留原运行事实，须显式重跑才生成新结果。

### 发布、引用与并发保护

`backtest_run` 支持 `private|tenant|public`，非 owner 对其可见记录只读。发布到租户前要求引用方案至少租户可见，发布到全体前要求三类依赖全部公开。发布时将历史 params 和三类 profile 列的 legacy id 规范化为真实 owner 的 opaque `profile_ref`，刷新签名并清理同 owner 下的等价重复记录，避免复用时误读 viewer 的同名私有方案。公开 params 移除仅供审计的 `source_run_ref`，不泄漏不可见来源 run 标识。

发布与方案可见性收窄共用资产可见性锁。方案收窄时，在同一事务内将引用它且公开范围更大的回测降为 tenant/private，保留结果数据并消除并发发布窗口。

历史列表按规范化 ref 批量取方案名称和版本，避免逐行 `get_visible()`。详情从 `backtest_metrics/equity/trade` 取数时使用 run 的真实 `tenant_id + owner_user_id`，不得用 viewer 归属猜测从表。

**涉及表**（`backend/storage/pg_ddl.py`；`ddl.py` 为迁移保留的旧 DuckDB 定义）：
- `backtest_run`：任务，含 kind/三方案 id 及 version/signature/区间/params(JSON)/status/visibility/published_at/published_by。
- `backtest_trade`：逐笔成交，含 entry/exit 价（hfq 含滑点）、`exit_reason`、`exit_detail`、收益率/盈亏/持有日、买入时分档与排名（grade/entry_score/entry_rank/entry_pick_rank/entry_pool）。
- `backtest_equity`：逐日净值（equity/cash/position_value/n_positions/drawdown/benchmark_equity）。
- `backtest_metrics`：一行一 run 的绩效（total/annual return、max_drawdown、sharpe/calmar/sortino、win_rate、profit_factor 等，`backend/backtest/metrics.py`）+ 分层命中率 JSON（`hit_rate_by_grade`）。

**盈亏比特殊值**：`profit_factor` 为盈利合计 / 亏损绝对值合计；亏损合计不超过计算阈值且存在盈利时，计算值为无限，接口以 `null` 传输，前端显示 `∞`。没有盈利也没有亏损时返回 `0`，显示 `0.00`；有限值固定两位。旧结果没有提供该字段时才显示缺失值 `—`，不能把上述 `null` 业务哨兵当作缺失，也不能把原始 `Infinity` / `NaN` 直接透传到页面。

### 运行与历史的边界

[回测接口](../../backend/api/backtest.py)区分签名查重（`prepare`）、同步执行并保存（`run`）和不写历史的稳健性分析（`robust`）。历史按 kind 与可见来源隔离，详情使用 `run_ref`。仅 owner 可删除或改变可见性，只有完成态能公开。

`BacktestView.vue` 按 kind 隔离历史、请求代次和运行状态。新运行必须选择评分方案，策略回测还须选择买卖方案；任一运行参数或临时方案变化都会使旧结果与历史归属失效。运行前先调用 `prepare`，结果区分别承接初始空态、首次加载、失败重试和已有结果；刷新已有结果时保留其内容。

方案候选显示名称、版本、归属标签，技术 ref/id 只作为 value。mine 选值与外部运行快照分离：切回我的方案只释放运行快照，再选外部候选恢复“本次运行”展示，执行以快照 ref 为准；快照不可解析时阻止执行，重置参数清空会话候选。选股方案空值表达“不额外使用选股方案”，不解释为全市场候选。

### 历史查看、切换与复用

- 本人历史只取 `source=mine` 最近 100 条，不自动加载。租户及全体公开记录按 `source=tenant` 和 `source=public` 分开查询。
- 公开记录“加载查看”产生选择器外的只读快照，不写入 mine 候选；关闭时恢复此前表单、结果和运行按钮状态。从公开态切换 mine 记录须先成功取得详情，失败保留公开快照。
- 快速切换、加载中关闭和复用请求共用代次守卫；迟到响应不能覆盖当前上下文或另一 kind。
- 删除本人记录清除结果和来源、保留表单参数并回到未选择态，不载入下一条；确认和成功反馈须写明“参数保留”。移除外部方案预览则清空该外部参数，两种动作不能混用。
- 仅非 owner 的只读公开记录提供“复用参数”，明确转为 viewer 自己的重跑并记录审计；策略回测和评分验证均透传 `source_run_ref`。

## 候选池与验证母集

信号日按以下顺序约束候选池。初始资金影响仓位金额，调仓周期影响选股频率，基准只参与绩效比较。
| 阶段 | 默认规则 |
|------|----------|
| 评分候选截面 | 每个信号日取当日 `wide_snapshot`，即当日有日线且指标快照可计算的股票；选择评分方案时按该版本 `include_st` 决定 ST 是否进入排名，未选方案的旧固定模型兼容路径仍排除 ST；事实未就绪一律拒绝运行 |
| 筛选方案 | 如果选择筛选方案，则在评分候选中再与筛选命中取交集；不选择时不额外限制候选池 |
| 买入条件 | 如果选择买卖方案，则候选还必须命中买入条件树；买卖方案本身不保存独立股票池 |
| 默认不做 | 不套用训练股票池的板块、上市天数、流通市值、一字涨停过滤；这些需要写进筛选方案或买入条件 |
| 成交约束 | `T` 日决策、`T+1` 开盘成交；买入遇开盘涨停、卖出遇开盘跌停、停牌或无 bar 均不可成交，卖出会顺延；同日已卖股票不回补买入 |
| 持仓约束 | TopN 控制最大持仓/买入数量，行业上限控制同业集中度；区间末仍持仓会强平 |

评分验证 `score_check` 不模拟买卖，只对每日全市场评分截面做分层命中率统计；分档样本、base rate 和超额命中率使用同一评分方案的 `include_st` 母集。

## 执行与复现

复核历史结果前，核对行情缺口、退市股覆盖、复权清洗、方案版本和交易成本。两类运行共用[签名去重](#运行编排与签名去重)，复用来源留痕不改变签名。

### 策略撮合

1. 先用 `POST /prepare` 核对同条件历史，明确是加载已有结果还是覆盖重跑。
2. `POST /run` → `run_strategy`/`run_signal`：按可见性解析筛选/评分/买卖方案版本、算签名、purge 同签名旧记录、写 `running`。公开回测“复用参数”会额外传 `source_run_ref`，该字段只用于运行时 params 留痕和 `asset_reuse` 审计，不参与签名；策略回测和评分验证/信号分析成功落库后都会记录复用审计。发布公开 run 时，服务端会按 run 真实 owner 解析历史 params 里的 opaque ref 或 legacy id，阻断引用私有方案的公开发布，把可公开依赖写回为 owner opaque ref，清除 `source_run_ref`，并按规范化后的 signature 清理其他等价记录。
3. `BacktestEngine.run`：通过 `_load_prices` 预载行情（向前缓冲 ma_period 个交易日算均线）；通过 `_decision_data` 构建逐日评分榜 + 买/卖树命中；可选筛选方案通过 `ProfileRepo.get_visible(..., include_owner=True)` 解析后交给 `HitPrecomputer` 做命中预计算。
4. 逐日循环：信号日 `D-1` 评估卖出（卖树命中/止盈/止损/到期）→ 执行日 `D` 开盘撮合（涨跌停/停牌检查，不可成交则顺延）→ 选股（信号日截面按评分降序，过候选池+买树+行业上限）→ `D` 开盘买入（整手+滑点+费用）→ `D` 收盘估值记净值。
5. 区间末对仍持仓者按最后可得价强平（`exit_reason=区间末强平/停牌·退市强平`），不悬空。
6. `compute_metrics` 算绩效 + 同区间 `SignalAnalyzer` 算分层 → 落 `backtest_equity`/`backtest_trade`/`backtest_metrics`，写 `done`。

### 评分验证

1. `kind=score_check` 由 `run_signal` 执行。
2. `SignalAnalyzer.analyze`：区间逐日全市场打分（`_score_range`，方案表达式型指标跨区间向量化补列）→ `compute_forward_returns` 算各 horizon 前向最大涨幅 → 按 `(code, signal_date)` inner join。
3. 算 base rate（全部已评分票）→ 各分档命中率减 base rate 得超额 + 样本量 + reliable 标记。
4. 结果 JSON 落 `backtest_metrics.hit_rate_by_grade`，写 `done`；前端渲染分层命中率表（行=各档+base rate，列=N×X）。

## CLI 接入

CLI 入口为 `backend/cli.py::cmd_backtest` 与 `cmd_robust`。`backtest` 使用 `--kind signal|strategy`、必填 `--start/--end` 及可选 `--profile/--top` 组装服务参数，`--no-persist` 控制结果是否落库；`robust` 同样指定区间，可用 `--param/--values` 做敏感性扫描，或用 `--split` 做样本内外切分，复用 `RobustnessAnalyzer`。

CLI 仍须满足服务的方案、资产归属与数据条件；完整参数取子命令帮助，这些计算不是日常必跑流程。

## 风险事项

| 等级 | 风险点 | 影响 | 建议 |
|------|--------|------|------|
| <span style="color:#dc2626">●</span> 高 | 回测 API 仍为同步执行（`backend/api/backtest.py::run_backtest`） | 长区间/大 universe 下 HTTP 可能超时，并发回测会受 DuckDB 单写锁影响 | 长区间先缩小样本验证；后续应改异步任务 + 进度轮询 |
| <span style="color:#f59e0b">●</span> 中 | Baostock ST 源端临时不可用或纠错 | ST 刷新保持 `failed` 会阻断新回测；源端纠错会改变历史撮合结果 | 依赖自动重连/任务续跑恢复；回测参数保存 ST 数据版本，事实变更后重新运行并对比 |
| <span style="color:#f59e0b">●</span> 中 | 回测裸表达式不接受绝对价格阈值 | `C>50` 受前复权基准影响，无法安全地跨日一次批算 | 改用价格比率、同量纲比较，或沉淀为具备明确点时口径的注册表指标 |
| <span style="color:#f59e0b">●</span> 中 | 开盘可成交性只近似涨跌停，不建模盘中流动性 | 大额或冷门股可能高估可成交规模 | 对冷门股策略降低仓位假设，后续加入成交量约束 |
| <span style="color:#f59e0b">●</span> 中 | 信号质量分档固定为三档（`SignalAnalyzer.analyze`） | 自定义评分方案的新分档名不会进入分层统计 | 自定义方案沿用既有分档，或扩展分层配置 |
| <span style="color:#16a34a">●</span> 低 | 前向收益使用窗口内最高价 | 命中率代表"最高摸到"，不等于可实现收益 | 只用于评分预测力比较，不作为收益预期 |
| <span style="color:#16a34a">●</span> 低 | 年化按 242 个交易日、无风险利率默认 0（`backend/backtest/metrics.py::compute_metrics`） | 极短区间年化/夏普统计意义有限 | 短区间重点看逐笔、回撤和样本量 |
| <span style="color:#16a34a">●</span> 低 | 止盈/止损/到期按信号日 close 判定，次日开盘成交（`BacktestEngine.run`） | 触发价与成交价存在一日跳空偏差 | 属真实交易约束，复盘时结合逐笔成交看 |
