# 选股与榜单

筛选按交易日求出命中集合，评分方案独立生成全市场排名。筛选结果只取命中股票在该排名中的位置，筛选条件不改变评分母集。

参考：[技术指标](technical-indicators.md) · [方案配置](config-definitions.md) · [ST 事实](st-status.md) · [权限与租户](system-rbac-tenant.md) · [设计规范](../../DESIGN.md) · [项目命令与服务保护](../../AGENTS.md)。

## 核心技术

### 条件 AST（`backend/screening/condition.py`）

- 一棵嵌套 JSON 树。逻辑节点 `{"op":"AND"|"OR"|"NOT","children":[...]}`（NOT 仅一子）；叶子三类：
  - `ind`：注册表指标，`{type,key,params,cmp,value[,ignore]}`，统一从指标注册表取定义。
  - `col`：固定快照列，`{type,field,cmp,value[,ignore]}`（旧格式，仍兼容）。
  - `expr`：动态表达式，`{type,expr[,ignore]}`。
- `cmp` 白名单：`== != > >= < <= between`（`between` 的 value 必须 `[下限,上限]`）。`validate_ast`（condition.py）递归做结构/语义校验，非法抛 `ConditionError`；`expr` 叶子额外调 `validate_expr` 做白名单校验。
- `collect_leaves` 抽出 col/expr 叶子，`collect_indicator_leaves` 抽出并按 `key+params` 去重全部 `ind` 叶子，供引擎统一预取和补列。`eval_ast` 按回调求值各叶子再 AND/OR/NOT 合并，所有叶子结果 `fillna(False)`（NULL 视作不命中）。

### 表达式 DSL 沙箱与防未来拦截（`backend/screening/expression.py`）

- 用 Python `ast` 解析后**白名单遍历求值**（`_check` expression.py）：只放行 常量(int/float/bool) / 变量名 / 白名单函数调用 / 二元算术(`+ - * / & |`) / 比较 / 布尔(`and or not`、`~`) / 一元。**禁止**属性访问、下标、推导式、lambda、import、关键字参数、任意函数——杜绝注入。
- 白名单函数 `ALLOWED_FUNCS`（expression.py）：`MA/HHV/LLV/REF/COUNT/SUM/ABS`，全部后向算子，复用 `indicators.operators`。
- 防未来：变量序列由引擎传入且只截到 `run_date`（≤T），算子全后向，`REF` 拒绝负移——点时安全。变量约定 `C/O/H/L/V/TURN` + 指标列名。

### 筛选引擎（`backend/screening/engine.py`）

- 混合执行 `run_ast`（engine.py）：
  1. `_snapshot` 取 run_date 当日全市场宽截面（`IndicatorEngine.wide_snapshot`，index=code）。
  2. 先收集全部 `ind` 叶子，由 `attach_columns` 一次批量加载行情并补齐所有表达式指标列；同 key 不同 params 使用各自内部列，随后统一经 `resolve_indicator` 向量化比较。
  3. 全部临时 `expr` 叶子共用一次全市场历史行情批量查询，再按股票分组在 DSL 沙箱求值取末值；不再逐股票访问数据库（单股异常记录调试日志并按 False 处理）。
  4. `eval_ast` 合并出命中布尔。`ignore=true` 的叶子恒为 True（软删除一个条件）。

### 阈值打分 + 动态权重（`backend/scoring/score_profile.py`）

- 方案 = 若干指标项，每项独立产出 0~100 达标分（`score_one` score_profile.py）：
  - `bool` 满足=100/否=0；`band` 分段阈值（末段含右端）；`linear` 在 `[min,max]` 线性映射到 0~100（min>max 即“越小越高”）。
