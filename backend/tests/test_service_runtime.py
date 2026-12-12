"""服务生命周期：跨平台验证交接/清理；macOS 归属另通过真实 launchd 探针核验。"""

from __future__ import annotations

import json
import os
import signal
import stat
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest

from scripts import service_runtime as runtime


@pytest.fixture
def worker_context(tmp_path, monkeypatch):
    """直接运行轻量 worker，隔离环境、信号、日志及唯一启动域，不连接应用数据库。"""
    previous_env = dict(os.environ)
    previous_cwd = Path.cwd()
    previous_signal = signal.getsignal(signal.SIGTERM)
    config = tmp_path / "settings.yaml"
    config.write_text("logging:\n  cleanup_interval_sec: 1\n")
    envelope, state = tmp_path / "environment.json", tmp_path / "started.json"
    log = tmp_path / "frontend.log"
    removals = []

    def launchctl(args, **kwargs):
        assert args[:2] == ["/bin/launchctl", "remove"]
        removals.append(args[-1])
        return subprocess.CompletedProcess(args, 0)

    monkeypatch.setattr(runtime.subprocess, "run", launchctl)

    def prepare(code):
        environment = {"PATH": previous_env.get("PATH", ""), "AI_STOCKS_CONFIG": str(config),
                       "SERVICE_TEST_VALUE": "private-test-value"}
        runtime._write_state(envelope, {
            "cwd": str(tmp_path), "env": environment,
            "command": [sys.executable, "-c", code], "path": str(log), "service": "frontend",
        })
        return envelope, state

    try:
        yield SimpleNamespace(prepare=prepare, envelope=envelope, state=state, log=log,
                              config=config, removals=removals)
    finally:
        os.environ.clear()
        os.environ.update(previous_env)
        os.chdir(previous_cwd)
        signal.signal(signal.SIGTERM, previous_signal)


def _events(log):
    lifecycle = log.with_name("frontend.lifecycle.log")
    return [json.loads(line) for line in lifecycle.read_text().splitlines()]


def test_worker_preserves_environment_cwd_and_records_real_exit(worker_context):
    ctx = worker_context
    envelope, state = ctx.prepare(
        "import os,pathlib; "
        "assert os.environ['SERVICE_TEST_VALUE']=='private-test-value'; "
        "assert pathlib.Path('settings.yaml').exists(); raise SystemExit(7)"
    )
    runtime._run_service(envelope, state, "test-own-job")
    assert not envelope.exists()
    events = _events(ctx.log)
    assert [row["event"] for row in events] == ["started", "exited"]
    assert events[-1]["returncode"] == 7 and events[-1]["signal"] is None
    assert events[0]["pid"] == json.loads(state.read_text())["pid"]
    assert "private-test-value" not in ctx.log.with_name("frontend.lifecycle.log").read_text()
    assert ctx.removals == ["test-own-job"]


def test_worker_records_actual_signal_exit(worker_context):
    ctx = worker_context
    envelope, state = ctx.prepare("import os,signal; os.kill(os.getpid(), signal.SIGTERM)")
    runtime._run_service(envelope, state, "test-signal-job")
    assert _events(ctx.log)[-1]["signal"] == signal.SIGTERM
    assert _events(ctx.log)[-1]["returncode"] == -signal.SIGTERM


def test_worker_start_failure_is_reported_without_launching_business(worker_context):
    ctx = worker_context
    envelope, state = ctx.prepare("raise RuntimeError('must not run')")
    ctx.config.write_text("logging:\n  frontend:\n    max_file_mb: 0\n")
    with pytest.raises(ValueError):
        runtime._run_service(envelope, state, "test-failed-job")
    assert json.loads(state.read_text()) == {"error": "ValueError"}
    assert not ctx.log.exists()
    assert ctx.removals == ["test-failed-job"]


