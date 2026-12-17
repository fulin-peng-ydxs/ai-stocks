# 复盘啦 · A 股趋势龙头研究系统

「复盘啦」用于收盘后的 A 股复盘、筛选、历史验证和持续跟踪。覆盖主板、创业板和科创板，默认不含北交所。公开数据源的历史回填默认目标为近 15 年，实际可用范围以来源覆盖和质量报告为准。仅供个人研究，不构成投资建议。

收盘后可以检查数据质量，用每日榜单、连板天梯或策略筛选找候选，结合个股和板块走势复盘，再用回测验证方案、用分组跟踪股票。盘感训练用于模拟练习，交易纪律用于记录实际持仓和成交。可用功能取决于账号授权。

## 从环境准备到首次访问

### 准备依赖和本机配置

以下示例在仓库根目录使用 Bash，先激活 Python ≥3.11 的虚拟环境。准备 PostgreSQL ≥14 的数据库和角色，启动 PostgreSQL 和 Redis ≥6。前端建议使用 Node.js 22 LTS（≥22.12.0），兼容范围见 [engines.node](frontend/package.json)。Python 依赖见 [requirements.txt](requirements.txt) 和 [pyproject.toml](pyproject.toml)。

```bash
python -m pip install -r requirements.txt
(cd frontend && npm ci)
cp -n .env.local.example .env.local
```

逐项确认安装成功，保留前端安装脚本以应用依赖补丁。已有 `.env.local` 时跳过复制。按[环境配置](agent-works/platform/environment-configuration.md)设置 JWT 密钥、PG 和 Redis 连接及管理员初始密码。仅对已确认的本地开发实例设置 `AI_STOCKS_ENV=dev`。配置文件只保存在本机。

### 初始化或升级数据库