- 综合分 = Σ(达标分×权重)，权重总和自动归一（`ScoreProfileModel.score` score_profile.py）。指标取值经 `resolve_indicator`（score_profile.py）解析为快照列：优先同名列（含已 attach 的表达式/自定义指标），其次别名、`ma{n}`/`hhv{w}` 带参映射。分档 grade 按 `grade_thresholds`（观察≥watch/龙头候选≥leader/主升浪核心≥core）。
- 评分方案同时保存 `include_st`（默认 `true`）并进入版本历史和快照参数指纹。它只决定 ST 是否进入评分与全市场排名，不自动加分或扣分。旧固定模型 `ScoreModel` 仅保留在明确未传评分方案的兼容路径，继续排除 ST；榜单、筛选和评分试算的正常消费链路不得用它替代已选方案。

### 评分快照惰性物化与失效（`backend/scoring/snapshot.py`）

- `score_snapshot_meta` 除 `stale/param_hash` 外保存 D 日 `st_input_version`。其中 `param_hash` 是综合计算指纹，覆盖全局指标参数（含 RS 窗口）、行情/指标输入更新修订号和方案引用的自定义指标定义。读取先通过 ST 发布门并比较这些版本；任一不一致只让当前日期、方案、版本缓存未命中。
- 榜单计算前后再次读取 D 日版本，只有一致时才把明细与版本写入 PG；返回已命中缓存前也二次核对，以收窄 DuckDB ST 事实与 PG 快照之间的跨库竞态。ST 批次 `refreshing/failed` 时保留旧明细，但不把它返回为有效榜单。
- 每日榜单 `/board/run` 在发布门关闭时返回 `business_code=ST_STATUS_NOT_READY` 和可读原因，页面进入明确错误态，不把不可用误显示成“当日空榜”；等待发布完成后由用户刷新即可按当前版本命中或自愈。
- 公共榜单默认日期和数据概览“榜单最新日”同样比较 `stale`、当前指标参数指纹和 D 日 ST 输入版本；不会把仅有 `stale=false`、但参数或 ST 已变化的 PG 元数据报成 fresh。候选日期批量读取日期修订账本，避免跨库 N+1 查询。
- 物化键 = `(tenant_id, owner_user_id, profile_id, profile_version, trade_date)`——**含方案 owner 归属维度**；缓存读写的 WHERE 始终带 `tenant_id + owner_user_id`，API 把二者设为方案真实 owner。`get_board` 只有在 meta 的 `stale=false`、指标参数指纹（含 `include_st`）和 D 日 ST 输入版本都匹配时才直接读 `score_snapshot`；否则进入 `_materialize_locked`，以 `score_day` 按方案 ST 母集打分并原子覆盖明细与 meta。
- **榜单结果的共享语义（区别于「资产复用」）**：榜单不是可拥有的资产，没有「我的榜单」、**无复制/复用入口**。其结果是**一份物理快照，落在方案 owner 的缓存槽**（不属任何查看者）；凡对该评分方案有可见性（`get_visible`）且具 `board:view` 权限的人，对同一 `(方案,版本,交易日)` **共读这同一份快照**——首个请求者触发物化（`materialized`），后续命中同一份缓存（`cached`）。「所有人可见」受方案可见性约束：public 方案才接近全员共享，tenant 限同租户，private 仅 owner。
- `score_day` 口径与回测 `_decision_data`、评分验证和 `/board/compute` 一致：`wide_snapshot` 单日 → 批量读取准确点时 ST → 按 `include_st` 保留或剔除 ST → `attach_columns` 补表达式型指标列 → `ScoreProfileModel` 打分 → 综合分降序、代码升序生成稳定全市场排名；事实未就绪时统一失败关闭。
- 失效触发器（只标 meta、不重算，便宜）：
  - `mark_stale_dates`（snapshot.py）：指定交易日的所有方案版本标 stale。
  - `mark_stale_all`（snapshot.py）：全量标 stale。
  - 显式结果维护或用户调度只标记失效；下次 `get_board` 读取时再物化，普通采集不直接发起重算。

## 业务架构

