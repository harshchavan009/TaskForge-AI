import pytest

from app.core.config import get_settings
from app.core.exceptions import TaskForgeError
from app.services.export.packager import scrub_secrets_from_text, validate_archive_member_path


def test_zip_slip_and_depth_blocked() -> None:
    assert validate_archive_member_path("logs/validation.log", max_depth=4) == "logs/validation.log"

    for bad_member in ("../evil.txt", "/etc/passwd", "a/../../b", "dir\\file.txt"):
        with pytest.raises(TaskForgeError):
            validate_archive_member_path(bad_member, max_depth=4)

    with pytest.raises(TaskForgeError):
        validate_archive_member_path("a/b/c/d/e/file.txt", max_depth=3)


def test_secret_scrubber_redacts_keys(temp_env, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("OPENAI_API_KEY", "sk-proj-supersecretkey1234567890")
    get_settings.cache_clear()
    settings = get_settings()

    raw = "Auth header sk-proj-supersecretkey1234567890 and ghp_1234567890abcdefghij123456"
    scrubbed = scrub_secrets_from_text(raw, settings)
    assert "supersecretkey" not in scrubbed
    assert "ghp_" not in scrubbed
    assert scrubbed.count("[REDACTED]") == 2
