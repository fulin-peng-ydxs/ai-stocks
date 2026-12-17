# 连板天梯模块

本文说明连板天梯的识别、按需物化、缓存失效、任务治理及页面消费。

## 模块定位

连板天梯是「最新行情」下的 EOD 市场复盘模块。它按交易日识别收盘涨停股票，以连续涨停高度组织天梯，并把窗口活跃度、走势相关热点、个股行情分析、任务治理和权限审计串成一条闭环。

> 模块只覆盖主板、创业板和科创板，不含北交所；它不替代按评分方案生成的每日榜单，也不提供盘中实时天梯。

## 核心技术

| 层次 | 当前实现 | 关键入口 |
| --- | --- | --- |
| 市场规则 | 按交易日、上市板块和点时 ST 判断收盘涨停；已确认无涨跌幅日不计涨停，未知规则 fail-closed | `backend/market_rules.py`、`backend/limit_ladder/rules.py` |
| 点时 ST | 当前事实、不可变变更历史与日期修订账本；质量只允许从 `approximate` 升到 `accurate` | `backend/services/stock_st_status.py` |
| 连板计算 | 批量加载行情；连续板回溯到中断或上市边界，不受 60 日窗口截断 | `backend/services/limit_ladder_calculator.py` |
| 快照发布 | coverage 门禁、不可变版本、四档窗口指标冻结、状态指针原子切换 | `backend/services/limit_ladder_snapshot.py` |
| 查询读模型 | 读池查询与单写状态切换分离；统一筛选、摘要、热点、短历史字段、CSV 和同日走势冠军合并 | `backend/services/limit_ladder_query.py` |
| 日期任务协调 | 天梯快照首算、显式失效后的按需刷新、兼容管理 API 重算共享同日活动命令 | `backend/services/limit_ladder_task_coordinator.py`、`backend/storage/limit_ladder_task_repository.py` |
| 执行与审计 | PG 保存任务进度/日志、日期协调账本和可靠审计 outbox；DuckDB 保存天梯快照 | `backend/services/async_task.py`、`backend/storage/pg_ddl.py` |
| 页面 | 主从工作台、天梯卡片、热点、设置、窄屏抽屉和详情返回 | `frontend/src/views/LimitLadderView.vue`、`frontend/src/views/limit-ladder/` |

## 系统架构

```mermaid
flowchart LR
  CAL[(trade_calendar)] --> GATE[完整性门禁]
  BASIC[(stock_basic)] --> GATE
  BAR[(daily_bar)] --> GATE
  SUSP[(stock_suspension)] --> GATE
  ST[(stock_st_status_daily)] --> CALC[连板与窗口计算]
  GATE --> CALC
  CALC --> SNAP[(DuckDB 不可变快照 v2)]
  MAINT[结果维护手动 / 用户调度] --> INV[(失效 outbox)]
  INV --> STATE[(日期状态指针)]
  SNAP --> STATE
  GET[GET 查询] --> COORD[统一日期任务协调]
  ADMIN[管理员重算] --> COORD
  COORD --> LEDGER[(PG 日期账本 / 审计 outbox)]
  COORD --> TASK[(PG async_task / task_log)]
  TASK --> SNAP
  CORR[(同业务日走势相关行业 / 概念冠军)] --> QUERY[查询读模型]
  STATE --> QUERY
  QUERY --> PAGE[连板天梯页面 / CSV]
  PAGE --> STOCK[个股行情与详情]
  PAGE --> SECTOR[板块行情]
```

DuckDB 与 PostgreSQL 不做跨库 JOIN。协调器通过不可变 `command_id`、PG `task_id` 和审计 `source_event_key` 在服务层关联任务运行态与 DuckDB 快照。

## 业务流程

### 查询与首次物化