- 筛选按条件树取候选，再将指定评分方案的全市场快照投影到候选集，禁止在前端下载整榜过滤。每日榜单和已保存评分方案的试算共享快照。回测所用 `/board/compute` 不附加走势摘要。
- **统一基座**：指标统一从指标注册表/`wide_snapshot` 取，筛选的 `ind` 叶子与评分项的 `indicator` 都经 `resolve_indicator`/`IndicatorDefRepo` 解析，表达式型指标动态算后 attach 成列。
- **涉及表**（`backend/storage/pg_ddl.py`；`ddl.py` 为迁移保留的旧 DuckDB 定义）：
  - `screen_profile` / `screen_profile_version`：筛选方案 + 版本归档。
  - `score_profile` / `score_profile_version`：评分方案（items+grade_thresholds+include_st）+ 版本归档。
  - `screen_result`：当前执行者归属的筛选命中（run_date+profile_id+code）。
  - `score_result`：旧固定模型兼容结果（含 buy_point/risk_flags），仅供 CLI `rank` 调试写入，不作为页面榜单读源。
  - `score_snapshot` / `score_snapshot_meta`：方案 owner 归属的评分榜单明细 + 失效元数据。
- **调用入口**：[筛选](../../backend/api/profiles.py)、[评分](../../backend/api/score_profiles.py)、[榜单](../../backend/api/board.py)。
- **可见性**：筛选方案和评分方案均支持 `private / tenant / public`。API 使用 opaque `profile_ref` 解析真实 owner；非 owner 公开方案只读，可复制当前版本或指定历史版本为自己的 private；方案收窄范围时同步收窄关联公开回测但不删除结果。**复制后运行/筛选**结果归当前执行者。**例外——榜单快照相反**：其结果归**方案 owner** 的缓存槽（非执行者），凡对该方案有可见性者共读同一份（见上「评分快照惰性物化与失效」共享语义）。

## 榜单查询与筛选语义

