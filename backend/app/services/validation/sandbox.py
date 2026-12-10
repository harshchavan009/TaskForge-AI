import re
import shlex
import shutil
import subprocess
import time
import uuid
from dataclasses import dataclass
from pathlib import Path
from typing import Protocol

from app.core.config import Settings, get_settings
from app.core.exceptions import TaskForgeError

ALLOWED_TEST_BINARIES = {
    "pytest",
    "python",
    "python3",
    "npm",
    "npx",
    "pnpm",
    "vitest",
    "jest",
    "ctest",
    "cmake",
    "go",
    "cargo",
}

FORBIDDEN_SHELL_TOKENS = (";", "&&", "||", "|", "`", "$(", ">", "<", "\n", "\r")


@dataclass
class SandboxExecutionResult:
    executed: bool
    blocked_reason: str | None
    exit_code: int | None
    duration_seconds: float
    stdout: str
    stderr: str
    timed_out: bool = False
    container_args: list[str] | None = None


class SandboxRunnerProtocol(Protocol):
    def run_in_sandbox(
        self,
        workspace_path: Path,
        command: list[str],
        image: str,
        timeout_seconds: int | None = None,
    ) -> SandboxExecutionResult: ...


def validate_sandbox_command(raw_command: str) -> list[str]:
    """Parse and strictly validate a test command before sandbox execution."""
    cleaned = raw_command.strip()
    if not cleaned:
        raise TaskForgeError("Test command cannot be empty", status_code=422, code="invalid_command")
    if any(tok in cleaned for tok in FORBIDDEN_SHELL_TOKENS):
        raise TaskForgeError(
            "Test command contains forbidden shell chaining or redirection operators",
            status_code=422,
            code="unsafe_command",
        )
    try:
        tokens = shlex.split(cleaned)
    except ValueError as exc:
        raise TaskForgeError("Malformed test command quoting", status_code=422, code="invalid_command") from exc

    if not tokens:
        raise TaskForgeError("Test command cannot be empty", status_code=422, code="invalid_command")

    binary = Path(tokens[0]).name
    if binary not in ALLOWED_TEST_BINARIES:
        raise TaskForgeError(
            f"Test runner '{binary}' is not in the sandbox allowlist",
            status_code=422,
            code="disallowed_test_runner",
        )

    if binary in {"python", "python3"} and (
        len(tokens) < 3 or tokens[1] != "-m" or tokens[2] not in {"pytest", "unittest"}
    ):
        raise TaskForgeError(
            "Python invocation in sandbox is restricted to '-m pytest' or '-m unittest'",
            status_code=422,
            code="unsafe_command",
        )
    if binary == "npm" and (len(tokens) < 2 or tokens[1] not in {"test", "run"}):
        raise TaskForgeError(
            "npm invocation in sandbox is restricted to 'npm test' or 'npm run <script>'", status_code=422
        )

    for arg in tokens[1:]:
        if not re.match(r"^[A-Za-z0-9_./:=,+\-]+$", arg):
            raise TaskForgeError(f"Unsafe argument token in command: {arg}", status_code=422, code="unsafe_command")

    return tokens


def select_sandbox_image(command: list[str]) -> str:
    binary = Path(command[0]).name
    if binary in {"npm", "npx", "pnpm", "vitest", "jest"}:
        return "node:20-slim"
    if binary in {"ctest", "cmake"}:
        return "gcc:13-bookworm"
    if binary == "go":
        return "golang:1.23-alpine"
    if binary == "cargo":
        return "rust:1.82-slim"
    return "python:3.12-slim"