1. `GET /api/limit-ladder/{trade_date}` 校验交易日和筛选参数。
2. 查询入口用逻辑只读池检查规则版本、日期状态及截至 T 日的已发布 ST 输入版本；pending 失效事件补偿和版本失配后的 `invalid` 状态切换显式走进程内唯一 DuckDB 写连接。版本为空或变化时只处理当前 T 日，不扫描其它日期。
3. 首次无快照或当前快照失效时调用 `ensure_date_task()`；失效快照先重查 coverage，只有上游已完整时才自动刷新。同日已有 `requested/running` 命令则直接复用。
   - **等待**　其它 DuckDB 写任务繁忙时，PG 命令保持 `requested`，不占用运行态写槽位、不产生失败审计；查询与状态接口返回 `SNAPSHOT_WAITING/waiting`，附首次请求时间、绝对期限、已等待/剩余秒数和阻塞任务的类型、状态、进度安全摘要。
   - **派发**　协调器每 30 秒、查询重试时按请求顺序尝试派发；共享写创建事务优先保留最早的有效天梯请求，新建写任务、调度任务和续跑均不能插队，PG-only 与只读任务不受影响。
   - **超时**　重启不会续期；期限届满后标记 `failed/limit_ladder_queue_timeout`，公开为 `SNAPSHOT_QUEUE_TIMEOUT/queue_timeout`，不再自动执行或循环重建。过期意图即使尚未对账，也不再预留写槽位；截止前已接受的运行任务继续幂等复用。
   - **重新排队**　普通首次物化/失效刷新超时后，用户点击“重新排队”通过同一 GET 的 `retry_queue=true` 显式新建命令；普通读取不续期，管理员重算请求仍只能通过 system-only 重算入口重试。
   - **失败与兼容**　`partial/failed` 等未就绪终态直接返回原因，真正的任务启动失败从最新 PG 命令返回并停止自动重建；升级前被错误登记为失败的写槽位冲突允许重新请求。
   - **ST 未就绪**　ST 批次处于 `refreshing/failed` 时保留旧指针但返回 `ST_STATUS_NOT_READY`，不创建重算任务。
4. PG 中的 `limit_ladder_recompute` 运行态驱动执行器完成 DuckDB coverage、计算和原子发布。
5. 写任务繁忙期间页面以最长 12 秒的退避间隔跟踪持久化请求，遵守服务端绝对排队期限，离开页面后停止轮询；即使查询迟迟未返回，页面也会在期限到达后停止等待并保留状态确认入口。排队时间不计入真正计算的时限：天梯快照计算和同日走势相关首次计算各设置 120 秒硬截止，同一阶段后台更换 `command_id/task_id` 不得重置截止时间。成功后读取新版本，失败、未就绪或中断时停止等待，保留最后成功快照并显示原因和恢复动作。

### 计算与发布

1. 以 `list_date <= T` 且 `delist_date IS NULL OR delist_date > T`（退市当天起排除）的主/科/创股票构造点时股票池。
2. 每只股票在 T 日必须存在有效日线或确认停牌事实；点时股票池以“有效日线 + 确认停牌”闭合且不存在缺失、非法行情或不支持规则时即可发布。采集终态 `partial/failed` 保留为诊断事实，但已被确认停牌完整解释的无行情不再误判为缺失；仍有未解释缺口时继续拒绝发布。
3. 只把 T 日收盘涨停股票作为候选，继续向前批量读取，直到每只股票出现未涨停、停牌、缺行情或上市边界。
   每批先按候选代码与请求日期将日线物化为有界 CTE；行情支路与“确认停牌但无行情”支路共享该集合，停牌反查只检查该批行情，禁止在分支内重新反查全量历史日线。此入口也供四档窗口指标冻结消费，保持点时 ST、原始成交价与有效复权因子的原有口径。
4. 一次计算 10/20/31/60 日涨停次数、后复权累计涨幅、实际起始日和实际交易日数。
5. 概念成员按 `first_seen_date IS NULL OR first_seen_date <= T` 取点时兼容集合；在同一 DuckDB 事务写入快照元数据、股票、概念、聚合和四档窗口指标。发布前重查 coverage 及 ST 输入版本，二者都与计算前一致才写入 snapshot/state 的同一 `st_input_version` 并切换 `current_snapshot_id`。

