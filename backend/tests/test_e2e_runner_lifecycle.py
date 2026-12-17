"""E2E runner 后端生命周期：初始运行/停止、失败与中断契约。"""

from __future__ import annotations

import os
import shutil
import subprocess
import sys
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[2]
LIFECYCLE = ROOT / "scripts" / "e2e-backend-lifecycle.sh"
CORRELATION_RUNNER = ROOT / "scripts" / "run-stock-board-correlation-e2e.sh"
SECTOR_RUNNER = ROOT / "scripts" / "run-sector-e2e.sh"
TRADE_RUNNER = ROOT / "scripts" / "run-trade-discipline-e2e.sh"
DESIGN_RUNNER = ROOT / "scripts" / "run-design-e2e.sh"


def _run_helper(tmp_path: Path, *, running: bool, stop_exit: int = 0) -> subprocess.CompletedProcess[str]:
    state = tmp_path / "state"
    calls = tmp_path / "calls"
    state.write_text("running" if running else "stopped", encoding="utf-8")
    start = tmp_path / "start.sh"
    start.write_text(
        "#!/usr/bin/env bash\n"
        "set -u\n"
        "case \"$1\" in\n"
        f"  status) [[ \"$(cat '{state}')\" == running ]] && echo '后端运行中' || echo '后端未运行' ;;\n"
        f"  stop-if-idle) echo stop-if-idle >> '{calls}'; exit {stop_exit} ;;\n"
        "esac\n",
        encoding="utf-8",
    )
    start.chmod(0o755)
    env = {**os.environ, "PROJECT_ROOT": str(tmp_path)}
    return subprocess.run(
        ["bash", "-c", f"source '{LIFECYCLE}'; stop_backend_if_running"],
        env=env,
        text=True,
        capture_output=True,
        check=False,
    )


def test_initially_stopped_backend_is_not_asked_for_idle_state(tmp_path: Path) -> None:
    result = _run_helper(tmp_path, running=False)
    assert result.returncode == 0
    assert not (tmp_path / "calls").exists()


def test_initially_running_backend_is_stopped_through_idle_guard(tmp_path: Path) -> None:
    result = _run_helper(tmp_path, running=True)
    assert result.returncode == 0
    assert (tmp_path / "calls").read_text(encoding="utf-8").splitlines() == ["stop-if-idle"]


def test_idle_guard_failure_is_not_swallowed(tmp_path: Path) -> None:
    result = _run_helper(tmp_path, running=True, stop_exit=23)
    assert result.returncode == 23


@pytest.mark.parametrize("runner", [SECTOR_RUNNER, CORRELATION_RUNNER, TRADE_RUNNER, DESIGN_RUNNER])
def test_runner_refuses_uncertain_backend_before_takeover(tmp_path, runner):
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    for source in (runner, LIFECYCLE):
        shutil.copyfile(source, scripts / source.name)
    (scripts / "load-local-env.sh").write_text("load_project_local_env() { :; }\n")
    start = tmp_path / "start.sh"
    start.write_text('#!/bin/bash\necho "$1" >> calls\necho 后端异常\nexit 1\n')
    start.chmod(0o755)
    env = {**os.environ, "AI_STOCKS_ENV": "test", "AI_STOCKS_E2E_WRITE": "1", "E2E_API_URL": ""}
    result = subprocess.run(["bash", str(scripts / runner.name)], env=env, cwd=tmp_path,
                            capture_output=True, text=True, check=False, timeout=10)
    assert result.returncode != 0
    assert "无法确认后端状态" in result.stderr
    assert (tmp_path / "calls").read_text().splitlines() == ["status"]


def test_correlation_runner_preserves_test_failure_and_signal_cleanup_contract() -> None:
    script = CORRELATION_RUNNER.read_text(encoding="utf-8")
    assert "trap 'finish_e2e_backend cleanup_correlation_fixture' EXIT" in script
    lifecycle = LIFECYCLE.read_text(encoding="utf-8")
    assert 'local original_exit="$?"' in lifecycle
    assert 'if [[ "$original_exit" != "0" ]]; then' in lifecycle
    assert 'if [[ "$cleanup_exit" != "0" || "$restore_exit" != "0" ]]; then' in lifecycle
    assert "trap 'exit 130' INT" in script
    assert "trap 'exit 143' TERM" in script
    assert '--expected-pg-fingerprint "$pg_fingerprint"' in script


