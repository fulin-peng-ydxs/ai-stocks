# 项目协作入口

本文件适用于整个仓库。子目录另有 `AGENTS.md` 时，对该范围优先采用就近的项目约定。

## 操作权限

按本次任务已授权范围执行。通用授权、Git 操作与文档归属按 `ai-workflow` 的「任务执行要求」「Git 操作要求」「文档要求」执行。

| 类别 | 项目操作及前提 |
|---|---|
| 可直接执行 | 阅读仓库、核对引用和命令帮助、静态检查、已确认使用隔离库和临时目录的测试。先核对 pytest 用例是否写库或占用文件锁 |
| 满足条件后执行 | 本地调试和服务起停先做[环境识别](#环境识别)，记录原状态并遵守[服务保护](agent-works/testing/guide.md#环境数据与服务保护)。目标库已验收且没有待执行的结构或基础数据变更时，按原配置恢复服务无需重复授权。测试账号和夹具只用于归属明确的本地或测试库，按[测试用户](#测试用户)核对权限、写入开关与指纹 |
| 须有明确授权 | 实际库首次初始化、升级、迁移、回滚、业务数据写入或重算，以及强制停服、打断任务和部署模式变更。常规启动也调用[初始化器](agent-works/platform/database-lifecycle.md#机制新装升级验收与失败恢复)，涉及上述变更时先核对目标、影响和恢复路径，不能借启动或[预演](#独立-cli)绕过授权 |
| 禁止 | 在环境归属不明或证据冲突时调试写入，绕过鉴权、租户隔离、数据库指纹或文件锁，猜测、泄露凭据，提交个人配置、密钥、本地数据库或日志 |

## 文档职责

- 本文件维护项目协作、服务与 CLI 入口及专题导航。[开发验证规范](agent-works/testing/guide.md)维护验证选择、本地测试命令和总维护清单。[README](README.md)负责使用和项目导航，只摘录必要命令。[CLAUDE.md](CLAUDE.md)只引导 Claude Code 读取本文件。
- 常用/专项 CI、触发与调用、隔离、失败判据和新增测试接入的唯一正文是 [CI 编排与持续维护](agent-works/testing/continuous-integration.md)；新增或变更测试须按该专题接入与验收，套件及例外只登记在其指定配置中。新增 E2E 先核对[浏览器准入](agent-works/testing/e2e-automation.md#playwright-准入条件)，同一变更接入可执行 CI 专项并验收。
- 当前行为查运行入口、配置和测试，预期业务规则查[所属模块](agent-works/architecture/)，设计要求查 [DESIGN.md](DESIGN.md)。出现冲突时沿调用链复核，明确偏差和影响。依据充分时修正失实文档或偏离约定的实现并验证，涉及未定的业务取舍时按[协作与提交](#协作与提交)处理。
- [开发过程资料](agent-works/development-process/)的路径、归档标记和引用见 [CI 检查](agent-works/testing/continuous-integration.md#归档引用检查)。迁移已归档材料只调整链接。
- [architecture](agent-works/architecture/) 只存放具体业务模块文档。跨模块机制、运行与部署归 [platform](agent-works/platform/)，验证、CI、E2E 和账号归 [testing](agent-works/testing/)，布局实现与组件清单归[前端专题](agent-works/configurable-layout-system/)。运行输入与冻结测试夹具保留原位。专项 SQL 遵守[独立 SQL 的使用条件](agent-works/platform/database-lifecycle.md#独立-sql-的使用条件)。
- 数据库实例、结构、初始化数据范围、升级与恢复及持续维护统一遵守 [数据库设计、初始化与演进](agent-works/platform/database-lifecycle.md)，其他文档只维护导航或所属领域语义。
- 当次测试结果、日志和排障过程留在交付中。[响应式验收矩阵](agent-works/configurable-layout-system/responsive-pages.md)按[页面实测方法](agent-works/testing/guide.md#页面与响应式实测)维护。

## 前端开发与维护导航

按任务定位 [DESIGN](DESIGN.md) 对应章节及下表入口。跨类变更合并适用项，收尾按[总维护清单](agent-works/testing/guide.md#总维护清单)核对消费者、验证和测试接入。

| 任务 | 开发与维护入口 |
|---|---|
| 局部样式、交互或共享组件 | 查[复用组件目录](agent-works/configurable-layout-system/component-catalog.md)的源码与边界，按[登记决策](agent-works/configurable-layout-system/page-template.md#11-页面使用或新增组件的登记决策)和 [§7.4](DESIGN.md#74-页面--组件--布局变更维护闭环)核对消费者 |
| 新增或改造页面 | 从[页面实施流程](agent-works/configurable-layout-system/page-template.md#1-实施流程)选型、接入、同步索引。新增页面、系统页或可导航业务功能按[菜单与权限](agent-works/platform/system-rbac-tenant.md#新页面接入菜单和权限)核对授权和租户归属 |
| 配置能力或布局运行机制 | 查[字段治理](DESIGN.md#73-组件特性配置治理)和[前端布局实现](agent-works/configurable-layout-system/frontend-layout.md)，核对前后端校验、保存和实际消费 |
| 响应式或界面比例 | 按 [DESIGN §8](DESIGN.md#8-响应式行为)和[比例策略](agent-works/configurable-layout-system/display-scale-policy.md)判断影响，按[实测方法](agent-works/testing/guide.md#页面与响应式实测)更新[组件触发清单](agent-works/configurable-layout-system/responsive-components.md)和[页面验收矩阵](agent-works/configurable-layout-system/responsive-pages.md) |
| 全局规则或检查器 | 同步 DESIGN、共享实现和[门禁覆盖](agent-works/testing/guide.md#设计规范变更与门禁覆盖)，新增测试遵循[测试接入要求](#文档职责) |

## 项目定位与维护入口

「复盘啦」是收盘后的 A 股研究系统。首次准备查[使用说明](README.md#准备依赖和本机配置)，代码定位查[项目目录](README.md#项目目录)，跨模块变更从[系统分层与依赖](agent-works/platform/system-architecture.md#业务能力与模块依赖)定位业务专题和上下游。平台配置与用户资产归 PostgreSQL，行情分析归 DuckDB，Redis 承担短状态、共享额度及部分缓存。

变更业务口径、模块边界、权限归属、关键状态、部署或恢复机制时，更新所属专题。普通功能、文案、样式或内部重构未触及这些内容且既有说明仍准确时，无需改架构文档。按模块需要组织章节，优先在现有专题解释规则、原因和例外。页面控件及操作步骤由实现或使用指南承接。按[总维护清单](agent-works/testing/guide.md#总维护清单)另行核对专项要求。

## 核心契约

| 改动范围 | 必须保留的约束与核对入口 |
|---|---|
| 选股和回测 | 选股只用 `<=T` 数据，指标与均线后向计算，平台突破用 `shift(1)`。股票池按时点纳入当时存活、后来退市的证券。更码按[官方生效日](backend/market_identity.py)排他纳入旧或新代码，图表与暖机保留连续数据 |
| 成交与评分 | [回测](agent-works/architecture/backtest.md)按 T 日选股、T+1 开盘成交。原始价判断成交性，后复权计算前向收益和记账。按板块和 ST 计算涨跌停，封死不可成交，停牌顺延，退市强平，计佣金、印花税、过户费和方向性滑点。分层命中率扣同期全市场基准并附样本量。下游只组合引用[原子指标](agent-works/architecture/technical-indicators.md)，不硬编码字段 |
| 行情事实 | [ST](agent-works/architecture/st-status.md)只认 `stock_st_status_daily` 准确逐日记录，禁用当前名称或 `daily_bar.is_st` 推断。复权用 `COALESCE(adj_factor_clean, adj_factor)`，禁止回写 `adj_factor`。股本与市值只读逐日事实，禁止快照倒填。跨源核验查[个股采集](agent-works/architecture/stock-collection.md)，问题分类查[数据管理](agent-works/architecture/data-management.md) |
| 采集与任务 | 个股、大盘和板块指数共用[日期边界](backend/services/eod_dates.py)，强制当日也不能突破收盘、休市和请求区间。按[采集方案与收盘时间](agent-works/architecture/stock-collection.md#日期与源端就绪)核对来源就绪、共同上界、续跑冻结范围及[板块资金流快照归属](agent-works/architecture/board-collection.md)。采集、修复和重算复用[任务运行态](agent-works/platform/task-runtime.md)的创建、能力、日志、取消与恢复。DuckDB 写任务互斥，PG 资产写不受此限制 |
| 存储与初始化 | 禁止跨库 JOIN，联合查询在服务层分别限量取数再合并。结构、索引、约束和初始化数据变更按[数据库接入流程](agent-works/platform/database-lifecycle.md#接入扩展与变更影响)同步 DDL、seed、升级、目录、机器契约和测试，合并前通过 `./start.sh database gate`。禁止另存初始化副本、手工建表或改写契约绕过升级。按[覆盖策略](agent-works/platform/database-lifecycle.md#机制初始化数据范围与覆盖策略)保护人工配置和授权，不能从缺行、空授权或默认值变化推断允许覆盖 |
| 鉴权 | `AuthMiddleware` 默认拒绝，仅健康和认证接口在白名单。新增端点按[受控功能接入](agent-works/platform/system-rbac-tenant.md#新增受控功能)核对后端守卫、资源码、seed 和路由扫描。JWT 不携带角色权限，按 PG 用户、租户与 `perm_ver` 校验，遵守[登录基线与无角色限制](agent-works/platform/system-rbac-tenant.md#2-rbac-数据模型)。授权变更和版本递增同事务提交 |
| 资产 | 私有资产从请求上下文取 `tenant_id + owner_user_id`，禁止信任前端归属。复合主键、冲突处理、关联查询、子查询、更新、删除及序号计算均带归属。跨用户读取按[资产可见性](agent-works/platform/system-rbac-tenant.md#5-多租户资产归属与公开能力)解析真实所有者，他人公开资产只读 |

## 运行命令

从仓库根目录执行，首次启动前按 [README](README.md#准备依赖和本机配置) 安装依赖并准备配置。服务起停一律走脚本，人工和 AI 不直接裸跑 `nohup`。

```bash
./start.sh                 # 后端 dev，127.0.0.1:8000 热重载
./start.sh prod            # 后端 prod，0.0.0.0:8000，托管 frontend/dist
./start.sh status          # 进程与健康检查
./start.sh logs            # 跟踪后端日志
./start.sh stop            # 安全停服
./start.sh restart         # 停服后固定启动 dev
./start-web.sh             # 前端 5173，Vite HMR
./start.sh database plan    # 实例预检（不写库）
./start.sh database check   # 目标库只读验收（须释放 DuckDB 文件锁）
./start.sh database gate    # 隔离数据库门禁（不访问业务库）
```

`stop` 和 `restart` 默认检查活跃任务，用户明确接受中断后才可追加 `--force`。恢复服务按原运行档案选择启动动作，原为生产模式时安全停服后执行 `./start.sh prod` 并核对状态。状态判定见[环境识别](#环境识别)。

### 独立 CLI

直接运行 `python -m backend.cli` 不自动加载 `.env.local`。先按[环境配置](agent-works/platform/environment-configuration.md)准备进程变量，核实数据库目标和命令的数据影响。单股示例见[首次准备行情](README.md#首次准备行情)，全量采集前核对[全市场处理顺序和数据影响](README.md#扩大到历史数据)。

访问项目 DuckDB 前先执行 `./start.sh status`，记录可信的启动模式、参数和环境。后端运行时通过 `./start.sh stop` 安全停服，未释放文件锁时不要继续。无论成功、失败或中断，都按[服务保护要求](agent-works/testing/guide.md#环境数据与服务保护)恢复原状态并核对健康情况。

- [CLI](backend/cli.py) 用 `python -m backend.cli <子命令> --help` 查看参数。`verify-catalog` 检查双库目录契约，`verify-data` 体检数据，`daily` 会写入行情并执行日常流程，适用范围见[验证规范](agent-works/testing/guide.md#验证机制与命令)和[个股采集](agent-works/architecture/stock-collection.md#任务分派与独立运行)。
- 旧库维护先查[用户资产迁移](agent-works/platform/system-rbac-tenant.md#旧版用户资产的一次性迁移)、[平台配置迁移](agent-works/platform/environment-configuration.md#旧版平台配置迁移)和[任务运行态切换与回滚](agent-works/platform/task-runtime.md#一次性升级与受控回滚)。资产预演会调用 PG 初始化，配置迁移默认实迁，预演也可能建表。文档维护和帮助校验均不构成实库授权或目标库验收。

## 环境识别

调试前检查 `./start.sh status` 的输出，区分未运行、运行中和异常，按[环境身份与运行模式](agent-works/platform/environment-configuration.md#环境身份与运行模式)核对当前 PID、运行档案和环境标记。启动模式不能证明环境身份。用户已确认本地调试且目标无冲突时，按该节补齐本机标记，无需重复索要授权。真实环境不明或证据冲突时停止调试写入并澄清。

## 测试用户

- 权限验收先查[测试用户指南](agent-works/testing/test-users.md)，按最小权限选用账号，禁止猜测凭据。`default` 租户的 `admin` 只用于初始化、系统运维和最高权限验收。
- 仅在确认归属的本地或测试库使用 `debug_*`，明确设置 `AI_STOCKS_ENV=dev|test|local`。禁止在生产、共享公网或未知环境创建或使用。E2E 自动写入须按[夹具生命周期](agent-works/testing/e2e-automation.md)在 DDL 和账号写入前校验被测后端实时 PG 指纹。

## 编码与测试

- [FastAPI 装配](backend/main.py)和路由层保持薄封装，复杂业务放 `backend/services/` 或领域模块，测试使用 `test_*.py`。工具配置查 [pyproject.toml](pyproject.toml) 和 [npm 锁文件](frontend/package-lock.json)。
- 前端使用 Vue 3 Composition API + TypeScript，组件 PascalCase；API 封装在 `frontend/src/api/*.ts`，布局逻辑在 `frontend/src/layout/`。
- 开发收尾、报告完成前必须按[开发验证规范](agent-works/testing/guide.md#开发收尾预检)执行 CI 变更影响与测试接入预检。提交前确认预检覆盖本次提交，范围或内容变化后重跑。预检失败时先处理并复验。
- 行为、契约或检查规则变化时，按[开发验证规范](agent-works/testing/guide.md#验证选择与完成条件)同步测试，按[项目维护入口](#项目定位与维护入口)判断专题更新范围，按[CI 接入流程](agent-works/testing/continuous-integration.md#接入扩展与变更影响)维护自动发现、专项归属和实际执行证据。

## 协作与提交

- 偏离既有分层、命名、返回结构、异常、日志或配置方式时说明理由。
- 技术方案、交互设计或关键业务规则不确定时，先给推荐方案与理由让用户确认。
- 生产与集成按[环境配置](agent-works/platform/environment-configuration.md)准备密钥、管理员初始密码和连接参数。研究参数不写死在代码中。公网部署须满足[反向代理、TLS、限流和运维访问控制要求](agent-works/platform/deploy-reverse-proxy.md)。