- 交易日限定可见数据上界。评分方案按版本执行，历史结果仍指向原版本。`/board/run` 在全榜过滤后分页。仅对返回页批量附加走势摘要，当前用户有分组查看权限时再合并其私有分组。全量导出跳过这两项附加查询。
- 上市板块、股票代码或名称（`keyword`）、行业或概念走势名称（`related_board_keyword`）取交集。分页前过滤，保留全市场排名，CSV 使用同一范围。
- 走势名称匹配业务日冠军及样本不足时的[历史回退](stock-board-correlation.md#样本不足时沿用历史结果)，不匹配累计所属板块。全榜搜索只读已有快照，不批量触发首次计算。
- 切换方案在 `AssetProfileSelect` 的 `select-loaded` 后刷新。刷新可命中有效快照，重算才强制失效，见[执行与失效](#执行与失效)。

### 共享默认评分方案

每日榜单和策略筛选共用评分业务域偏好，不绑定某个页面，也不硬编码任何方案：

- **设置入口**：榜单和筛选的评分方案搜索抽屉都可将任意可见方案设为默认；普通切换不改变默认。
- **持久化**：复用既有 `user_preference` 通道（`scope=feature / page_key=board / pref_key=default-score-profile`），前端经 `useUserPreference` 双写（localStorage 即时 + 远端 300ms 防抖），value 存方案 summary 快照（profile_ref/name/version/is_preset/source/owner_label）。**不新建表/端点/权限**（沿用 `user-preference:manage`）。
- **选择顺序**：显式共享默认优先；未设置时选第一个「我的评分方案」；没有自己的方案则保持未选择。系统内置、租户公开和全体公开都只是候选资产。旧榜单偏好和 localStorage 键由 `useDefaultScoreProfile` 一次迁移；仅后端明确返回不存在/不可见时清除，网络或服务异常保留。
- **失效兜底**：默认方案被 owner 取消公开或删除后，`runBoardProfile` 经 `get_visible` 返回统一响应业务码 404；仅当本次 load 由默认装载触发（`pendingDefaultKey` 命中）且该业务码明确命中时，自动清除偏好并落回空态。服务重启、断网、超时、5xx 或其他权限异常保留默认偏好并显示可重试错误；普通手动选公开方案失败也不清默认。

### 策略筛选与编辑身份

`ScreenView.vue` 在条件行与 AST 之间转换。可复用条件优先使用 `ind`，`col` 兼容固定截面列，`expr` 用于临时表达式。保存的方案可由回测通过 `profile_ref` 引用，按可见性解析真实 owner 的表达式。
- **选择态与编辑态分离**：`curId`（侧栏选中）与 `editId`/`editName`（编辑器当前身份）解耦，避免「选中新方案、误存到旧方案」；载入详情失败回滚到最后一次成功选中的方案并保留旧编辑器内容，新建走空身份由后端 `_make_id` 生成 id 后绑定。
- **外部预览闭环**：筛选页移除当前预览时，由 `onScreenTempRemoved` 使在途详情失效，清空方案身份、条件参数、运行口径、旧结果和错误，再刷新 mine；刷新失败仍保持空白新建态。只读历史版本的复制规则见 [配置定义](config-definitions.md#方案试算与跨用户复制)。
- **评分切换**：摘要须区分评分版本、全市场排名是否含 ST 和筛选是否排除 ST。切换失败保留旧结果，不得标记为新方案。通过请求代次丢弃迟到响应。
- **评级标签**：综合评分评级统一复用 `ScoreGradeTag`，主升浪核心/龙头候选/观察分别使用 danger/warning/success；榜单、筛选、评分试算和回测不得维护页面私有映射。

### 默认股票范围

| 场景 | 默认硬性规则 | 不默认做的过滤 |
|------|--------------|----------------|
| 策略筛选页 `/screen/run` | 取运行日当日 `wide_snapshot`，即当日有日线且指标快照可计算的股票；页面/API 默认 `exclude_st=true`，按当日准确点时事实排除，用户可关闭后只标记 ST | 不套用训练股票池的板块、上市天数、流通市值、一字涨停过滤；这些需要用户写入筛选条件 |
| 每日榜单 / 评分试算 | 取运行日当日 `wide_snapshot`，按准确点时事实及评分方案 `include_st`（默认 `true`）决定 ST 是否进入评分与全市场排名；榜单分页和试算 TopN 只限制返回数量 | 不默认过滤市值、板块、上市天数、一字涨停 |
| 买卖指标预览 | 对运行日全市场 `wide_snapshot` 评估买/卖条件树；预览按准确点时事实强制排除当日 ST | 买卖方案本身不保存独立股票池，也不默认过滤市值、板块、上市天数、一字涨停 |

上述入口与训练模块的随机池共用 `stock_st_status_daily` 点时事实及发布门；筛选、评分、预览之间不再存在名称推断的平行口径。训练股票池另有更窄的板块、上市天数等规则，见 [market-sense-training.md](market-sense-training.md)。

## 执行与失效

- **跑一次筛选**：前端用条件行拼 AST → `POST /screen/run`（profile_id 或临时 expression，必选 score_profile_id）→ `validate_ast` → `ScreenEngine.run_ast` 出命中 → `screen_scored` / `rank_codes` 解析评分方案真实 owner，读取其全市场 `get_board` 快照并投影候选集，保留全市场 `rank`。`run_profile` 路径会把命中落当前执行者的 `screen_result`（支持任意历史交易日点时回溯）；切换评分方案走 `/screen/rank`，不重跑筛选。
- **快照复用**　`/board/run` 通过 `get_board` 读取已保存版本，命中即复用。未保存方案的[试算](config-definitions.md#方案试算与跨用户复制)不进入该快照。
- **ST 消费口径**：每日榜单和评分试算遵守所选方案 `include_st`；筛选页另有默认 `exclude_st=true`，关闭后仍按当日事实标记 `is_st`。关闭筛选 ST 排除后，若候选为 ST 而评分方案不纳入 ST，则保留候选但返回 `score_status=excluded_st`、空排名和分数，不另用固定模型补分。缺失、非权威或刷新未发布都会阻断业务，不降级为名称推断。
- **评分快照生成与失效**：
  - 生成：首次请求某 `(日期,方案,版本)` 触发 `_materialize_locked` → 落 `score_snapshot` 明细 + meta(stale=false)。
  - 失效：只有「每日榜单失效」结果维护任务按用户选择的最新交易日、固定交易日或全部快照调用 `mark_stale_dates/mark_stale_all`；采集、补数、修复不再隐式标记。读取发现 ST 输入版本变化时只使当前请求缓存未命中，属于缓存正确性校验，不是采集联动或批量维护。
  - 重算：下次 `get_board` 读到 meta 缺失或 stale → 当场重算覆盖、meta 置 false 再返回；每日榜单页的「重算当日」是显式用户动作，只精确标记所选 `(日期,方案,版本,tenant,owner)` 后在同一请求刷新，不属于采集或数据变化联动。
  - 权限：普通用户的「重算当日」必须同时满足 `board:compute` 与方案 owner；公开/租户可见的他人方案共读 owner 快照但不能被查看者强制覆盖。system 管理员可维护可见方案及平台预设。前后端均执行该边界，后端为最终事实源。
- **方案版本化**：`ProfileRepo.save` / `ScoreProfileRepo.save` 仅在名称或内容实质变更时 version+1 并归档历史版本（内容未变返回原版本，避免重复 seed 致版本虚增）。
- **方案 id 自动生成**：三类方案不设业务编码；`save`/`save_with_id` 接受空 `pid`，新建和复制时由后端生成 32 位 UUIDv4 十六进制内部 `id`，名称不参与身份生成。`save_with_id` 返回 `(id, version)` 供 API 绑定新方案；页面不展示内部 `id`。存量可读 `id` 继续兼容，避免改写版本、快照和回测引用。名称必填，空名 `save` 抛 `ValueError`。

## CLI 兼容接入

`backend/cli.py::cmd_screen` 通过 `ScreenScoreService.run_profile` 执行指定筛选方案，`screen` 接收位置参数 `profile` 和可选 `--date`。`cmd_rank` 通过 `rank_board` 输出榜单，`rank` 接收可选 `--date` 与 `--top`；日期未指定时读取库内最新日线日期。

CLI 的兼容参数不替代页面的方案选择、可见性与 owner 解析契约；精确参数取子命令帮助。

## 风险事项

| 等级 | 风险点 | 影响 | 建议 |
|------|--------|------|------|
| <span style="color:#f59e0b">●</span> 中 | ST 第三方事实源临时不可用或发生纠错 | 刷新批次失败时筛选、榜单和预览暂不可运行；纠错后的旧榜单不可继续视为有效 | 依赖批次门禁、自动重连/续跑、变更历史及读取时 ST 版本自检闭环恢复 |
| <span style="color:#f59e0b">●</span> 中 | 大量复杂 expr 仍需按股票分组计算 | 数据库查询已合并为一次，但 Python 求值耗时仍随股票数和表达式数线性增长 | 高频逻辑沉淀为注册表指标，并优先使用内置向量化列 |
| <span style="color:#f59e0b">●</span> 中 | 绕过更新日志直接改行情表 | 正常采集可使缓存自愈，但未登记的手工 SQL 可能留下陈旧榜单 | 行情变更走正式任务；手工处理后执行结果维护并重启服务 |
| <span style="color:#f59e0b">●</span> 中 | 评分指标周期受限 | 非预设 `ma/hhv` 周期会抛错 | 用表达式型指标绕行，后续扩展任意周期 |
| <span style="color:#16a34a">●</span> 低 | 旧固定模型资金流维度恒 0 | CLI `rank` 兼容结果不含资金流评分，不代表页面所选方案的能力（`backend/scoring/model.py::ScoreModel`） | 研究评分以已选方案及其实际引用指标为准 |
| <span style="color:#16a34a">●</span> 低 | expr 求值异常静默为 False | 数据缺失与条件不满足不易区分（engine.py） | 调试表达式时先在小样本验证 |