先执行 `./start.sh status`。已有服务时按[服务保护要求](agent-works/testing/guide.md#环境数据与服务保护)记录原运行方式并安全停服，释放 DuckDB 文件锁。以下步骤会创建或升级表结构并写入基础数据，行情需另行采集。

1. 运行 `./start.sh database plan`，确认 `ok=true`，核对 PG 实例、DuckDB 路径和安装类型。预检不会写入目标库。
2. 按[数据库操作步骤](agent-works/platform/database-lifecycle.md#机制新装升级验收与失败恢复)选择新库 `init` 或旧库 `upgrade`。写入时必须同时传 `--apply` 和 `--expected-target-fingerprint`，后者取本次计划的 `target_fingerprint`。换库或改路径后重新预检。
3. 执行 `./start.sh database check`，确认退出码为 0、报告 `ok=true` 且结构和基础数据符合预期。失败时保持停服，按报告排查，勿继续写入。常规启动也会执行初始化与验收。首次建库或升级须提前确认写入范围和备份，不能靠启动服务试探目标库。

旧版 DuckDB 部署升级前，先核对[用户资产](agent-works/platform/system-rbac-tenant.md#旧版用户资产的一次性迁移)、[任务运行态](agent-works/platform/task-runtime.md#一次性升级与受控回滚)和[平台配置](agent-works/platform/environment-configuration.md#旧版平台配置迁移)的迁移条件与备份要求。三类专项按需执行。

### 启动、访问和停止

新装本地开发环境执行以下命令。维护已有服务时按原运行档案恢复，`restart` 固定启动开发模式。

```bash
./start.sh
./start-web.sh
./start.sh status
```

看到“运行中”、对应 PID 和 `/api/health=200` 后访问 [本机前端](http://localhost:5173)。Vite 将 `/api` 代理到 `127.0.0.1:8000`，前后端支持热更新。后端未运行时 `status` 也会返回 0。存储和活跃任务数由脚本在内部检查，查看明细见[健康接口](http://127.0.0.1:8000/api/health)。

结束本次开发时执行 `./start-web.sh stop` 和 `./start.sh stop`。活跃任务或任务状态不可信会阻止安全停服，先在数据管理检查任务，再按[服务命令](AGENTS.md#运行命令)处理。前后端日志分别在 `logs/frontend.log` 和 `logs/backend.log`，可用各自脚本的 `logs` 动作跟踪，[日志策略](agent-works/platform/environment-configuration.md#文件日志归档与清理)说明归档与保留期限。

### 登录账号与权限

首次登录使用 `default` 租户的系统管理员 `admin` 完成初始化和授权，密码按[管理员初始密码配置](agent-works/platform/environment-configuration.md#2-环境变量总表)获取。已有密码不会被环境变量覆盖。登录后检查授权菜单。日常查询使用获授权的业务账号，本地权限测试按[测试用户指南](agent-works/testing/test-users.md)选最小权限账号。

## 数据准备与日常研究

### 首次准备行情

在**已验收的新建本机库**上先试一只股票。空库还没有供页面搜索的股票名册。下面的命令会联网更新交易日历、指数、指定股票的基础资料、近一年日线及相关 ST 事实和复权因子。需要可用的数据源，不能用它判断全市场、估值或分时数据是否齐全。

1. 确认有权写入该库，记录当前开发后端运行方式，执行 `./start.sh stop`。按[独立 CLI 前提](AGENTS.md#独立-cli)确认服务已停、锁已释放。核对当前进程与服务使用同一份可信本机配置。
2. 在仓库根目录执行以下示例。子 Shell 加载项目变量，退出后不改变当前终端的环境。

```bash
(
  set -e
  source scripts/load-local-env.sh
  load_project_local_env
  python -m backend.cli backfill --codes 600000.SH --years 1
)
```

3. 新库首次回填须正常退出，个股结果应为 `target=1`、`ok=1`、`fail=0` 且 `rows` 大于 0。另查 `stage_failures`，应缺省或为空。若 `market_index` 有失败项，个股可能已入库，按失败代码核查指数和日历后重试。若出现 `stock_scope`，核对未匹配代码及所需的名册或本地行情。已有完整行情时重跑可能跳过。若失败，先查看来源、代码和写入结果，勿直接扩大采集范围。完成、失败或中断后都要恢复原服务状态，示例中的开发后端用 `./start.sh` 启动，再用 `./start.sh status` 确认就绪。
4. 用具备 `stocks:view` 和对应菜单权限的账号打开[个股行情](http://localhost:5173/stocks)，搜索 `600000`，核对代码、实际交易日和收盘价，并进入详情查看日 K 线。若提示 ST 数据未就绪，按[ST 发布与修复](agent-works/architecture/st-status.md)排查。

### 扩大到历史数据

按研究需要从数据管理选择[个股采集方案](agent-works/architecture/stock-collection.md#统一采集方案)。独立批处理也可按下表顺序执行。每行均在仓库根目录、已加载同一环境且安全停服后执行，结束或中断后恢复原状态。全市场操作可能耗时较长，执行前确认范围。

| 命令 | 数据影响和继续条件 |
|---|---|
| `python -m backend.cli backfill` | 按配置回填全市场日线，检查目标、成功、跳过、失败和写入行数 |
| `python -m backend.cli delisted --enrich` | 先更新全市场上市和退市日期，再补退市股历史，检查日期更新数和退市股覆盖 |
| `python -m backend.cli valuation` | 补采历史估值和股本数据，核对市值写入行数。已有行情的市值缺口按需用 `--fill-gaps` 修复 |
| `python -m backend.cli rebuild-price-factors` | 从本地日线离线重算清洗因子、前收盘和涨跌停标记，保留原始因子。`--limit N` 按代码顺序取前 N 只，不能与 `--codes` 同用。日常已自动维护，历史清洗或规则变化时再执行 |
| `python -m backend.cli verify-data` | 检查结构、数据覆盖和正确性，默认进行跨源核验。查看通过、提醒和未通过项 |

退出码非零或报告含失败项时，先核对已落库范围，修复后重试，避免把部分结果用于研究。即使退出码为 0，也须核实目标范围和质量报告。[逐日股本](agent-works/architecture/stock-collection.md)、[板块](agent-works/architecture/board-collection.md)和[分时](agent-works/architecture/stock-intraday.md)按专题补采。

### 每日收盘后

1. 数据管理 → 数据采集 → 个股采集 → 日常同步，查看冻结的目标日期、进度和任务汇总；需要自动化时配置定时调度。
2. 数据质量中定位待处理问题，修复后复检；来源不可得或请求成功都不能当作问题已解决。
3. 打开每日榜单或策略筛选，选择方案并查看分项及候选；需要验证时进入回测。
4. 将重点股票加入分组跟踪，或在交易纪律记录真实持仓和成交。评分、筛选、买卖方案和回测按[资产授权](agent-works/platform/system-rbac-tenant.md#5-多租户资产归属与公开能力)共享，他人公开的资产只读。

应急批处理可在满足相同环境、文件锁和服务恢复要求后运行 `python -m backend.cli daily`。任务的互斥、取消、续跑、依赖和重试解释见 [任务运行态](agent-works/platform/task-runtime.md)，覆盖统计和质量口径见 [数据管理](agent-works/architecture/data-management.md)。

榜单与天梯按各自版本协议读取或自愈，走势关联缺失快照时发起首次计算；采集不会自动批量重算所有研究结果。需要提前维护或指定范围重算时，使用数据管理的结果维护或显式调度，详见[榜单](agent-works/architecture/screening-and-board.md)、[天梯](agent-works/architecture/limit-ladder.md)和[走势关联](agent-works/architecture/stock-board-correlation.md)。

## 项目目录

| 入口 | 主要用途 |
|---|---|
| [backend](backend/) | FastAPI 服务装配、[接口](backend/api/)、[业务编排](backend/services/)、[存储](backend/storage/)和[后端测试](backend/tests/)。研究模块和数据依赖按[系统架构](agent-works/platform/system-architecture.md#业务能力与模块依赖)定位 |
| [frontend](frontend/) | Vue 3、TypeScript 和 Element Plus。页面、共享组件、布局和就近的单元测试在 [src](frontend/src/)，浏览器用例在 [e2e](frontend/e2e/) |
| [config](config/) 与 [scripts](scripts/) | 配置基线、CI 登记和运行脚本。服务和 CLI 的使用条件见[项目命令](AGENTS.md#运行命令) |
| [agent-works](agent-works/) | [业务模块](agent-works/architecture/)、[平台与部署](agent-works/platform/)、[前端专题](agent-works/configurable-layout-system/)、[测试](agent-works/testing/)和[开发过程](agent-works/development-process/) |
| `data/`、`logs/` | 本地行情库、导出、日志和运行档案。和个人配置一样不提交 |

## 开发、验证与生产访问

前端变更先按[设计规范](DESIGN.md)和[页面实施流程](agent-works/configurable-layout-system/page-template.md)选型。安装依赖后在仓库根目录验证相应范围。

```bash
(cd frontend && npm run check)
python -m pytest backend/tests/test_ci_markdown.py -q
```

前端快检无需后端，以上命令应正常退出且无失败项。后端示例只覆盖 CI 文档分流与引用检查。其他变更按[开发验证规范](agent-works/testing/guide.md#总维护清单)选择用例并核对数据库隔离与服务锁。增加测试时查[CI 接入](agent-works/testing/continuous-integration.md#接入扩展与变更影响)，浏览器脚本另查 [E2E 准入](agent-works/testing/e2e-automation.md#playwright-准入条件)。

生产构建在仓库根目录运行 `(cd frontend && npm run build)`。确认静态检查、类型检查和构建通过并生成 `frontend/dist`。启动前按[环境配置](agent-works/platform/environment-configuration.md)准备密钥、邮件和连接配置。生产模式监听 `0.0.0.0:8000` 并托管前端产物，公网部署还需反向代理、TLS、限流和运维访问控制，按[反向代理模板](agent-works/platform/deploy-reverse-proxy.md)配置。

确认目标服务允许切换到生产模式。已有进程时 `prod` 只提示正在运行，须先安全停服，遇到阻塞先处理原因。

```bash
./start.sh status
./start.sh stop && ./start.sh prod && ./start.sh status
```

核对 `logs/backend-runtime.json` 的 PID 与运行进程一致、`mode=prod` 且 `safeEnv.AI_STOCKS_ENV=production`。按[环境核查步骤](agent-works/platform/environment-configuration.md#环境身份与运行模式)确认目标，访问 [本机生产端口](http://localhost:8000) 或部署地址，完成[部署后验收](agent-works/platform/deploy-reverse-proxy.md#部署后验收)。

## 常见问题

| 现象 | 优先检查 |
| --- | --- |
| 页面空白或 API 404 | 开发访问 5173；确认 Vite 代理；生产检查 `frontend/dist` 和后端静态托管 |
| 后端启动失败 | `./start.sh status`、`./start.sh logs`；核对三类存储及 DuckDB 文件占用 |
| 创建任务返回 409 | 已有 DuckDB 写任务；到任务列表查看，完成后再提交 |
| 读取返回 503 | 区分鉴权依赖故障与 DuckDB 读池繁忙，按日志定位 |
| 榜单日期或结果异常 | 先核对行情、ST 发布、质量台账和方案版本，再按所属模块判断是否维护结果 |
| 历史市值／股本仍缺失 | 查看逐股缺口与来源证据，按[个股采集](agent-works/architecture/stock-collection.md)选择补采方案，不能按当前股本倒填 |
| 分时无数据 | 查询只读取已归档事实；在数据管理查看监控范围、采集和质量问题，不从查询页临时取源 |
| 回测耗时长 | 按范围、候选规模和表达式定位；当前回测 API 的同步执行边界见[回测机制](agent-works/architecture/backtest.md) |