运行任务的阶段与日志由物化入口回报真实执行点：覆盖率校验、连板/历史窗口计算、窗口冻结与快照发布；处理器不再把整个物化过程停留在初始进度。

### 显式失效与补偿

- 「连板天梯失效」支持最新完整交易日或固定起始交易日；固定日必须是交易日历中已登记的开市日。
- 对起始日 D 执行时，标记全部已发布的 `T >= D` 快照失效；连续板没有 60 日回溯上限，因此不收窄传播范围。
- 结果任务先写 `limit_ladder_invalidation_outbox`，再执行失效；失败保留 pending 并使本次结果任务失败。
- 包括“ST状态刷新”在内的采集、补数和板块归属变化只更新原始事实并报告影响范围，不自动写该 outbox。ST 真实变化由被访问的天梯日期按版本自检；是否提前或批量维护既有结果仍由用户判断，可手动执行本任务或在调度页显式配置结果维护依赖。
- 查询前重放 pending；`verify/checkup` 同时检查积压，不能把补偿失败后的旧结果继续标成 valid。

## 数据模型

### DuckDB 行情分析事实

| 表 | 职责 |
| --- | --- |
| `stock_st_status_daily` | 每股每日点时 ST 当前事实、来源和质量 |
| `stock_st_status_history` | ST 值、来源或质量变化的不可变历史 |
| `stock_st_status_refresh_state` | ST 批量刷新发布门，防止天梯读取刷新中的混合批次 |
| `stock_st_status_date_revision` | 日期级 ST 单调修订号，支持截至 T 日版本快速聚合 |
| `limit_ladder_snapshot_state` | 日期状态、当前成功版本、任务和失败摘要 |
| `limit_ladder_snapshot` | 不可变快照元数据、coverage 和四档请求窗口元数据 |
| `limit_ladder_snapshot_stock` | 股票身份、板位、ST/一字板和发布时事实 |
| `limit_ladder_snapshot_concept` | 发布时完整概念归属集合 |
| `limit_ladder_snapshot_aggregate` | 发布校验使用的行业/概念聚合 |
| `limit_ladder_snapshot_window_metric` | 每股四档窗口次数、累计涨幅和短历史字段 |
| `limit_ladder_invalidation_outbox` | 显式结果维护的失效意图、重试和完成状态 |

### PostgreSQL 协调与审计事实

| 表 | 职责 |
| --- | --- |
| `limit_ladder_task_ledger` | 日期级命令、来源、身份快照、请求来源和终态 |
| `limit_ladder_audit_outbox` | requested/running/succeeded/failed/interrupted 的可靠审计投递 |
| `audit_log.source_event_key` | 审计事件幂等键，非空值唯一 |
| `user_preference` | `page/limit-ladder/settings` 用户私有默认偏好 |

任务执行事实位于 PostgreSQL `async_task/task_log`；DuckDB 同名旧表仅作为迁移回滚源冻结保留。天梯快照仍全部位于 DuckDB，服务层分别查询后关联，禁止跨库 JOIN。

## 查询一致性与故障处理

