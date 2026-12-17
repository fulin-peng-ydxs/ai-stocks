# 环境与配置加载

本文说明环境变量、变量文件、YAML 基线和数据库配置覆盖层的加载顺序、生效边界、环境身份与运行档案，并说明布局和用户偏好的配置来源、存储与作用域。

## 核心技术

### 1. 配置来源分层

```mermaid
flowchart TD
  Shell["调用脚本前的 Shell 环境"] --> Start["./start.sh"]
  DotEnv[".env.local\n由 start.sh 统一 source"] --> Start
  Start --> Proc["后端进程环境变量"]
  Proc --> Secret["敏感值/连接派生\nJWT、PG、Redis、admin seed"]
  Proc --> ConfigPath["AI_STOCKS_CONFIG\n可覆盖 YAML 路径"]
  ConfigPath --> YAML["config/settings.yaml\n非敏感基线"]
  YAML --> Raw["backend.config.settings._raw_yaml()"]
  Raw --> Cached["get_settings()\nYAML-only + lru_cache"]
  Raw --> Effective["get_effective_settings()\n每次重新合并"]
  PG["PostgreSQL app_config\n白名单覆盖层"] --> Effective
  Effective --> Runtime["运行期业务参数"]
```

| 层级 | 当前用途 | 代码入口 | 生效边界 |
|------|----------|----------|----------|
| Shell 环境变量 | 进程启动前注入的密钥、连接串、脚本开关 | `os.environ` | 已启动进程通常不会感知外部 shell 后续变化；测试可用 `monkeypatch` 改当前进程 |
| `.env.local` | 本机后端敏感变量模板的实际文件 | `start.sh` | 由 `./start.sh` 的服务、`dev-users` 和 `e2e-user` 动作统一读取；直接 `python -m backend.cli ...` 与 `./start-web.sh` 不自动读取 |
| `config/settings.yaml` | 非敏感默认值、路径、端口、运行参数基线 | `backend/config/settings.py` | `get_settings()` 缓存；改 YAML 后需 `/api/config/reload` 或重启刷新缓存 |
| PostgreSQL `app_config` | Web 系统设置白名单覆盖值 | `backend/storage/app_config.py` | `get_effective_settings()` 每次重合并，下一次读取即生效；PG 不可用时回落 YAML |
| PG 布局配置表 | 视觉预设、页面默认、组件字段开放策略、页面布局/组件用户层 | `backend/storage/layout_config.py` | 页面 effective 返回 page/user 层与字段策略，前端结合代码 default 合并；视觉预设独立加载和应用，见[实现专题](../configurable-layout-system/frontend-layout.md) |
| PG 用户偏好表 | 明暗模式、导航模式、页面业务默认偏好、K 线偏好、设置抽屉跨页面偏好 | `backend/storage/user_preference.py`、`/api/user-preferences` | 只保存当前登录用户自己的偏好；未登录或接口失败时前端使用本地 fallback |
| 方案/业务表 | 评分、买卖、筛选、定时任务等业务配置 | 各 repo/service | 不属于环境变量链路，按对应模块的版本和权限规则生效 |

### 路径解析与运行目录

`backend/config/settings.py::PathsConfig` 声明运行文件的默认位置：DuckDB 文件为 `data/ai_stocks.duckdb`，导出为 `data/exports`，日志为 `logs`。`Settings.duckdb_path/export_path/log_path` 共用 `_resolve()`，将相对路径按模块定义的 `PROJECT_ROOT`（仓库根目录）解析；绝对路径保持原值，不随调用 CLI 的当前工作目录漂移。`parquet_dir=data/parquet` 目前仅为配置预留字段，不能据此声明已有 parquet 归档流程。

