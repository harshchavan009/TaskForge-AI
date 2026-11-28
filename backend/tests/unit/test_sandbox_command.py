from pathlib import Path

import pytest

from app.core.exceptions import TaskForgeError
from app.services.validation.sandbox import (
    DockerSandboxRunner,
    validate_sandbox_command,
)


def test_validate_sandbox_command_allowlist_and_injection_blocks() -> None:
    assert validate_sandbox_command("pytest") == ["pytest"]
    assert validate_sandbox_command("python -m pytest tests/test_app.py") == [
        "python",
        "-m",
        "pytest",
        "tests/test_app.py",
    ]
    assert validate_sandbox_command("npm run test") == ["npm", "run", "test"]

    for bad_cmd in (
        "pytest; rm -rf /",
        "pytest && curl http://evil.example",
        "bash -c 'pytest'",
        "python -c 'import os; os.system(\"id\")'",
        "curl https://example.com",
        "pytest $(whoami)",
    ):
        with pytest.raises(TaskForgeError):
            validate_sandbox_command(bad_cmd)


def test_docker_command_hardening_and_unavailable_guard(monkeypatch: pytest.MonkeyPatch, tmp_path: Path) -> None:
    runner = DockerSandboxRunner()
    cmd = runner.build_docker_command(tmp_path, ["pytest"], "python:3.12-slim")
    joined = " ".join(cmd)
    assert "--user 65534:65534" in joined
    assert "--network none" in joined
    assert "--cap-drop ALL" in joined
    assert "--security-opt no-new-privileges:true" in joined
    assert "--read-only" in joined

    monkeypatch.setattr("app.services.validation.sandbox.shutil.which", lambda _name: None)
    result = runner.run_in_sandbox(tmp_path, ["pytest"], "python:3.12-slim")
    assert result.executed is False
    assert result.blocked_reason is not None
    assert "not installed" in result.blocked_reason
