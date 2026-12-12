"""macOS 服务由临时 launchd 作业启动，脱离调用应用的 resource/jetsam coalition。

setsid 仅隔离终端与进程组，不能解除 Codex 等桌面应用的生命周期归属。
不安装登录项、不自动重启；业务进程仍由 start.sh/start-web.sh 识别与停止。
"""

from __future__ import annotations

import json
import os
import signal
import subprocess
import sys
import tempfile
import time
import uuid
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
if str(ROOT) not in sys.path:
    sys.path.insert(0, str(ROOT))

from scripts.service_logs import RollingLog, launch_logged_process, load_policy, now_local


def _write_state(path: Path, state: dict) -> None:
    """使用仅属主读写的独占创建文件写入交接材料。"""
    with open(path, "x", opener=lambda p, flags: os.open(p, flags, 0o600)) as stream:
        json.dump(state, stream)


def launch_service(command: list[str], *, path: str, service: str) -> int:
    """启动服务并返回真实业务 PID；launchd 失败时拒绝退回桌面应用归属。"""
    if sys.platform != "darwin":
        return launch_logged_process(command, path=path, service=service).pid

    label = f"local.ai-stocks.{service}.{uuid.uuid4().hex}"
    # 环境快照可能含密钥：不放入 argv/plist，0600 交接后立即删除，退出时清理目录。
    with tempfile.TemporaryDirectory(prefix="ai-stocks-service-") as directory:
        envelope = Path(directory) / "environment.json"
        state = Path(directory) / "started.json"
        _write_state(envelope, {
            "command": command, "cwd": os.getcwd(), "env": dict(os.environ),
            "path": str(Path(path).resolve()), "service": service,
        })
        try:
            submitted = subprocess.run(
                ["/bin/launchctl", "submit", "-l", label, "--", sys.executable,
                 str(Path(__file__).resolve()), str(envelope), str(state), label],
                capture_output=True, text=True, timeout=10, check=False,
            )
            if submitted.returncode:
                raise RuntimeError(f"launchd 启动失败（退出码 {submitted.returncode}）")
            deadline = time.monotonic() + 20
            while not state.exists():
                if time.monotonic() >= deadline:
                    raise RuntimeError("launchd 服务启动握手超时，请检查 lifecycle 日志")
                time.sleep(0.02)
            # 写入与读取用同目录原子替换，不能把半份 JSON 视为启动失败。
            result = json.loads(state.read_text())
            if "pid" not in result:
                raise RuntimeError(f"服务启动失败：{result['error']}，请检查 lifecycle 日志")
            return int(result["pid"])
        except BaseException as error:
            # 只撤销本次唯一作业；worker 的 TERM 处理会回收它自己启动的业务组。
            try:
                subprocess.run(
                    ["/bin/launchctl", "remove", label], capture_output=True, timeout=10,
                    check=False,
                )
            except (OSError, subprocess.TimeoutExpired) as cleanup_error:
                error.add_note(f"撤销本次 launchd 作业失败：{type(cleanup_error).__name__}")
            raise


def _publish_state(path: Path, state: dict) -> None:
    temporary = path.with_suffix(".tmp")
    _write_state(temporary, state)
    os.replace(temporary, path)


def _stop_owned_process(process: subprocess.Popen) -> None:
    """仅处理本次 launch_logged_process 创建的独立业务组。"""
    if process.poll() is not None:
        return
    try:
        os.killpg(process.pid, signal.SIGTERM)
    except ProcessLookupError:
        return
    try:
        process.wait(timeout=5)
    except subprocess.TimeoutExpired:
        try:
            os.killpg(process.pid, signal.SIGKILL)
        except ProcessLookupError:
            pass
        process.wait(timeout=5)


def _run_service(envelope: Path, state: Path, label: str) -> None:
    """launchd 中的轻量父进程，保存脱敏生命周期并随业务结束卸载临时作业。"""
    process = None
    writer = None

    def terminate(signum, frame):
        raise SystemExit(128 + signum)

    signal.signal(signal.SIGTERM, terminate)
    try:
        context = json.loads(envelope.read_text())
        envelope.unlink()
        os.chdir(context["cwd"])
        os.environ.clear()
        os.environ.update(context["env"])
        path = Path(context["path"])
        writer = RollingLog(
            path.with_name(f"{path.stem}.lifecycle{path.suffix}"),
            load_policy(context["service"]),
        )

        def record(event, **fields):
            writer.write((json.dumps({
                "time": now_local().isoformat(), "event": event, "label": label, **fields,
            }, ensure_ascii=False) + "\n").encode())

        process = launch_logged_process(
            context["command"], path=context["path"], service=context["service"],
        )
        record("started", pid=process.pid)
        _publish_state(state, {"pid": process.pid})
        while True:
            try:
                returncode = process.wait(timeout=writer.policy.cleanup_interval_sec)
                break
            except subprocess.TimeoutExpired:
                writer.tick()
        record("exited", pid=process.pid, returncode=returncode,
               signal=-returncode if returncode < 0 else None)
    except Exception as error:
        if writer is not None:
            writer.write((json.dumps({
                "time": now_local().isoformat(), "event": "startup-failed",
                "error": type(error).__name__, "label": label,
            }) + "\n").encode())
        if not state.exists() and state.parent.exists():
            _publish_state(state, {"error": type(error).__name__})
        raise
    finally:
        # remove 会向本作业发 TERM；收尾阶段不能被自己的卸载再次打断。
        signal.signal(signal.SIGTERM, signal.SIG_IGN)
        try:
            if process is not None:
                _stop_owned_process(process)
        finally:
            if writer is not None:
                writer.close()
            subprocess.run(
                ["/bin/launchctl", "remove", label], capture_output=True, timeout=10,
                check=False,
            )


if __name__ == "__main__":
    _run_service(Path(sys.argv[1]), Path(sys.argv[2]), sys.argv[3])
