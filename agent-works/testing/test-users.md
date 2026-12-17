# RBAC 测试用户维护清单

本清单列出本地开发/测试库的固定调试租户、账号、角色、权限场景及校准命令；账号配置由 `backend/devtools/rbac_test_users.py` 维护。

## AI 使用指引

- 先按[环境身份与运行模式](../platform/environment-configuration.md#环境身份与运行模式)确认运行档案及实际数据库归属，再执行 `./start.sh dev-users --list`。账号缺失、角色漂移或权限异常时按下方维护命令校准。
- 按[菜单与权限](../platform/system-rbac-tenant.md#新页面接入菜单和权限)选择能覆盖场景的最小权限账号：系统页用 system，租户管理用 tenant_admin，普通业务链路用 normal，权限边界用 board_only、stocks_only、stocks_group、backtest_view、trade_discipline_view、trade_discipline_submit。
- `admin` 是平台系统管理员账号，归属 `default` 租户；密码来源和覆盖边界见 [environment-configuration.md](../platform/environment-configuration.md)。它不属于本清单的 `debug_*` 调试账号，不用于替代最小权限或无权限场景。
- 不把固定调试账号作为 pytest 依赖；自动化后端用例继续在用例内创建临时用户。
- 不在生产、共享公网或不确定环境创建或使用这些账号，不把测试密码写入需求、计划、提交信息或测试结论。

## 与本地环境配置的关系

| 账号体系 | 代表账号 | 密码规则入口 | 用途 |
| --- | --- | --- | --- |
| 平台系统管理员 | `admin` | [environment-configuration.md](../platform/environment-configuration.md) | 初始化、系统级运维、最高权限验收 |
| RBAC 调试用户 | `debug_*` | [environment-configuration.md](../platform/environment-configuration.md) | 页面和接口权限验收 |

## 维护命令

在仓库根目录执行。先按[环境识别](../../AGENTS.md#环境识别)确认数据库归属和本地或测试环境标记，不能靠临时改标记放行未知实例。以下命令按目的选择，不连续运行。

| 目的 | 命令与影响 |
|---|---|
| 查现状 | `./start.sh dev-users --list` 只查询调试用户，核对租户、状态和角色 |
| 保留密码校准 | `./start.sh dev-users --keep-password` 创建缺失账号、校准角色并补缺失密码，保留已有密码 |
| 统一重置 | `./start.sh dev-users` 默认还会重置全部固定调试账号的密码，确认确需重置后再用 |

两种校准都会调用 PG 初始化，更新权限版本并清理缓存。执行后用 `--list` 复核，按场景重新登录。命令只报告密码来源。人工登录和 Playwright 使用同一份 `AI_STOCKS_TEST_USER_PASSWORD`，本地未设置时取[调试账号工具](../../backend/devtools/rbac_test_users.py)的 `DEFAULT_PASSWORD`。保留旧密码时，不能从当前配置推断其值。

人工维护未传指纹时不会自动比对目标库。[E2E 自动校准](e2e-automation.md#调试账号)须先取得被测后端实时 PG 指纹，给保留密码的命令追加 `--expected-pg-fingerprint` 及该指纹。格式或目标不匹配时，在 `init_pg_db()` 和账号写入前拒绝执行。

## 固定租户

| 租户 ID | 用途 |
| --- | --- |
| `debug_tenant` | 非 system 调试用户统一租户，避免污染 `default/admin` 平台公共资产 |
| `default` | 仅 `debug_system` 使用，模拟平台系统管理员 |

## 固定用户

| 账号 | 租户 | 角色/权限 | 用途 | 预期可访问 |
| --- | --- | --- | --- | --- |
| `debug_system` | `default` | `system` | 系统管理员全量回归 | 全部系统页和业务页 |
| `debug_tenant_admin` | `debug_tenant` | `tenant_admin` | 租户管理员调试 | 业务页 + 用户管理 |
| `debug_normal` | `debug_tenant` | `normal` | 普通默认业务用户 | board/stocks/sectors/screen/backtest/training/trade-discipline |
| `debug_board_only` | `debug_tenant` | `debug_role_board_only`：`board:view` | 每日榜单最小权限 | 仅每日榜单 |
| `debug_stocks_only` | `debug_tenant` | `debug_role_stocks_only`：`stocks:view` | 个股页无分组权限回归 | 个股主体可用；不请求自选分组 |
| `debug_sectors_only` | `debug_tenant` | `debug_role_sectors_only`：`sectors:view`、`sector-watchlist:view`、`sector-watchlist:update` | 板块页无个股权限回归 | 板块列表、详情和自选可用；成分股不可跳个股 |
| `debug_stocks_group` | `debug_tenant` | `debug_role_stocks_group`：`stocks:view`、`stock-group:view`、`stock-group:member-update` | 个股页分组链路调试 | 个股 + 分组查看/成员维护 |
| `debug_backtest_view` | `debug_tenant` | `debug_role_backtest_view`：`backtest:view` | 回测历史只读调试 | 可看历史，不能运行/删除 |
| `debug_trade_discipline_view` | `debug_tenant` | `debug_role_trade_discipline_view`：`trade-discipline:view`、`trade-discipline:checkin-view` | 交易纪律只读边界 | 可看规则与履约历史，不能维护规则或提交打卡 |
| `debug_trade_discipline_submit` | `debug_tenant` | `debug_role_trade_discipline_submit`：`trade-discipline:view`、`trade-discipline:checkin-view`、`trade-discipline:checkin-submit` | R31 独立提交边界 | 可提交打卡和搜索候选股票；不能维护规则，且无 `stocks:view` |

## 维护规则

- 账号和自定义角色均为固定 ID，脚本幂等校准；手工改乱后重新执行命令即可恢复。
- 调试账号缺角色或权限漂移时，由 `dev-users` 显式校准后用 `--list` 复查；不能依赖重启补角色。既有 RBAC 库中的无角色用户保持失败关闭，初始化与旧关系迁移规则见 [数据库专题](../platform/database-lifecycle.md#机制初始化数据范围与覆盖策略)。
- 自定义角色同时维护 `sys_role_menu` 和 `sys_role_resource`，保证菜单可进入、接口有权限。
- `layout:view`、`trade-calendar:view`、`indicator:registry` 不写入角色授权表，由 `perm_resolver` 对有角色的非 system 用户运行时注入。
- pytest 仍使用临时用户，不依赖这批固定调试账号。