class DockerSandboxRunner:
    """Executes repository test commands strictly inside an isolated Docker container."""

    def __init__(self, settings: Settings | None = None) -> None:
        self._settings = settings or get_settings()

    def is_docker_available(self) -> tuple[bool, str | None]:
        docker_bin = shutil.which("docker")
        if not docker_bin:
            return False, "Docker CLI is not installed on this host. Untrusted code execution is blocked."
        try:
            proc = subprocess.run(
                [docker_bin, "info", "--format", "{{.ServerVersion}}"],
                capture_output=True,
                text=True,
                timeout=5,
                check=False,
            )
            if proc.returncode != 0:
                return False, "Docker daemon is not running or unreachable. Untrusted code execution is blocked."
            return True, None
        except (OSError, subprocess.TimeoutExpired):
            return False, "Docker daemon check failed or timed out. Untrusted code execution is blocked."

    def build_docker_command(
        self,
        workspace_path: Path,
        command: list[str],
        image: str,
    ) -> list[str]:
        docker_bin = shutil.which("docker") or "docker"
        args = [
            docker_bin,
            "run",
            "--rm",
            "--user",
            "65534:65534",
            "--cpus",
            str(self._settings.sandbox_cpu_limit),
            "--memory",
            self._settings.sandbox_memory_limit,
            "--pids-limit",
            "128",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges:true",
            "--read-only",
            "--tmpfs",
            "/tmp:rw,noexec,nosuid,size=256m",
            "-e",
            "HOME=/tmp",
            "-e",
            "PYTHONDONTWRITEBYTECODE=1",
            "-e",
            "PYTHONPATH=/workspace/src:/workspace",
            "-v",
            f"{workspace_path.resolve()}:/workspace:rw",
            "-w",
            "/workspace",
        ]
        if self._settings.sandbox_network_disabled:
            args.extend(["--network", "none"])
        args.append(image)
        args.extend(command)
        return args

    def run_in_sandbox(
        self,
        workspace_path: Path,
        command: list[str],
        image: str,
        timeout_seconds: int | None = None,
    ) -> SandboxExecutionResult:
        available, reason = self.is_docker_available()
        if not available:
            return SandboxExecutionResult(
                executed=False,
                blocked_reason=reason,
                exit_code=None,
                duration_seconds=0.0,
                stdout="",
                stderr=reason or "Docker unavailable",
            )

        timeout = timeout_seconds or self._settings.sandbox_timeout_seconds
        docker_cmd = self.build_docker_command(workspace_path, command, image)
        start = time.perf_counter()
        if Path("/.dockerenv").exists():
            return self._run_via_docker_cp(workspace_path, command, image, timeout, docker_cmd, start)
        try:
            proc = subprocess.run(
                docker_cmd,
                capture_output=True,
                text=True,
                timeout=timeout,
                check=False,
            )
            elapsed = round(time.perf_counter() - start, 3)
            return SandboxExecutionResult(
                executed=True,
                blocked_reason=None,
                exit_code=proc.returncode,
                duration_seconds=elapsed,
                stdout=proc.stdout[-20000:],
                stderr=proc.stderr[-20000:],
                timed_out=False,
                container_args=docker_cmd,
            )
        except subprocess.TimeoutExpired as exc:
            elapsed = round(time.perf_counter() - start, 3)
            return SandboxExecutionResult(
                executed=True,
                blocked_reason=None,
                exit_code=124,
                duration_seconds=elapsed,
                stdout=(exc.stdout or "")[-10000:] if isinstance(exc.stdout, str) else "",
                stderr=f"Sandbox execution timed out after {timeout}s",
                timed_out=True,
                container_args=docker_cmd,
            )

    def _run_via_docker_cp(
        self,
        workspace_path: Path,
        command: list[str],
        image: str,
        timeout: int,
        docker_cmd: list[str],
        start: float,
    ) -> SandboxExecutionResult:
        """Execute sandboxed command via `docker create` + `docker cp` when orchestrator runs inside Docker."""
        docker_bin = shutil.which("docker") or "docker"
        cname = f"taskforge-sbx-{uuid.uuid4().hex[:10]}"
        create_cmd = [
            docker_bin,
            "create",
            "--name",
            cname,
            "--cpus",
            str(self._settings.sandbox_cpu_limit),
            "--memory",
            self._settings.sandbox_memory_limit,
            "--pids-limit",
            "128",
            "--cap-drop",
            "ALL",
            "--security-opt",
            "no-new-privileges:true",
            "-e",
            "HOME=/tmp",
            "-e",
            "PYTHONDONTWRITEBYTECODE=1",
            "-e",
            "PYTHONPATH=/workspace/src:/workspace",
            "-w",
            "/workspace",
        ]
        if self._settings.sandbox_network_disabled:
            create_cmd.extend(["--network", "none"])
        create_cmd.append(image)
        create_cmd.extend(["sh", "-lc", 'exec "$@"', "--", *command])

        try:
            cr = subprocess.run(create_cmd, capture_output=True, text=True, timeout=30, check=False)
            if cr.returncode != 0:
                return SandboxExecutionResult(
                    executed=False,
                    blocked_reason=(cr.stderr or cr.stdout or "Failed to create sandbox container").strip(),
                    exit_code=cr.returncode,
                    duration_seconds=round(time.perf_counter() - start, 3),
                    stdout=cr.stdout,
                    stderr=cr.stderr,
                    container_args=docker_cmd,
                )
            subprocess.run(
                [docker_bin, "cp", f"{workspace_path.resolve()}/.", f"{cname}:/workspace"],
                check=True,
                capture_output=True,
                text=True,
                timeout=60,
            )
            proc = subprocess.run(
                [docker_bin, "start", "-a", cname], capture_output=True, text=True, timeout=timeout, check=False
            )
            return SandboxExecutionResult(
                executed=True,
                blocked_reason=None,
                exit_code=proc.returncode,
                duration_seconds=round(time.perf_counter() - start, 3),
                stdout=proc.stdout[-20000:],
                stderr=proc.stderr[-20000:],
                timed_out=False,
                container_args=docker_cmd,
            )
        except subprocess.TimeoutExpired:
            return SandboxExecutionResult(
                executed=True,
                blocked_reason=None,
                exit_code=124,
                duration_seconds=round(time.perf_counter() - start, 3),
                stdout="",
                stderr=f"Sandbox execution timed out after {timeout}s",
                timed_out=True,
                container_args=docker_cmd,
            )
        finally:
            subprocess.run([docker_bin, "rm", "-f", cname], capture_output=True, text=True, check=False)
