#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$PROJECT_ROOT"

# shellcheck source=scripts/load-local-env.sh
source "$PROJECT_ROOT/scripts/load-local-env.sh"
load_project_local_env
# shellcheck source=scripts/e2e-backend-lifecycle.sh
source "$PROJECT_ROOT/scripts/e2e-backend-lifecycle.sh"

if [[ "${AI_STOCKS_ENV:-}" != "dev" && "${AI_STOCKS_ENV:-}" != "test" && "${AI_STOCKS_ENV:-}" != "local" ]]; then
  echo "请显式设置 AI_STOCKS_ENV=dev|test|local 后再运行板块 E2E"
  exit 1
fi
if [[ "${AI_STOCKS_E2E_WRITE:-}" != "1" ]]; then
  echo "请显式设置 AI_STOCKS_E2E_WRITE=1 后再运行板块 E2E"
  exit 1
fi


fixture() {
  AI_STOCKS_ENV_FILE=/dev/null AI_STOCKS_ENV="$AI_STOCKS_ENV" \
    AI_STOCKS_E2E_WRITE=1 AI_STOCKS_DUCKDB_READ_ONLY=0 \
    "$PROJECT_ROOT/start.sh" e2e-board-data "$@"
}

capture_e2e_backend sector
trap 'finish_e2e_backend fixture cleanup' EXIT
trap 'exit 130' INT
trap 'exit 143' TERM

stop_backend_if_running
owns_backend=1
fixture cleanup
fixture seed
AI_STOCKS_ENV_FILE=/dev/null AI_STOCKS_ENV="$AI_STOCKS_ENV" AI_STOCKS_E2E_WRITE=1 \
  AI_STOCKS_E2E_LOGIN_BYPASS=1 AI_STOCKS_DUCKDB_READ_ONLY=0 ./start.sh

cd "$PROJECT_ROOT/frontend"
# 三视口共享固定调试账号、板块自选和页面偏好，必须串行，避免跨 project 相互改写状态。
# 聚焦入口覆盖板块数据管理、质量恢复和业务工作台三条发布链路。
run_e2e_playwright 3 \
  e2e/board-data-management.spec.ts \
  e2e/sector-quality-recovery.spec.ts \
  e2e/sectors-workbench.spec.ts \
  "$@"