def test_failed_handoff_reaps_only_owned_business_group(worker_context, monkeypatch):
    ctx = worker_context
    envelope, state = ctx.prepare("import time; time.sleep(30)")

    def fail_state(*args):
        raise OSError("controlled handoff failure")

    monkeypatch.setattr(runtime, "_publish_state", fail_state)
    with pytest.raises(OSError):
        runtime._run_service(envelope, state, "test-handoff-job")
    pid = _events(ctx.log)[0]["pid"]
    with pytest.raises(ProcessLookupError):
        os.kill(pid, 0)
    assert ctx.removals == ["test-handoff-job"]


def test_launchd_handoff_keeps_secrets_out_of_arguments_and_cleans_files(tmp_path, monkeypatch):
    monkeypatch.setattr(runtime.sys, "platform", "darwin")
    monkeypatch.setattr(runtime.tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(runtime.os, "environ", {"SERVICE_TEST_VALUE": "private-test-value"})
    submitted = []

    def launchctl(args, **kwargs):
        assert args[:2] == ["/bin/launchctl", "submit"]
        envelope, state = map(Path, args[-3:-1])
        assert stat.S_IMODE(envelope.stat().st_mode) == 0o600
        assert stat.S_IMODE(envelope.parent.stat().st_mode) == 0o700
        assert json.loads(envelope.read_text())["env"]["SERVICE_TEST_VALUE"] == "private-test-value"
        assert "private-test-value" not in " ".join(args)
        submitted.append(args)
        runtime._publish_state(state, {"pid": 12345})
        return subprocess.CompletedProcess(args, 0)

    monkeypatch.setattr(runtime.subprocess, "run", launchctl)
    assert runtime.launch_service(["controlled-program"], path="unused.log", service="frontend") == 12345
    assert len(submitted) == 1
    assert not list(tmp_path.glob("ai-stocks-service-*"))


def test_launchd_failure_never_falls_back_to_app_owned_process(tmp_path, monkeypatch):
    monkeypatch.setattr(runtime.sys, "platform", "darwin")
    monkeypatch.setattr(runtime.tempfile, "tempdir", str(tmp_path))
    calls = []

    def launchctl(args, **kwargs):
        calls.append(args[:2])
        return subprocess.CompletedProcess(args, 1)

    monkeypatch.setattr(runtime.subprocess, "run", launchctl)
    monkeypatch.setattr(runtime, "launch_logged_process", lambda *a, **k: pytest.fail("unsafe fallback"))
    with pytest.raises(RuntimeError, match="launchd 启动失败"):
        runtime.launch_service(["controlled-program"], path="unused.log", service="frontend")
    assert calls == [["/bin/launchctl", "submit"], ["/bin/launchctl", "remove"]]
    assert not list(tmp_path.glob("ai-stocks-service-*"))


def test_non_macos_uses_existing_session_launcher(monkeypatch):
    monkeypatch.setattr(runtime.sys, "platform", "linux")
    monkeypatch.setattr(runtime, "launch_logged_process", lambda *a, **k: SimpleNamespace(pid=34567))
    assert runtime.launch_service(["controlled-program"], path="unused.log", service="frontend") == 34567


def test_handoff_timeout_removes_only_the_submitted_job(tmp_path, monkeypatch):
    monkeypatch.setattr(runtime.sys, "platform", "darwin")
    monkeypatch.setattr(runtime.tempfile, "tempdir", str(tmp_path))
    monkeypatch.setattr(runtime.os, "environ", {})
    moments = iter([0, 21])
    monkeypatch.setattr(runtime.time, "monotonic", lambda: next(moments))
    calls = []

    def launchctl(args, **kwargs):
        calls.append(args)
        return subprocess.CompletedProcess(args, 0)

    monkeypatch.setattr(runtime.subprocess, "run", launchctl)
    with pytest.raises(RuntimeError, match="握手超时"):
        runtime.launch_service(["controlled-program"], path="unused.log", service="frontend")
    label = calls[0][3]
    assert calls[1] == ["/bin/launchctl", "remove", label]
    assert not list(tmp_path.glob("ai-stocks-service-*"))
