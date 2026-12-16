# Repository Guidelines

## 文档职责

- `AGENTS.md` 是本仓库 AI 协作、服务/CLI 入口及专题导航的权威入口；验证选择、本地测试命令和总维护清单统一维护在 [开发验证规范](agent-works/testing/guide.md)，README 只摘录使用路径所需命令。
- 常用/专项 CI、触发与调用、隔离、失败判据和新增测试接入的唯一正文是 [CI 编排与持续维护](agent-works/architecture/continuous-integration.md)；新增或变更测试须按该专题接入与验收，套件及例外只登记在其指定配置中。新增 E2E 先核对[浏览器准入](agent-works/e2e-automation/guide.md#playwright-准入条件)，同一变更接入可执行 CI 专项并验收。
- `CLAUDE.md` 只作为 Claude Code 薄入口，避免复制本文件内容；实现事实以代码、`DESIGN.md` 和对应领域正文为准，README 维护使用与导航摘要。
- 需求、调研、计划、原型、开发记录、阶段验收及配套材料从创建起统一放在 [开发过程](agent-works/development-process/) 下，沿用 `{module-slug}/{change-slug}/` 层级。标有「归档状态：已归档」的文档仅供历史追溯，迁移时只维护链接，不改历史结论。
- 长期文档放在开发过程目录外。架构与部署归 [architecture](agent-works/architecture/)，测试与账号归 [testing](agent-works/testing/)，[E2E 指南](agent-works/e2e-automation/guide.md)和[前端规范与清单](agent-works/configurable-layout-system/)沿用各自专题。归档前提取仍有效的独有要求并更新现行引用。运行输入与冻结测试夹具保留原位。专项 SQL 遵守[独立 SQL 的使用条件](agent-works/architecture/database-lifecycle.md#独立-sql-的使用条件)。
- 数据库实例、结构、初始化数据范围、升级与恢复及持续维护统一遵守 [数据库设计、初始化与演进](agent-works/architecture/database-lifecycle.md)，其他文档只维护导航或所属领域语义。
- 本仓库 AI 执行约束由本文件维护，领域机制归对应专题。当次测试结果、日志和排障过程留在交付中。[响应式验收矩阵](agent-works/configurable-layout-system/responsive-pages.md)按状态维护最近实测范围、结论和缺口，保留仍支撑判断的历史条件。

## 前端开发与维护导航

按任务定位 [DESIGN](DESIGN.md) 对应章节及下表入口。跨类变更合并适用项，收尾按[总维护清单](agent-works/testing/guide.md#总维护清单)核对消费者、验证和测试接入。规则只在所属正文维护。

| 任务 | 开发与维护入口 |
|---|---|
| 局部样式、交互或共享组件 | 查[复用组件目录](agent-works/configurable-layout-system/component-catalog.md)的源码与边界，按[登记决策](agent-works/configurable-layout-system/page-template.md#11-页面使用或新增组件的登记决策)和 [§7.4](DESIGN.md#74-页面--组件--布局变更维护闭环)核对消费者 |
| 新增或改造页面 | 从[页面实施流程](agent-works/configurable-layout-system/page-template.md#1-实施流程)选型、接入、同步索引。新增页面、系统页或可导航业务功能按[菜单与权限](agent-works/architecture/system-rbac-tenant.md#新页面接入菜单和权限)核对授权和租户归属 |
| 配置能力或布局运行机制 | 查[字段治理](DESIGN.md#73-组件特性配置治理)和[前端布局实现](agent-works/architecture/frontend-layout.md)，核对前后端校验、保存和实际消费 |
| 响应式或界面比例 | 按 [DESIGN §8](DESIGN.md#8-响应式行为)和[比例策略](agent-works/configurable-layout-system/display-scale-policy.md)判断影响，按[实测方法](agent-works/testing/guide.md#页面与响应式实测)更新[组件触发清单](agent-works/configurable-layout-system/responsive-components.md)和[页面验收矩阵](agent-works/configurable-layout-system/responsive-pages.md) |
| 全局规则或检查器 | 同步 DESIGN、共享实现和[门禁覆盖](agent-works/testing/guide.md#设计规范变更与门禁覆盖)，新增测试遵循上方 CI 与浏览器准入要求 |

## 项目概览

「复盘啦」是 EOD A 股趋势龙头研究系统，栈为 FastAPI + Vue 3 + DuckDB + PostgreSQL + Redis。行情/参考数据在 DuckDB 分析；用户资产、权限元数据、平台配置以及任务/日志/调度运行态在 PostgreSQL；Redis 存短状态、来源共享额度和已落库分时读取缓存。数据源为公开免费接口（AKShare / baostock），默认回填近 15 年主板、创业板、科创板，不含北交所。

## 代码结构

- 后端：`backend/api/` 放 REST 路由，`backend/services/` 放业务编排，`backend/storage/` 管理 DuckDB/PG/Redis 与 DDL，`backend/indicators/`、`screening/`、`scoring/`、`backtest/` 放领域逻辑，测试在 `backend/tests/`。
- 前端：`frontend/src/views/`、`components/`、`api/`、`layout/`、`stores/`。
- 配置与运行数据：`config/settings.yaml`、`data/`、`logs/`；环境变量、变量文件和数据库配置覆盖层见 `agent-works/architecture/environment-configuration.md`。
- 系统分层、存储及运行装配见 [系统架构](agent-works/architecture/system-architecture.md)，跨模块任务、调度和恢复见 [任务运行态](agent-works/architecture/task-runtime.md)；领域专题位于 `agent-works/architecture/`，前端设计规范为 `DESIGN.md`。

## 核心契约

- 防未来函数：指标和均线后向计算；选股只用 `<=T` 数据；回测 T 日选股、T+1 开盘成交；平台突破用 `shift(1)`。
- 防幸存者偏差：股票池按点时构造，包含当时存活但后来退市的股票；证券更码统一读取 `backend/market_identity.py` 的官方生效日，横截面排他纳入旧/新代码，连续图表与暖机不裁剪。
- 撮合口径：涨跌停价按板块/ST 计算，开盘封死不可成交，停牌顺延，退市强平，计佣金/印花/过户/方向性滑点。
- ST 口径：唯一事实为 `stock_st_status_daily` 的准确逐日记录；禁止按当前名称或 `daily_bar.is_st` 投影推断。采集发布、历史限幅及业务门禁统一消费 [ST 架构](agent-works/architecture/st-status.md)。
- 复权口径：前向收益与回测记账用后复权，成交性判定用原始价；复权查询统一 `COALESCE(adj_factor_clean, adj_factor)`，清洗因子不得写回 `adj_factor`。
- 股本与市值：展示、指标、筛选和回测统一读取逐日事实，禁止当前快照倒填历史；来源变更日期、计算优先级及跨源核验遵守 [个股采集](agent-works/architecture/stock-collection.md)，业务台账与来源提醒的分类遵守 [数据管理](agent-works/architecture/data-management.md)。
- 评分与验证：分层命中率必须扣同期全市场 base rate 并附样本量；技术指标是唯一原子定义，下游只组合引用，不硬编码字段。
- 双库边界：禁止跨库 JOIN。行情读 DuckDB，资产读写 PG；需要联合时在服务层分别取数后内存合并，并控制结果集规模。
- 数据库变更：新增或修改表、字段、约束、索引或 seed 必须按 [数据库接入流程](agent-works/architecture/database-lifecycle.md#接入扩展与变更影响) 同步正式 DDL 和 seed、旧库升级、目录、机器契约及自动化测试，不另存初始化副本，合并前通过 `./start.sh database gate`；禁止手工建表或改写机器契约绕过迁移。
- 采集机制：个股 EOD 采集、日期收敛和十类安全方案见 `agent-works/architecture/stock-collection.md`；板块字典、成分、指数和资金流采集见 `agent-works/architecture/board-collection.md`。
- EOD 日期：个股、大盘指数、板块指数共用 `backend/services/eod_dates.py`；北京时间 15:30 前只写上一已收盘交易日及更早记录，收盘后仍须检查源端就绪。强制当日不能绕过收盘或休市边界；源响应不能越过请求区间。日常流程共享目标上界，续跑冻结实际日期与范围；资金流另受实时快照归属门禁约束，不能倒填任意历史日。
- 资产隔离：用户私有 PG 表必须带 `tenant_id + owner_user_id`；复合主键、`ON CONFLICT`、JOIN/子查询、UPDATE/DELETE/`max(seq)` 都必须带归属条件。归属取请求上下文，禁止信任前端传入。
- 鉴权边界：`AuthMiddleware` 默认拒绝，白名单仅健康检查和认证接口。新增业务端点按[受控功能接入](agent-works/architecture/system-rbac-tenant.md#新增受控功能)落实后端守卫、资源码与 seed 核对及路由扫描测试。
- 基础数据保护：初始化保留管理员可维护配置与人工授权，菜单覆盖和特殊迁移遵守 [初始化数据策略](agent-works/architecture/database-lifecycle.md#机制初始化数据范围与覆盖策略)，不以缺行、空授权或代码默认值变化推断覆盖授权。
- RBAC 口径：JWT 不携带角色/权限，权限以 PG 的用户/租户状态与 `perm_ver` 为准；授权变更与 `perm_ver` 自增必须同一 PG 事务提交。`layout:view`、`trade-calendar:view`、`indicator:registry` 是登录基线共享读，有角色的非 system 用户强制注入，无角色 fail-closed。
- 资产可见性：评分、筛选、买卖方案和回测记录支持 `private|tenant|public`；前端透传 opaque `profile_ref`/`run_ref`，榜单、筛选、回测和评分服务必须解析真实 owner；非 owner 公开资产只读，方案类资产可复制为自己的 private，公开回测只允许复用参数重跑。
- 长任务：采集、修复、重算等任务复用 [任务运行态](agent-works/architecture/task-runtime.md) 的创建、能力、日志、取消与恢复入口；DuckDB 写任务同一时间只允许一个，PG 资产写不受该互斥限制。
- 配置：环境变量、变量文件、YAML 基线和 `app_config` 覆盖层以 `agent-works/architecture/environment-configuration.md` 为准，不把临时研究参数写死进代码。

## 运行命令

从仓库根目录执行，首次启动前按 [README](README.md#准备依赖和本机配置) 安装依赖并准备配置。服务起停一律走脚本，人工和 AI 不直接裸跑 `nohup`。

```bash
./start.sh                 # 后端 dev，127.0.0.1:8000 热重载
./start.sh prod            # 后端 prod，0.0.0.0:8000，托管 frontend/dist
./start.sh stop|restart|status|logs  # stop/restart 默认检查任务；确需中断时追加 --force
./start-web.sh             # 前端 5173，Vite HMR
./start.sh database plan    # 实例预检（不写库）
./start.sh database check   # 目标库只读验收（须释放 DuckDB 文件锁）
./start.sh database gate    # 隔离数据库门禁（不访问业务库）
```

### 独立 CLI

直接运行 `python -m backend.cli` 不自动加载 `.env.local`。先按[环境配置](agent-works/architecture/environment-configuration.md)准备进程变量，核实数据库目标和命令的数据影响。下列命令按需选用，[首次准备行情](README.md#首次准备行情)给出执行顺序。

访问项目 DuckDB 前先执行 `./start.sh status`，记录可信的启动模式、参数和环境。后端运行时通过 `./start.sh stop` 安全停服，未释放文件锁时不要继续。无论成功、失败或中断，都按[服务保护要求](agent-works/testing/guide.md#环境数据与服务保护)恢复原状态并核对健康情况。

```bash
python -m backend.cli backfill
python -m backend.cli delisted --enrich
python -m backend.cli valuation
python -m backend.cli rebuild-price-factors
python -m backend.cli verify-data
python -m backend.cli verify-catalog
python -m backend.cli daily
```

CLI 入口是 `backend/cli.py`，FastAPI 装配在 `backend/main.py`。

旧库升级和存储回滚属于有前置条件的一次性维护，命令、数据影响及结果核对分别见 [用户资产迁移](agent-works/architecture/system-rbac-tenant.md#旧版用户资产的一次性迁移) 和 [任务运行态切换](agent-works/architecture/task-runtime.md#一次性升级与受控回滚)。这些操作不属于默认日常流程，单纯文档维护或 CLI 帮助校验不构成实际迁移授权，也不代表目标库已验证。

## 环境识别

调试前执行 `./start.sh status`，按[环境身份与运行模式](agent-works/architecture/environment-configuration.md#环境身份与运行模式)核对当前 PID、运行档案和环境标记。启动模式不能证明环境身份。用户已确认本地调试且目标无冲突时，按该节补齐本机标记，无需重复索要授权。真实环境不明或证据冲突时停止调试写入并澄清。

## 测试用户

- 权限验收先查[测试用户指南](agent-works/testing/test-users.md)，按最小权限选用账号，禁止猜测凭据。`default` 租户的 `admin` 只用于初始化、系统运维和最高权限验收。
- 仅在确认归属的本地或测试库使用 `debug_*`，明确设置 `AI_STOCKS_ENV=dev|test|local`。禁止在生产、共享公网或未知环境创建或使用。E2E 自动写入须按[夹具生命周期](agent-works/e2e-automation/guide.md)在 DDL 和账号写入前校验被测后端实时 PG 指纹。

## 开发访问

日常开发入口为前端 `5173`、后端 `8000`（仅本机），由 Vite 代理 `/api`，预览使用 HMR。

## 环境与版本

- Python `>=3.11`，本机常用 3.12；Ruff `line-length = 100`、`target-version = py311`。
- Node.js 推荐 22 LTS（≥22.12.0），完整范围见 [engines.node](frontend/package.json)。前端使用 npm lockfile v3。
- 后端关键版本：FastAPI `>=0.110`、DuckDB `>=0.10`、PostgreSQL `>=14`、Redis `>=6`、pandas `>=2.2`、pytest `>=9.0.3`。
- 前端关键版本：Vue `^3.5.45`、Vite `^7.3.8`、TypeScript `^5.4`、Vitest `5.1.0`、ECharts `6.1.0`、Element Plus `2.14.1`。
- 本地开发需先启动 PostgreSQL 与 Redis；生产/集成必须按 `agent-works/architecture/environment-configuration.md` 完成密钥、管理员初始密码和 PG/Redis 连接配置。

## 编码与测试

- 路由层保持薄封装，复杂业务放 `services/` 或领域模块；测试文件使用 `test_*.py`。
- 前端使用 Vue 3 Composition API + TypeScript，组件 PascalCase；API 封装在 `frontend/src/api/*.ts`，布局逻辑在 `frontend/src/layout/`。
- 开发收尾、报告完成前必须按[开发验证规范](agent-works/testing/guide.md#开发收尾预检)执行 CI 变更影响与测试接入预检。提交前确认预检覆盖本次提交，范围或内容变化后重跑。预检失败时先处理并复验。
- 行为、契约或检查规则变化时，按[开发验证规范](agent-works/testing/guide.md#验证选择与完成条件)同步测试及领域文档，按[CI 接入流程](agent-works/architecture/continuous-integration.md#接入扩展与变更影响)维护自动发现、专项归属和实际执行证据。

## 协作与提交

- 偏离既有分层、命名、返回结构、异常、日志或配置方式时说明理由。
- 技术方案、交互设计或关键业务规则不确定时，先给推荐方案与理由让用户确认。
- 不在用户未要求时提交或推送。
- 不提交 `data/` 本地数据库、`logs/`、个人环境配置或密钥。`prod` 绑定 `0.0.0.0:8000`，公网部署必须配合反向代理、TLS、限流和运维访问控制。
