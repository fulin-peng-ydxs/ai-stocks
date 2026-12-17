#!/usr/bin/env bash

# 调用方先设置 PROJECT_ROOT。返回 0 表示在线，1 表示已停，2 表示无法安全判定。
backend_is_running() {
  local status_text
  if status_text="$("$PROJECT_ROOT/start.sh" status 2>&1)"; then
    case "$status_text" in
      *运行中*) return 0 ;;
      *未运行*) return 1 ;;
    esac
  fi
  echo "无法确认后端状态，停止 E2E：$status_text" >&2
  return 2
}

stop_backend_if_running() {
  if backend_is_running; then
    "$PROJECT_ROOT/start.sh" stop-if-idle
  else
    [[ $? == 1 ]]
  fi
}

# 仅在完成受控停服后由调用方设置 owns_backend，避免误停未接管的服务。
capture_e2e_backend() {
  owns_backend=0
  runtime_snapshot=""
  if backend_is_running; then
    "$PROJECT_ROOT/start.sh" assert-idle || return 1
    runtime_snapshot="$(mktemp "${TMPDIR:-/tmp}/ai-stocks-$1-runtime.XXXXXX")" || return 1
    rm -f "$runtime_snapshot" || return 1
    if ! "$PROJECT_ROOT/start.sh" snapshot-runtime "$runtime_snapshot"; then
      rm -f "$runtime_snapshot"
      echo "无法保存可信运行档案，拒绝停服。请核对原进程、启动模式和环境后再执行 E2E。" >&2
      return 1
    fi
  else
    [[ $? == 1 ]]
  fi
}

finish_e2e_backend() {
  local original_exit="$?"
  local cleanup_exit=0
  local restore_exit=0
  trap - EXIT
  set +e
  if [[ "$owns_backend" == "1" ]]; then
    if "$PROJECT_ROOT/start.sh" stop --force; then
      "$@" || cleanup_exit=$?
      if [[ -n "$runtime_snapshot" ]]; then
        "$PROJECT_ROOT/start.sh" restore-runtime "$runtime_snapshot" || restore_exit=$?
      fi
    else
      cleanup_exit=$?
      restore_exit=1
      echo "测试后端停服失败，跳过夹具清理和原后端恢复" >&2
    fi
  fi
  if [[ -n "$runtime_snapshot" ]]; then
    if [[ "$restore_exit" == "0" ]]; then
      rm -f "$runtime_snapshot" || cleanup_exit=$?
    else
      echo "后端恢复未完成，原运行档案保留于 $runtime_snapshot" >&2
    fi
  fi
  if [[ "$original_exit" != "0" ]]; then
    exit "$original_exit"
  fi
  if [[ "$cleanup_exit" != "0" || "$restore_exit" != "0" ]]; then
    exit 1
  fi
  exit 0
}

run_e2e_playwright() {
  # 本地入口保留默认 spec；CI 的文件/项目只由唯一登记生成的 config 选择。
  local count="$1"
  shift
  local files=()
  while [[ "$count" -gt 0 ]]; do
    files+=("$1")
    shift
    count=$((count - 1))
  done
  if [[ -n "${AI_STOCKS_CI_SUITE:-}" ]]; then
    "$PROJECT_ROOT/scripts/run-playwright.sh" --workers=1 "$@"
  else
    "$PROJECT_ROOT/scripts/run-playwright.sh" "${files[@]}" --workers=1 "$@"
  fi
}