- 默认取最新完整交易日、31 日窗口、主板及科创板和创业板，排除 ST。连板高度固定为一级分层，板块、行业、概念、累计涨幅或累计涨停只在层内按个人偏好稳定排序。导出仅允许与当前日期和条件匹配的已发布非空结果。
- 行业和概念热点分别按每股在业务日的唯一有效冠军统计。当日已计算但样本不足时，[历史回退](stock-board-correlation.md#样本不足时沿用历史结果)同时作用于热点与筛选，须标明来源。缺同日快照时按整份天梯请求[走势关联首次计算](stock-board-correlation.md#空结果与首次计算)，缺档股票暂归未分类，禁止借用历史冠军。只有任务已创建且仍待执行或执行中才轮询刷新。写槽被占用且未创建任务时返回部分结果，须在写槽释放后重新读取或显式维护。进入板块详情不能触发热点筛选。同日刷新可保留热点焦点，数量须标为上次结果，跨日、出错或无权限清空旧热点。
- `analysis` 下的 `stockAnalysis` 管理分析与指标，`stockChart` 管理辅助图和高度。K 线快捷范围全局共享，复权、查询和排序属于业务选项。临时调整不回写默认值。详情返回按身份和当前 Tab 一次性恢复交易日、筛选、排序、选股与锚点，普通状态不写 URL。
- 偏好和交易日未就绪时不判定缺快照。403 不重试。天梯快照计算遇写槽繁忙时持久化排队，提示最长等待时间。重算中保留最后成功版本与生成时间并自动刷新。ST 刷新未发布时旧版仅供核对，标明失效且不自动重算。
- 遇到未解释行情缺口，先由有权限者补采，再由 system 显式重算所选日。跨日只批量失效，可将失效调度设为补采的下游。

## API 与权限

| 方法与路径 | 权限 | 说明 |
| --- | --- | --- |
| `GET /api/limit-ladder/trade-dates` | `limit-ladder:view` | 可用交易日和最新完整日 |
| `GET /api/limit-ladder/{trade_date}` | `limit-ladder:view` | 快照、窗口、筛选、摘要、热点和股票层级 |
| `GET /api/limit-ladder/{trade_date}/status` | `limit-ladder:view` | 快照和活动任务状态 |
| `GET /api/limit-ladder/{trade_date}/export` | `limit-ladder:view` | 当前筛选集合 CSV |
| `POST /api/limit-ladder/{trade_date}/recompute` | `limit-ladder:recompute` + system | 单日强制重算；复用同日活动命令 |

`limit-ladder:view` 按既有每日榜单授权范围进入默认业务角色；`limit-ladder:recompute` 仅 system 角色可获得。板块和个股详情继续分别消费 `sectors:view`、`stocks:view`，天梯权限不会扩张关联页面权限。

## 配置、部署与回滚

本模块没有新增环境变量或外部服务。YAML 启动基线 `limit_ladder.queue_timeout_sec` 默认 900 秒（15 分钟），范围 30～86400 秒；共享写门禁与日期协调器统一消费该值。修改后按环境配置入口 reload 或重启生效，已有等待请求仍以原始创建时间计算期限，不从配置变更时重新计时；不新增 Web 配置覆盖项。`limit_ladder_invalidate` 是面向用户的可调度结果维护任务；`limit_ladder_recompute` 仍是查询按需物化的内部任务类型，不出现在调度任务类型中。

常规部署按[数据库升级流程](../platform/database-lifecycle.md#接入扩展与变更影响)核对目标、停服并备份两库，使用正式初始化入口完成结构和 seed 更新。发布后端与 `frontend/dist` 后重新登录，使用 system 首算完整交易日，再用普通角色验证只读页面。

仅当旧 PG 库需记录本次实际创建的对象及授权以支持精确撤销时，启用前按授权依次核对[协调与审计迁移](../development-process/limit-up-ladder/limit-ladder-audit-ledger.sql)和[权限迁移](../development-process/limit-up-ladder/limit-ladder-rbac.sql)。这两份专项账本无法事后推断。

代码回退默认保留 DuckDB 事实。永久撤销 PG 对象需具备两份账本并满足[专项回滚](../development-process/limit-up-ladder/rollback-limit-ladder.sql)的确认条件。存在未完成审计、账本外授权或共享字段复用时停止。

## 验证入口

| 方向 | 入口 |
| --- | --- |
| 后端规则、存储、任务、接口、权限 | `backend/tests/test_limit_ladder_*.py` |
| 代表性规模 | `python -m backend.devtools.benchmark_limit_ladder_pipeline` |
| 页面组件与状态 | `frontend/src/views/limit-ladder/__tests__/` |
| 页面交互 | `frontend/e2e/limit-ladder*.spec.ts` |
| SQL 结构与回滚边界 | 双库 DDL 与[专项迁移和回滚](#配置部署与回滚) |
| 设计契约 | `cd frontend && AI_STOCKS_ENV=dev AI_STOCKS_E2E_WRITE=1 npm run test:design` |

验证入口不代表已执行；具体结果、环境与未验证范围由当次交付说明，不以开发阶段报告作为当前运行事实。

## 当前风险事项

| 等级 | 风险点 | 影响 | 当前处理 |
| --- | --- | --- | --- |
| 中 | Baostock 是第三方运行事实源 | 源端纠错或临时不可用会阻断新快照 | 保存来源与变更历史；批量刷新完整发布、失败关闭业务门；交易所规则单独以官方文件维护 |
| 中 | 正式数据副本尚未完成迁移与恢复演练 | 正式环境锁等待、耗时和资源峰值未知 | 上线前按 SQL 演练文档复演并记录备份恢复耗时 |
| 低 | 天梯日缺少同日走势相关快照 | 等待期间对应行业/概念暂显示未分类或“—” | 请求线程只尝试创建任务，按[首次计算状态](stock-board-correlation.md#空结果与首次计算)决定是否轮询 |
| 低 | DuckDB 单写者限制 | 天梯快照首算或重算可能排队 | 统一异步任务和同日活动命令；页面展示处理态，不以同步长请求阻塞 |

## 特殊交易日事实维护

`stock_special_trading_day` 为 DuckDB 全市场参考事实，主键为股票代码与交易日。
支持公告确认的 `delisting_first_day`（退市整理期首日）与 `resumption_no_limit`（恢复上市/股改复牌等公告明确无涨跌幅限制日）；仅匹配当日，后续日期仍走板块/ST 规则。
采集、ST 标记重算、全量质检及回测开盘撮合共享此事实。导入/撤销同事务重算当日标记；回测仅解除限幅条件，仍要求有效开盘价。
门禁与窗口计算批量按代码、日期关联此表，不根据股票当前名称或缺失昨收推断例外。
无涨跌幅日仍须满足有效 OHLC 和准确 ST 事实，但不要求昨收，不计涨停并中断连板。
普通交易日缺失昨收继续阻断发布。失败 coverage 返回最多 10 条 `diagnostics`（代码、原因），页面和任务可定位问题。

维护步骤（系统管理员、后端已启动）：

1. 人工核验交易所/巨潮原始公告的代码、生效日及首日不设涨跌幅规则；不以搜索摘要代替公告。
2. 携带已登录 Bearer token 向 `POST /api/data/tasks` 提交：
   `{"task_type":"stock_special_trading_day","params":{"records":[{"code":"301139.SZ","trade_date":"2026-09-30","event_type":"delisting_first_day","announcement_date":"2026-09-21","source_ref":"https://disc.static.szse.cn/download/disc/disk03/finalpage/2026-09-21/d60f2508-dee7-4b50-9f42-57500e4d24b0.PDF","note":"元道通信公告2026-097：2026-09-30进入退市整理期，首日不设涨跌幅限制","active":true}]}}`。
3. 通过 `GET /api/data/tasks/{task_id}` 检查 `done`，失败查同任务 `/logs`。单批最多 100 条，写任务互斥；不自动抓取公告，也不开放定时维护。
4. 导入、当日标记重算与失效 outbox 同一事务提交；修改会失效生效日及之后已有快照。失败重放先补完 pending 通知，再幂等维护；重新提交相同事实不会重复写入。
5. `POST /api/limit-ladder/2026-09-30/recompute` 显式重算，再通过 `/status` 与查询接口确认 `valid/READY`，coverage 无阻断原因。导入本身不代表重算成功。

更正用相同代码/日期提交正确来源和说明；撤销提交 `active:false` 并填写撤销原因，再重算受影响日期。
任务参数/日志保存维护请求，表中保留最近任务与公告来源。参考表非每日连续数据，鲜活度和现有质量问题统计显式不适用；输入合法性由维护服务强校验。
特殊交易日结构由 [DuckDB DDL](../../backend/storage/ddl.py) 初始化。
此入口复用系统级 `data-task:manage` 守卫与任务审计，无新增业务端点或页面；天梯重算仍用 `limit-ladder:recompute`。