@pytest.mark.parametrize(
    ("running", "playwright_exit", "cleanup_exit", "restore_exit", "stop_exit", "snapshot_exit", "expected"),
    [
        (True, 0, 0, 0, 0, 0, 0),
        (False, 0, 0, 0, 0, 0, 0),
        (True, 17, 0, 0, 0, 0, 17),
        (True, 0, 19, 0, 0, 0, 1),
        (True, 0, 0, 23, 0, 0, 1),
        (True, 17, 19, 23, 0, 0, 17),
        (True, 143, 0, 0, 0, 0, 143),
        (True, 0, 0, 0, 41, 0, 1),
        (True, 0, 0, 0, 0, 29, 1),
    ],
)
@pytest.mark.parametrize(("runner", "fixture"), [
    (SECTOR_RUNNER, "e2e-board-data"),
    (CORRELATION_RUNNER, "e2e-stock-board-correlation"),
    (TRADE_RUNNER, "e2e-trade-discipline"),
    (DESIGN_RUNNER, "e2e-backtest-run"),
])
def test_runner_restores_runtime_and_preserves_failures(
    tmp_path: Path,
    runner: Path,
    fixture: str,
    running: bool,
    playwright_exit: int,
    cleanup_exit: int,
    restore_exit: int,
    stop_exit: int,
    snapshot_exit: int,
    expected: int,
) -> None:
    """在独立脚本仓库执行真实 runner；不连接项目服务或数据库。"""
    scripts = tmp_path / "scripts"
    scripts.mkdir()
    frontend = tmp_path / "frontend" / "e2e"
    frontend.mkdir(parents=True)
    (frontend / "smoke.spec.ts").touch()
    if runner == DESIGN_RUNNER:
        for nested in (SECTOR_RUNNER, CORRELATION_RUNNER, TRADE_RUNNER):
            stub = scripts / nested.name
            stub.write_text("#!/bin/bash\nexit 0\n")
            stub.chmod(0o755)
    for source in [runner, LIFECYCLE]:
        shutil.copyfile(source, scripts / source.name)
    (scripts / "load-local-env.sh").write_text(
        "load_project_local_env() { :; }\n", encoding="utf-8"
    )
    (tmp_path / "state").write_text("running" if running else "stopped", encoding="utf-8")
    start = tmp_path / "start.sh"
    start.write_text(
        '''#!/usr/bin/env bash
set -euo pipefail
cd "$(dirname "$0")"
echo "${*:-start}" >> calls
case "${1:-start}" in
  status) [[ "$(cat state)" == running ]] && echo '后端运行中' || echo '后端未运行' ;;
  assert-idle) ;;
  snapshot-runtime)
    [[ "$SNAPSHOT_EXIT" == 0 ]] || exit "$SNAPSHOT_EXIT"
    echo 'prod:original-env:read-only' > "$2" ;;
  stop-if-idle)
    [[ "$(cat state)" == running ]] || exit 31
    echo stopped > state ;;
  stop)
    [[ "$STOP_EXIT" == 0 ]] || exit "$STOP_EXIT"
    echo stopped > state ;;
  dev-users) [[ "$*" == *"--expected-pg-fingerprint $FAKE_PG"* ]] ;;
  e2e-backtest-run)
    [[ "$*" == *"--expected-pg-fingerprint $FAKE_PG"* && "$(cat state)" == stopped ]]
    exit "$CLEANUP_EXIT" ;;
  e2e-board-data|e2e-stock-board-correlation|e2e-trade-discipline)
    if [[ "$1" != e2e-board-data ]]; then
      [[ "$*" == *"--expected-pg-fingerprint $FAKE_PG"* ]]
    fi
    [[ "$AI_STOCKS_ENV_FILE" == /dev/null && "$AI_STOCKS_DUCKDB_READ_ONLY" == 0 ]]
    [[ "$(cat state)" == stopped ]] || exit 32
    if [[ "$2" == seed ]]; then touch seeded; fi
    if [[ "$2" == cleanup && -f seeded ]]; then
      rm seeded
      exit "$CLEANUP_EXIT"
    fi ;;
  restore-runtime)
    [[ "$(cat "$2")" == 'prod:original-env:read-only' ]] || exit 33
    [[ "$RESTORE_EXIT" == 0 ]] || exit "$RESTORE_EXIT"
    echo original-runtime > restored
    echo running > state ;;
  start)
    [[ "$AI_STOCKS_ENV_FILE" == /dev/null ]]
    [[ "$AI_STOCKS_DUCKDB_READ_ONLY" == 0 || "$RUNNER" == run-design-e2e.sh ]]
    echo running > state ;;
  *) exit 34 ;;
esac
''',
        encoding="utf-8",
    )
    start.chmod(0o755)
    curl = scripts / "curl"
    curl.write_text(
        '#!/bin/bash\n[[ "$(cat "$PROJECT_TEST_ROOT/state")" == running ]] || exit 1\n'
        """printf '{"code":0,"data":{"pgFingerprint":"%s"}}' "$FAKE_PG"\n"""
    )
    curl.chmod(0o755)
    (scripts / "python").symlink_to(sys.executable)
    playwright = scripts / "run-playwright.sh"
    playwright.write_text(
        '#!/usr/bin/env bash\necho playwright >> "$PROJECT_TEST_ROOT/calls"\n'
        'if [[ "$PLAYWRIGHT_EXIT" == 143 ]]; then kill -TERM "$PPID"; exit 0; fi\n'
        'exit "$PLAYWRIGHT_EXIT"\n', encoding="utf-8"
    )
    playwright.chmod(0o755)
    env = {
        **os.environ, "AI_STOCKS_ENV": "test", "AI_STOCKS_E2E_WRITE": "1",
        "E2E_API_URL": "", "RUNNER": runner.name,
        "PATH": f"{scripts}:{os.environ['PATH']}", "FAKE_PG": "a" * 64,
        "TMPDIR": str(tmp_path), "PROJECT_TEST_ROOT": str(tmp_path),
        "PLAYWRIGHT_EXIT": str(playwright_exit), "CLEANUP_EXIT": str(cleanup_exit),
        "RESTORE_EXIT": str(restore_exit), "SNAPSHOT_EXIT": str(snapshot_exit),
        "STOP_EXIT": str(stop_exit),
    }
    result = subprocess.run(
        ["bash", str(scripts / runner.name), "--grep", "probe"],
        cwd=tmp_path, env=env, text=True, capture_output=True, check=False, timeout=10,
    )
    # 完整设计入口还会在主流程中清理回测夹具，这一步的失败须原样传出。
    if runner == DESIGN_RUNNER and cleanup_exit and not playwright_exit:
        assert result.returncode == cleanup_exit, result.stderr
    else:
        assert result.returncode == expected, result.stderr
    calls = (tmp_path / "calls").read_text(encoding="utf-8").splitlines()
    snapshots = list(tmp_path.glob("ai-stocks-*-runtime.*"))
    cleanups = [call for call in calls if call.startswith(f"{fixture} cleanup")]
    if running and (restore_exit or stop_exit):
        assert len(snapshots) == 1
        assert snapshots[0].read_text().strip() == "prod:original-env:read-only"
    else:
        assert not snapshots
    if snapshot_exit:
        assert not any(call.startswith(("stop", fixture)) for call in calls)
        assert "restart" not in result.stderr
    elif stop_exit:
        assert "playwright" in calls
        assert len(cleanups) == 1
        assert (tmp_path / "seeded").exists() is (runner != DESIGN_RUNNER)
        assert not any(call.startswith("restore-runtime ") for call in calls)
        assert (tmp_path / "state").read_text().strip() == "running"
    else:
        assert "playwright" in calls
        if runner == DESIGN_RUNNER and playwright_exit:
            assert len(cleanups) == 1
        else:
            assert len(cleanups) == 2
        assert not (tmp_path / "seeded").exists()
        assert (tmp_path / "restored").exists() is (running and not restore_exit)
        assert any(call.startswith("restore-runtime ") for call in calls) is running
        if not running:
            assert "stop-if-idle" not in calls[:calls.index("start")]
            if runner == SECTOR_RUNNER:
                assert "stop-if-idle" not in calls
            assert (tmp_path / "state").read_text().strip() == "stopped"