这些位置用于运行数据和受管日志，不作为 Git 中的事实文档、源码或长期测试夹具目录。目录及覆盖值仍通过现有 YAML/环境配置入口维护，不在各业务模块复制默认路径；具体日志归档和清理范围见 [文件日志归档与清理](#文件日志归档与清理)。

### 2. 环境变量总表

| 变量 | 消费入口 | 用途 | 必填性与默认 | 生效时机 |
|------|----------|------|--------------|----------|
| `AI_STOCKS_CONFIG` | `backend/config/settings.py::_config_path()` | 覆盖 YAML 基线文件路径 | 可选；缺省为 `config/settings.yaml` | `get_settings()` 缓存后需 reload 或重启；`get_effective_settings()` 每次读原始 YAML |
| `AI_STOCKS_JWT_SECRET` | `Settings.jwt_secret()`、`backend/auth/jwt_tokens.py`、`backend/main.py` startup | JWT HS256 签名密钥 | 后端启动必填；无弱默认 | 启动自检会校验；已运行服务变更后需重启确保一致 |
| `AI_STOCKS_CONFIG_ENCRYPTION_KEY` | `backend/security/config_crypto.py`、`AppConfigRepo` | 页面敏感配置的 Fernet 主密钥；数据库只保存带 `enc:v1:` 前缀的密文 | 使用页面 Cookie 配置时必填；无弱默认，不得与 JWT 密钥复用 | 保存、解密及启动迁移时读取；轮换前须先完成密文重加密 |
| `AI_STOCKS_CONFIG_ENCRYPTION_KEY_FILE` | 同上 | 指向仅后端进程可读的 Fernet 密钥文件；仅当直接变量为空时读取 | 可选；生产优先使用受控文件，权限必须为 `0600`，否则拒绝读取 | 同上 |
| `AI_STOCKS_PG_DSN` | `Settings.pg_conninfo()` | PostgreSQL 完整连接串，优先级最高 | 可选；配置后覆盖 YAML 的 PG host/port/db/user 和 `AI_STOCKS_PG_PASSWORD` | 新建 `PostgresClient` 时读取；已创建连接池需重启或重建客户端 |
| `AI_STOCKS_PG_PASSWORD` | `Settings.pg_conninfo()` | PostgreSQL 密码，配合 YAML 连接参数 | 可选；本机 trust 可不填 | 新建 `PostgresClient` 时读取 |
| `AI_STOCKS_REDIS_URL` | `Settings.redis_url()` | Redis 完整 URL，优先级最高 | 可选；配置后覆盖 YAML 的 Redis host/port/db 和 `AI_STOCKS_REDIS_PASSWORD` | 新建 `RedisClient` 时读取；已创建客户端需重启或重建 |
| `AI_STOCKS_REDIS_PASSWORD` | `Settings.redis_url()` | Redis 密码，配合 YAML 连接参数 | 可选；无密码 Redis 可不填 | 新建 `RedisClient` 时读取 |
| `AI_STOCKS_SMTP_ENABLED` | `Settings.mail_config()` | 是否真实发送邮件（注册验证码等）；关闭时降级为 dev 日志、不真发 | 可选；覆盖 YAML `mail.enabled`（基线 false） | 每次 `get_effective_settings().mail_config()` 读取；改 `.env.local` 后需重启进程 |
| `AI_STOCKS_SMTP_USERNAME` | `Settings.mail_config()` | SMTP 登录账号/发信邮箱 | 真实发信必填；覆盖 YAML `mail.username`（基线留空） | 同上 |
| `AI_STOCKS_SMTP_SENDER` | `Settings.mail_config()` | From 显示地址；留空回落 `username` | 可选；覆盖 YAML `mail.sender` | 同上 |
| `AI_STOCKS_SMTP_PASSWORD` | `Settings.smtp_password()`、`backend/common/mailer.py` | SMTP 登录密码/授权码（Gmail 等用应用专用密码） | 真实发信必填；无弱默认 | 真实发信时读取 |
| `AI_STOCKS_THS_COOKIE` | `backend/datasource/ths_board.py::_login_cookie_from_config()` | 同花顺板块登录态 Cookie 头，优先覆盖页面加密配置；不进入审计明细 | 可选；不配置也能采集，只是被登录墙截断（概念 375→390） | 新建 `ThsBoardSource` 实例时读取；变更后重建实例或重启 |
| `AI_STOCKS_THS_COOKIE_FILE` | 同上 | 指向权限受控的 Cookie 文件；仅当 `AI_STOCKS_THS_COOKIE` 为空时读取，生产优先使用受控文件避免凭证出现在进程环境导出中 | 可选；优先级低于 `AI_STOCKS_THS_COOKIE` | 同上 |
| `AI_STOCKS_ADMIN_PASSWORD` | `backend/storage/pg_ddl.py::seed_default_tenant()` | 首次 seed 或补齐 `admin` 密码哈希 | 需要初始化密码时，非 `dev/test/local` 环境（含空值、未知值）必须显式设置；仅这三种开发测试环境允许缺失时随机生成 | 仅在 `admin` 不存在或 `password_hash` 为空时使用；已有密码保护及初始化规则见 [数据库专题](database-lifecycle.md#机制初始化数据范围与覆盖策略) |
| `AI_STOCKS_TEST_USER_PASSWORD` | `backend/devtools/rbac_test_users.py`、`frontend/e2e/helpers/auth.ts` | `debug_*` 本地调试账号与 Playwright 登录统一密码 | 可选；本地开发未设置时回落测试默认值 | 执行 `./start.sh dev-users` 创建/校准及 `npm run test:e2e(:ui)` 启动时读取 |
| `AI_STOCKS_ENV` / `ENV` | `backend/devtools/environment_guard.py` | 调试账号与 E2E 临时数据写入的环境白名单 | 执行调试数据写入时必填；仅 `dev/development/local/test/testing` 放行，空值、未知值和生产值全部拒绝 | `dev-users`、后端 E2E 健康检查和临时用户夹具每次执行时读取 |
| `AI_STOCKS_E2E_WRITE` | `backend/devtools/environment_guard.py`、`/api/health/e2e` | 允许 Playwright 创建并物理销毁临时 PG 用户 | 默认未启用；只有精确值 `1` 放行，且必须同时满足本地/测试环境白名单 | 启动被测后端和执行 Playwright 时必须同时显式传入；回归结束后重启后端移除 |
| `AI_STOCKS_E2E_LOGIN_BYPASS` | `backend/devtools/environment_guard.py::e2e_login_rate_bypass_enabled()`、`backend/services/auth_service.py::login` | 豁免登录接口的单 IP 限流（`login_rate_per_min`），供全量 Playwright 三视口并行密集登录 | 默认未启用；须满足上表调试环境白名单 + `AI_STOCKS_E2E_WRITE=1` + 本变量=`1` 三重门控同时成立。仅放开 login 的 IP 限流，账号锁定/失败计数/验证码等其余防滥用不受影响；生产（prod 强制去 E2E_WRITE）永不满足 | 仅全量 E2E 临时使用；启动被测后端时显式传入，回归结束后重启后端移除 |
| `AI_STOCKS_DUCKDB_READ_ONLY` | `backend/storage/duckdb_client.py::get_client()`、`backend/storage/ddl.py::init_db()` | 后端以只读模式连接 DuckDB（不持单文件写锁、跳过 DDL/sequence 初始化） | 默认未启用（读写）；仅值为 `1` 时只读。公开回测时后端与夹具跨进程只读同一行情库，后端须以只读启动。实际写 DuckDB 的夹具须先停服，见 [E2E 指南](../testing/e2e-automation.md) | 仅 E2E 临时使用；生产/日常保持缺省读写。回归结束后重启后端移除 |
| `AI_STOCKS_DUCKDB_READ_POOL_SIZE` | `backend/storage/duckdb_client.py::get_read_client()` | 覆盖 DuckDB 逻辑只读连接池大小 | `0..32`；缺省读 `duckdb.read_pool_size=4`，设 `0` 会回退到专用写连接串行查询 | 启动时读取，修改后重启 |
| `AI_STOCKS_TASK_STORAGE_BACKEND` | `backend/storage/task_runtime.py` | 选择任务/日志/调度运行态存储 | `auto`（默认）只在 PG 存在 `migration.task_runtime_pg_v1` applied 标记后使用 PG；标记不可读时 fail-closed，不猜测切库；`duckdb` 仅用于已执行受控回退后的紧急切回；`postgres` 缺标记也会 fail-closed | 启动时读取，禁止运行中切换或双写 |
| `AI_STOCKS_ENV_FILE` | `scripts/load-local-env.sh` | 覆盖后端和 Playwright 启动器要读取的变量文件路径 | 仅自动化验证变量加载器时使用；日常缺省为仓库根目录 `.env.local` | `start.sh` 及 `scripts/run-playwright.sh` 启动子进程前 |
| `AI_STOCKS_FILE_LOG` | `backend/common/logging.py` | 直接运行 CLI 时额外写 `logs/ai_stocks.log` | 可选；仅值为 `1` 且未被日志收集器托管时开启；此兼容文件不参与服务归档 | `start.sh` 启动的服务始终只由收集器写 `logs/backend.log`，避免额外产生不受清理的副本 |
| `PYTHON` | `start.sh` | 选择后端启动脚本使用的 Python 可执行文件 | 可选；默认 `python` | 必须在调用 `./start.sh` 前的 shell 环境中设置；当前脚本在读取 `.env.local` 前确定该值 |
| `WEB_PORT` | `start-web.sh` | 选择 Vite dev server 端口 | 可选；默认 `5173` | 必须在调用 `./start-web.sh` 前的 shell 环境中设置；该脚本不读取 `.env.local` |

> 邮件 `mail.*` 采用「YAML 安全基线 + 环境变量覆盖」：`config/settings.yaml` 的 `mail` 段默认 `enabled=false`、账号留空（个人/部署账号不入仓库），真实开关与账号由上表 `AI_STOCKS_SMTP_*` 覆盖（`Settings.mail_config()` 叠加），密码只走 `AI_STOCKS_SMTP_PASSWORD`。

[反向代理部署模板](deploy-reverse-proxy.md)列出网络隔离和验收条件。`server.trust_forwarded_for`（YAML，默认 `false`）控制是否信任 `X-Forwarded-For` 作为限流键 IP——直连公网时保持 false（用 socket 连接地址，防伪造头绕过 per-IP 限流），仅在可信反代覆盖 XFF 且后端禁止绕过代理直连时置 true。

> 同花顺 Cookie 的来源优先级保持“环境变量 > 受控文件 > 页面加密配置”。`ths_board.cookie_validity_days` 默认 30 天，仅对具有可靠保存时间的页面配置计算到期提醒；环境变量和文件不伪造到期日。数据源“测试连通”会访问匿名态受限的概念深页验证登录态，明确登录墙记录为失效，网络、限流或上游异常只记录校验失败。脱敏校验结果保存在 `app_config` 内部运行键，Cookie 替换或清除时同步失效旧结论。

前端代码没有项目自定义 `VITE_*` 运行配置。当前只使用 Vite 内置的 `import.meta.env.MODE` 和 `import.meta.env.DEV` 做测试/开发期分支；API 基址固定为同源 `/api`，开发期由 Vite proxy 转发到 `127.0.0.1:8000`。

后端 pytest 会在 `backend/tests/conftest.py` 模块导入期用 `os.environ.setdefault("AI_STOCKS_JWT_SECRET", "...")` 注入测试默认密钥，部分用例再用 `monkeypatch` 覆盖或删除环境变量。该默认值只服务测试进程，不代表应用运行有默认 JWT 密钥。

## 配置来源与生效范围

### 1. 变量文件

| 文件 | Git 状态 | 自动加载者 | 职责 |
|------|----------|------------|------|
| `.env.local.example` | 跟踪 | 无 | 本机模板，只放变量名和示例注释，不放真实密钥 |
| `.env.local` | 忽略 | `./start.sh`、`npm run test:e2e(:ui)` | 本机后端服务、受控 devtool 与 Playwright 变量，可写 `KEY=value` 或 `export KEY=value` |
| `.env` / `.env.*.local` | 忽略 | 当前脚本无自动读取 | 保留给人工或外部工具，项目脚本不依赖它们 |
| `config/settings.yaml` | 跟踪 | 后端配置模块 | 非敏感基线配置；敏感值不写入 |

`duckdb.read_pool_size/read_acquire_timeout_sec/slow_query_ms` 是启动期非敏感基线，分别控制逻辑只读连接数、借连接最长等待和慢查询告警阈值。DuckDB 要求同一进程连接使用一致打开配置：默认服务的读连接物理上仍是 read-write 配置，由 statement type 校验只允许单条 `SELECT`/读 PRAGMA/`EXPLAIN`；`AI_STOCKS_DUCKDB_READ_ONLY=1` 时写连接和读池统一以物理只读配置打开。

`start.sh` 与 `scripts/run-playwright.sh` 通过 `scripts/load-local-env.sh` 在项目根目录执行
`set -a; source .env.local; set +a`，因此 `.env.local` 里的变量会同时进入后端服务、
`./start.sh dev-users`、`./start.sh e2e-user` 和 Playwright 子进程。前端认证 helper 只读取
已经导出的进程变量，不再实现一套不完整的 `.env.local` 文本解析。直接运行 Python CLI 或
`playwright test` 仍不会自动 source 该文件；需要 PG/JWT/Redis 配置的调试账号维护必须走
受控 `start.sh` 动作，E2E 必须走 npm 脚本，避免连接到与后端不同的存储或使用不同登录密码。
`AI_STOCKS_ENV_FILE` 只为加载器自动化回归提供临时变量文件，不作为日常多环境切换入口。

会物理清理临时用户资产的 Playwright 用例还有两层额外保护：

1. 操作时为后端与 Playwright 进程明确设置 dev/test/local 环境及
   `AI_STOCKS_E2E_WRITE=1`。健康检查与 Python 夹具校验上表的本地测试环境白名单和写入开关。
2. 后端从实时 PG 连接生成不可逆指纹；夹具在创建和销毁前用同一算法校验指纹，避免 `.env.local`
   PG 覆盖未传导或后端运行中切库时误写、误删另一数据库。

`./start.sh prod` 不信任变量文件里的环境标记：启动生产模式前会强制
`AI_STOCKS_ENV=production` 并移除 `AI_STOCKS_E2E_WRITE`，因此误把本地 `.env.local`
复制到生产也不会开放调试数据写入口。

### 环境身份与运行模式

`start.sh` 的 `dev/prod` 参数控制热重载与监听方式，`AI_STOCKS_ENV`（兼容回落 `ENV`）控制调试工具的环境守卫。开发启动不会自动补 `AI_STOCKS_ENV=dev`，因此两者必须分别核查。

已确认的本机开发环境在 Git 忽略的 `.env.local` 中持久化 `AI_STOCKS_ENV=dev`；这让后续 AI 会话执行 `./start.sh dev-users --list` 时自动继承标记，无需每次手写前缀。不要把个人变量文件内容整体输出到日志或对话。共享/生产部署必须使用对应真实环境值；普通页面验收不设置 E2E 写入或限流豁免开关。

在仓库根目录按以下顺序核查：

1. 执行 `./start.sh status`，确认当前 PID 与服务就绪；未运行时脚本也返回 0，运行中只显示汇总。脚本内部核对 [健康接口](../../backend/api/health.py) 的 `status=up`、DuckDB/PG/Redis 状态及可信任务数，不能仅凭 HTTP 200 判断正常。DuckDB 健康探测实际读取 `stock_basic`，避免数据库失效时 `version()` 仍可执行造成误报。存储降级但 PG 任务数可信时，安全停服仍可执行。
2. 读取 `logs/backend-runtime.json` 的 `pid`、`mode`、`safeEnv.AI_STOCKS_ENV`（兼容 `safeEnv.ENV`）与 `envFile`；PID 必须匹配。档案不存在或 PID 不匹配时标记为未知，不能将历史档案当作当前进程状态。
3. `.env.local` 是后续命令与启动的配置，不会更新已运行进程；改动会让旧档案的变量文件摘要失配。需要生效时先通过脚本检查并停止空闲服务，再按原启动模式启动，禁止伪造或手工改写运行档案绕过校验；随后重新确认健康、PID 和环境标记。
4. 需要固定调试账号时，按[测试用户指南](../testing/test-users.md#ai-使用指引)检查账号。遇到 `<unset>`，先核对变量文件加载情况。已确认本地用途且目标无冲突时按上文补齐标记、重试，不能直接跳过页面验收。

调试工具接受的环境别名见[环境变量总表](#2-环境变量总表)。管理员初始密码的例外只接受 `dev/test/local`。环境守卫只核对进程标记，不能识别所有共享或生产数据库。写入前必须另行确认实际连接目标及归属。

运行档案仅保存恢复所需的安全字段和摘要，不是认证授权凭据；`dev` 标记也不能代替 E2E 写入授权和数据库指纹校验。

### 文件日志归档与清理

`start.sh` 与 `start-web.sh` 共用 `scripts/service_runtime.py` 启动入口。macOS 通过用户级临时 launchd 作业启动服务与收集器，使其 resource/jetsam coalition 脱离 Codex 等桌面应用；只有独立 session 或父 PID 变为 1 不能证明解除应用生命周期归属。作业不安装登录项、不自动重启，业务退出后移除；启动握手失败只撤销本次唯一作业，不退回应用归属启动。其他平台沿用独立 session。后端原有 PID/进程组和运行档案契约不变，启停仍走项目脚本。

macOS 启动环境通过权限为 `0700` 的临时目录和 `0600` 的文件交接，worker 读取后删除环境快照，握手结束清理目录；不把密钥放入 launchctl 参数或持久 plist。`logs/backend.lifecycle.log`、`logs/frontend.lifecycle.log`（专用端口相应带端口后缀）记录启动 PID、退出码、退出信号和临时作业标识，复用对应服务的滚动/保留策略，不记录命令或环境。可用 `launchctl print pid/<业务PID>` 核对 coalition 名称属于 `local.ai-stocks.*`，不能仍属于桌面应用。该归属检查不替代健康检查；应用更新退出的实际链路只在明确安排的维护窗口验证。

输出日志仍由 `scripts/service_logs.py` 收集各自服务及子进程的 stdout/stderr，覆盖应用日志、Uvicorn、Vite 与启动异常。收集器与服务分别使用独立 session；热重载仍共享同一输出管道，服务组退出后收集器读到 EOF 退出。每个日志路径使用文件锁保证单写入者，初始化失败时不启动业务进程。脚本托管时内部设置 `AI_STOCKS_LOG_COLLECTED=1`，阻止应用额外写一份 `ai_stocks.log`；该内部标记不需要用户配置。

策略读取 YAML 基线 `logging`，遵循 `AI_STOCKS_CONFIG`，不读取 PG `app_config`。修改后须重启对应服务，不随应用热重载或 `/api/config/reload` 更新。

| 配置项 | 后端 | 前端开发服务器 |
|--------|------|----------------|
| 当前文件 | `logs/backend.log` | `logs/frontend.log`，非 5173 实例为 `logs/frontend-{port}.log` |
| `max_file_mb` | 50 MiB | 20 MiB |
| `retention_days` | 30 天 | 7 天 |
| `total_size_mb` | 1024 MiB | 200 MiB，每个端口独立计算 |

- 按北京时间跨日或达到单文件大小上限滚动，归档示例为 `logs/archive/backend.2026-10-21.000001.log.gz`。同日序号递增，重启不覆盖当前文件或已有归档。字节流按大小切分，极长单行或 UTF-8 字符可能跨文件；分析此类原文时按日期和序号拼接解压内容。
- 启动时清理过期与超容量归档；运行中每 `logging.cleanup_interval_sec` 秒检查一次（默认 300 秒），没有日志输出也检查跨日和过期。新产生输出时同步检查日期和大小。保留期按归档日期计算，删除早于“北京时间今日减保留天数”的文件；容量超限时优先删除最旧归档，因此不保证保留满上述天数。
- 当前文件另受单文件上限约束，不计入归档总量。首次遇到旧的大文件先整体移动，压缩延后至运行期维护，避免阻塞启动握手。压缩用临时文件完成后原子替换，成功前保留原始归档；中途退出或压缩失败留下的原文在后续维护重试，未压缩原文也计入容量限制。
- 只清理当前日志 basename 的受管归档，不删除其他端口、其他服务或未知命名文件。现有 `logs` 动作使用 `tail -F`，归档更换文件后继续跟踪。
- 该策略只管理脚本启动的文件日志。PG 的 `task_log` 仍执行每任务 2,000 条与启动时 30 天清理，`audit_log` 仍按 `audit.retention_days` 和审计清理调度执行；浏览器控制台错误不自动采集到 Vite 日志。

### 2. YAML 基线与缓存

`get_settings()` 只负责 `config/settings.yaml` 基线读取和 Pydantic 校验，结果用 `lru_cache(maxsize=1)` 缓存。它不能访问数据库，因为 DuckDB/PG/Redis 客户端初始化会依赖 `get_settings()`，在这里合并数据库覆盖层会形成初始化环。

`reload_settings()` 只清 `get_settings()` 缓存并重读 YAML。`GET /api/config` 返回 YAML-only 的 `get_settings()` 结果；`POST /api/config/reload` 适用于人工修改 YAML 后刷新基线缓存，不负责写数据库覆盖层。

`limit_ladder.queue_timeout_sec` 是天梯排队的 YAML 基线，默认 900 秒，范围 30～86400 秒；不开放 `app_config` 覆盖。共享写准入、日期任务协调与页面返回的绝对期限使用同一缓存值，reload 或重启后生效；期限始终从请求首次创建时间计算。

股本历史自动轮询的 YAML 基线参数为 `datasource.capital_review_batch_size`（默认 50，0 关闭）和 `capital_review_interval_days`（默认 7）；读取有效配置时生效，未增加 Web 覆盖项。它们控制日常采集内部复查，不改变调度任务的启停。

### 3. 生效配置与数据库覆盖层

运行期业务参数应优先调用 `get_effective_settings()`。它每次读取 YAML 原始 dict，再从 PostgreSQL `app_config` 读取白名单覆盖项，按点分路径深合并后重新校验为 `Settings`。

PostgreSQL `app_config` 是当前系统设置覆盖层的权威表：

| 字段 | 含义 |
|------|------|
| `key` | 点分路径，例如 `datasource.update_concurrency` |
| `value` | JSON 字符串，保留布尔、整数、浮点等类型 |
| `updated_at` | 覆盖值最后更新时间 |

写入口是 `AppConfigRepo.set_many()`，只接受 `CONFIG_GROUPS` 派生出的 `WHITELIST`，并逐项做类型、枚举和范围校验；任一项非法则整批拒绝。当前 Web 系统设置按访问安全、数据治理和研究运行组织认证、数据源、同花顺板块、审计、回测成本及界面基线等白名单配置；隐藏的 `scheduler.*` 只服务旧配置迁移。

系统配置操作统一位于当前页签的 `AppTabToolbar`，纯命令组通过 `actionsAlign=end` 在所属区域内右对齐，校验或失败反馈独立放下方：保存只提交当前页签的改动；「还原修改」只将当前页签草稿退回最近加载的已保存值，不写数据库；「刷新」重新读取服务端基线、关联继承元数据及数据治理来源状态，保留全部未保存草稿（含请求期间的新输入），不执行来源探活。「恢复默认」仅在当前页签存在页面覆盖时启用，采用危险色描边与确认提示，删除当前页签的全部覆盖（含页面凭据），回退到当前部署默认值并立即生效，保留其他页签草稿。写入成功但回读失败时保留现场并阻止重复写入，须先刷新核对最新基线。

同名的 DuckDB `app_config` 仍存在于旧 DDL 中，但不再作为运行期系统设置覆盖层。DuckDB 旧配置表只允许作为旧版本迁移读取源和回滚依据保留；新增运行期系统配置不要写 DuckDB `app_config`。

布局与用户偏好不走 `app_config`：

| 配置类型 | 权威表 | 说明 |
|----------|--------|------|
| 视觉预设 | PostgreSQL `layout_preset` | 系统管理员维护的外观目录及 token 覆盖，不作为页面布局覆盖层 |
| 页面布局默认 | PostgreSQL `layout_page_config` | 单页面 page 层默认值 |
| 组件字段开放策略 | PostgreSQL `layout_field_policy` | 在代码最大层级内控制组件字段可开放到 page/user 的策略 |
| 页面布局/组件用户层 | PostgreSQL `layout_user_config` | 只保存真实 pageKey 的布局与组件用户层；组件路径保存必须带真实 `PageLayout` 校验归属 |
| 非布局用户偏好 | PostgreSQL `user_preference` | 明暗模式、导航、界面比例、K 线和页面业务默认偏好；回测日期、方案选择及当次运行现场不属于持久偏好 |
| 设置抽屉跨页面偏好 | PostgreSQL `user_preference` | `scope='global'`、`pref_key='settings-drawer'`；`size`、全局一级 `collapsedSections`、按页面隔离的 `collapsedGroups`，旧 `defaultCollapsed` 仅兼容读取 |

#### 旧版平台配置迁移

旧库的布局预设、页面默认值、字段策略和旧 `app_config` 由[配置迁移器](../../backend/services/migrate_config_storage.py)处理。先按[独立 CLI 前提](../../AGENTS.md#独立-cli)确认两库、环境和授权，停服备份。涉及敏感配置时须先准备可用的加密密钥。

- `migrate-config-storage` 默认执行实迁。`--dry-run` 只预演数据搬迁，仍会执行 PG 建表语句，可能创建缺失表。先核对源行数、待新增、冲突键和迁移标记。
- 实迁遇到同键布局会更新，`app_config` 仅补缺。迁移标记 `migration.config_storage_pg_v1` 与数据在同一事务提交，已有标记时跳过。`--force` 会重跑，使用前必须确认布局覆盖风险。
- 核对退出码、迁移后行数、标记和实际布局读取来源，再按原运行方式恢复。失败先核对表结构和事务结果，保留旧库与备份，勿直接强制重跑。

#### 行情请求参数与来源能力

系统配置「数据治理」是采集请求参数、访问凭据和数据源能力/健康的统一管理入口；调度页只管理任务。`backend/config/source_registry.py` 登记实际来源额度组，`backend/datasource/request_policy.py` 维护生效请求策略与真实 HTTP 发送，`backend/datasource/request_runtime.py` 原子控制共享频率、网络并发和冷却，`backend/services/data_sources.py` 的能力清单供界面列示和显式测试。AKShare 是接入器，不是单一网站；主备选择仅控制支持切换的行情能力，股本、分时与板块仍按各自接入契约取源。

| 配置 | 统一消费口径 | 生效边界 |
|---|---|---|
| `datasource.update_concurrency` | 单任务工作单元默认上限；任务显式并发参数优先；日线和最新日市值落库时预取下一窗口，材料总量至多两倍工作并发；分时按股票并发取源，归档、来源证据和 checkpoint 由主线程收口 | 任务开始确定；BaoStock批量取源由任务内统一执行器复用至多四路独立进程；每进程会话串行，板块成分和指数工作并发读取下列各阶段专属配置 |
| `datasource.rate_limit_per_sec` | 实际来源的请求起始频率上限；Redis TIME + 原子脚本跨线程/进程合计，分页和重试计入；新浪行情/分时共享 `sina`，东财股本/估值共享 `eastmoney`，上交所使用 `sse`，股票列表SDK内部的深交所和北交所请求分别使用 `szse` / `bse`（不改变入库股票池），同花顺个股/指数分钟和板块分别保护 | 下一次网络尝试；等待支持取消，不持有覆盖整个HTTP响应的排他锁；Redis失败不绕过保护 |
| `datasource.network_concurrency` | 每来源真实网络在途上限，默认6；独立于任务工作并发，BaoStock跨进程上限4、进程内会话串行；所有BaoStock场景共同消费同一Redis额度，任务内进程池容量不超过任务工作并发与来源生效并发；基础资料、ST专项、日线兜底/参考价、退市历史、指数和日历复用同一机制，来源覆盖设为2或1时分别回退两路或原生单会话；板块允许独立会话并发，基线来源覆盖为8 | Redis原子准入；降低后等待已有请求自然收敛，不强断连接 |
| `datasource.sources.<group>.*` | 已登记来源可分别覆盖频率、网络并发、超时、尝试次数和退避；NULL继承通用参数；原同花顺显式请求覆盖仍优先保留 | 保存后通知其它进程；来源硬约束继续有效 |
| `datasource.request_wait_timeout_sec` | 额度、冷却及本机会话锁每次等待的上限，默认300秒；不提前占用网络槽，取消会清理等待记录 | 网络准入与本机会话等待分别有界，非整个任务总时限 |
| `datasource.cooldown_sec` | 仅429没有有效 `Retry-After` 时使用的冷却兜底，默认30秒；429或5xx携带有效提示时按服务端时间共同等待，界定为1～600秒；普通5xx、超时、断连及SDK查询失败只执行当前请求原有有限重试 | 同来源跨线程/进程共享显式冷却；到期直接恢复配置并发，普通失败和在途成功均不能提前清除其他请求已登记的冷却 |
| `datasource.max_response_mb` | 单次响应读取容量，默认32MiB；超限关闭响应并报告应缩小分页或区间 | 每次尝试的策略快照 |
| `datasource.socket_timeout_sec` | 每次网络尝试的连接和读取超时；不是总任务时限；requests唯一发送包装覆盖AKShare内部HTTP及直连接口 | 下一次请求；在途请求保持已有值 |
| `datasource.max_retries` | 每个真实HTTP请求的总尝试次数，包含首次；同一取源中语义重取、401刷新与传输重试共用逐URL及请求体预算，分页分别计数；单来源语义重取也消费该来源覆盖，跨网站聚合用通用语义预算且各URL仍受实际来源保护；预算耗尽向上透传，禁止业务层再次放大；HTTP 400/403/404/405/410/422不原样反复请求，401继续由来源处理凭据刷新，429与5xx保留有限重试，仅429或有效 `Retry-After` 触发来源共同冷却；BaoStock按SDK查询计数 | 开始一次请求操作时读取 |
| `datasource.retry_backoff_sec` | 指数退避起点，如2秒对应2、4、8……秒；限流与退避均可取消 | 新尝试序列读取；同一序列沿用快照 |
| `intraday.source_recheck_interval_sec` | 仅分时采集任务定向补齐使用的成功响应复查间隔，默认900秒，0关闭；近期无更好候选时暂缓重复取源，不改变质量事实。质检单条/批量/定时修复及失败重试不消费该间隔；技术失败不受此间隔限制 | 每次证据判定读取有效快照；配置保存通知与至多5秒轮询共用请求配置机制 |
| `datasource.baostock_login_timeout_sec` | 仅登录等待；登录后恢复普通请求超时；SDK适配器的进程会话锁覆盖登录、查询、游标读取、失效清理及退出，采集与探活共同受保护 | 下一次SDK查询读取 |
| `ths_board.member_concurrency` | 板块成分工作并发，基线8、范围1～16；任务/CLI显式并发优先，每线程独立会话和动态v，主线程落库与维护成功断点 | 每轮成分阶段开始确定；不受个股通用工作并发影响 |
| `ths_board.bar_concurrency` | 板块指数工作并发，基线8、范围1～16；任务/CLI显式并发优先，与成分并发共用有界队列和来源额度，每线程独立会话，主线程落库与维护成功断点 | 每轮指数阶段开始确定；独立于成分和个股工作并发 |
| `ths_board.min_interval_sec` | 板块接口最小起始间隔，基线0.125秒；与该来源生效频率取更严格值，基线来源频率及网络并发覆盖均为8；不用于股票分钟 | 下一次板块请求 |

旧 `datasource.failure_threshold` 不再作为可编辑配置或冷却触发条件；已有 `app_config` 行保留但不消费，旧 YAML 字段仍可兼容解析。升级不清空在途额度，已有冷却截止时间自然到期。

`ths_board.timeout_sec/max_retries/retry_backoff_sec` 是保留的旧显式覆盖，默认 NULL 表示继承通用配置。已有 YAML/PG 自定义值不删除、不改写，系统页的「旧请求覆盖」可查看，关闭「单独设置」并保存为 NULL 后恢复继承；实际来源行显示「保留旧显式覆盖」及有效参数，避免误以为通用设置已经覆盖了它。历史回填年限、板块成分更新间隔、Cookie期限和访问凭据分别归入范围、业务规则与凭据，不与网络参数混用。Cookie保持环境变量 > 受控文件 > 页面加密配置，不回显原文。

Cookie校验记录与实际生效凭据的指纹绑定；登录墙只对当前生效Cookie登记失效，旧实例或显式注入的其他凭据不能覆盖当前状态。真实校验返回前再次核对当前凭据，忽略更换前的迟到结果。数据源测试除了HTTP，还须隔离登录态校验记录的写入仓库，避免模拟登录墙污染共享配置。

同花顺资金流空壳页与指数年度空响应的补取也消费该生效策略，与网络失败和401刷新共用每页/年度请求的尝试预算（包含首次），不另设固定补取次数。板块指数质检修复只调用一次采集编排，由来源逐年度补取，避免任务重试与网络重试相乘；取消检查覆盖请求前后及退避等待。

请求设置使用带内容版本的进程内有效快照：每秒检查Redis变更通知，至多5秒重新校验PG/YAML以恢复通知丢失或直接修改；HTTP与BaoStock登录参数共用快照，请求热路径不逐次读取整份配置。配置整批写入同一PG事务，提交后通知。PG读取异常时保留最近有效版本并显示异常；从未取得有效快照时停止外部请求，不静默回落另一套限额。Redis准入故障同样禁止绕过保护。网络额度持有到响应读取或关闭；仅正常释放或确认死亡的本机PID可回收，不能凭固定TTL假定旧请求已结束，其它主机的未确认遗留额度需人工核查。HTTP发送控制在冷启动并发调用时也只安装一层；本机会话与备用源锁等待支持取消，未传新上下文的内部调用继承外层任务取消信号。

能力表分别列示新浪行情、BaoStock、东财股本/估值、上交所股本核验、同花顺板块和新浪、同花顺两种分时来源，展示有效请求规则、来源网络并发、默认工作并发、配置版本及共享运行指标。来源运行状态为Redis聚合短状态，近一分钟频率为该窗口请求数除以60，不是配置上限；没有样本或读取异常明确显示不可用。BaoStock的计数单位是含登录/游标的SDK查询，其它来源为实际HTTP请求。新浪行情以日历接口作代表测试，股本与上交所分别使用轻量估值/转股统计请求；测试通过只证明代表接口返回有效响应，不保证该来源的全部接口或数据覆盖。Cookie登录态独立校验，不能由匿名接口连通推断。

任务观测中的 `configured_work_concurrency` 记录本阶段配置容量，`work_concurrency` 记录受本轮待采工作单元数约束的有效容量；复用已取得材料的落库步骤不覆盖外层取源并发。`retry_wait_seconds` 单独累计HTTP、SDK和语义重取的真实退避时间，取消也记录已等待部分，状态为 `retry_wait`；`wait_seconds` 继续表示来源准入/冷却等待。并发时这些耗时按线程累计，不能相加当成任务墙钟耗时。

查看来源状态只读PG最近测试及Redis运行聚合，不触网；`data-source:test` 仍是系统级权限，显式测试可按来源单项执行，全部测试逐项更新。数据源或同花顺板块配置有未保存修改时禁用测试，避免把草稿当成生效值；访问安全等无关草稿不阻止来源测试。历史测试/最近测试成功时间保留，新增能力在首次测试前显示未测试；并发结果按实际测试时间收敛，较旧结果不得覆盖较新状态或丢失成功记录。无需重置真实 `app_config`、健康记录或菜单。

### 4. 读取规则

| 场景 | 应使用 |
|------|--------|
| 启动期路径、DuckDB 文件、PG/Redis 连接参数、服务端口 | `get_settings()` + 环境变量派生方法 |
| 数据源限流/并发/超时、回测成本、认证开关/限流、审计保留期等运行期参数 | `get_effective_settings()` |
| 布局预设、页面默认和组件字段开放策略 | `LayoutConfigRepo` 读取 PG 布局配置表 |
| 页面布局/组件用户偏好 | `/api/layout/users/{pageKey}`，保存真实 pageKey 且组件路径带真实 `PageLayout` |
| 明暗模式、导航模式、界面比例、工作页签折叠、页面业务默认偏好、K 线偏好 | `/api/user-preferences` / `/api/user-preferences/bulk` |
| 评分方案、买卖方案、筛选方案 | 对应 profile/version 表，不走环境变量 |
| 定时任务定义 | `scheduled_job` 表，不再用 `scheduler.*` 作为运行态配置 |
| 调试账号密码 | [测试账号](../testing/test-users.md)校准及 Playwright 登录读取 `AI_STOCKS_TEST_USER_PASSWORD`，不影响已有会话 |

新增配置项时先判断它是敏感启动变量、非敏感 YAML 基线、Web 可改运行期参数、平台布局配置、用户自有偏好，还是业务资产配置。敏感值只放环境变量；可由系统管理员在线修改的运行期参数必须进入 `CONFIG_GROUPS` 白名单并落 PostgreSQL `app_config`；布局配置使用 PG 布局配置表；登录用户自有 UI/页面偏好使用 `user_preference`；方案类配置应进入对应业务表并保留版本/归属规则。

工作页签折叠保存为 `scope=global`、`pageKey=""`、`prefKey=workspace-tabs`、`value.collapsed`，首次默认 `true`。本地缓存按租户/用户隔离；仅待同步的手动意图优先于旧远端，写回成功后恢复远端权威，避免立刻刷新丢失选择。

### 5. 前端 localStorage 边界

localStorage 不作为登录用户配置或偏好权威。在配置与偏好链路中，允许范围仅限：

| 用途 | 说明 |
|------|------|
| 登录态 token | 当前认证存储仍由 `frontend/src/api/authToken.ts` 管理，不属于本配置链路 |
| 登录前主题读取 | 首屏可先读本地主题，登录后以 `user_preference(global/theme)` 同步 |
| 离线/接口失败 fallback | 页面可继续使用旧本地值渲染，不能宣称云端已保存 |
| 旧偏好迁移源 | 登录后由前端迁移器一次性迁到 PG，并写迁移 marker |

公开外观目录可用于登录前首屏缓存。当前实现还将视觉预设选择 key 保存在本地，该选择尚未接入 PG 同步，属于现有持久化边界，不能据此扩大其他登录用户偏好的本地权威范围；见[前端布局实现](../configurable-layout-system/frontend-layout.md#视觉预设明暗模式与比例装配)。

临时搜索、查询现场和当次运行参数不属于 localStorage 持久偏好；按 DESIGN 的状态生命周期选择实例会话、URL 或统一的返回现场 sessionStorage 入口。页面设置折叠属于已声明的持久偏好，按 DESIGN“设置抽屉”执行。各本地 fallback 的身份隔离现状见[前端布局实现](../configurable-layout-system/frontend-layout.md#权限兼容与变更影响)，不能把允许回退解释为已满足全部身份隔离要求。

`stockSet` 这类“当前股票集合/工作上下文”不是配置项，也不按用户偏好权威处理；如果后续要云端化，应按用户资产或工作集单独设计。

## 风险事项

| 等级 | 风险点 | 影响 | 建议 |
|------|--------|------|------|
| <span style="color:#dc2626">●</span> 高 | 直接运行 CLI 不加载 `.env.local` | CLI 可能缺 JWT/PG/Redis 环境变量并连接错误数据库 | 调试账号与 E2E 临时用户只通过 `./start.sh dev-users/e2e-user` 执行；夹具另校验后端实时 PG 指纹 |
| <span style="color:#dc2626">●</span> 高 | 环境标记或 E2E 写开关不明确 | 在生产、共享公网或不确定环境创建/物理删除测试数据 | 调试写入环境白名单 fail-closed；E2E 物理写还须 `AI_STOCKS_E2E_WRITE=1`，结束后立即移除并重启后端 |
| <span style="color:#dc2626">●</span> 高 | `AI_STOCKS_ADMIN_PASSWORD` 不覆盖已有密码 | 以为改变量即可改 admin 密码，但已有 `password_hash` 不会被 seed 覆盖 | 生产首部署前设置好；已有账号改密走系统功能或专门维护脚本 |
| <span style="color:#f59e0b">●</span> 中 | 连接客户端缓存了初始化时的 DSN/URL | 改 PG/Redis 环境变量后旧连接池仍使用旧连接信息 | 改连接类变量后重启服务 |
| <span style="color:#f59e0b">●</span> 中 | `get_settings()` 与 `get_effective_settings()` 用错 | Web 覆盖值不生效，或启动期初始化访问数据库形成依赖环 | 启动期用 `get_settings()`，运行期业务参数用 `get_effective_settings()` |
| <span style="color:#16a34a">●</span> 低 | PG `app_config` 不可用时静默回落 YAML | Web 改参看起来保存了，但读取时回退默认值 | 排查时同时看后端日志、PG 连接和 `/api/data/settings` 的 overridden 状态 |
