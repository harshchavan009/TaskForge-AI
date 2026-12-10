import secrets
from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic import Field, field_validator
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings loaded from environment variables."""

    model_config = SettingsConfigDict(
        env_file=(".env", "../.env"),
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    app_name: str = "TaskForge AI"
    app_env: Literal["development", "test", "production"] = "development"
    debug: bool = False

    secret_key: str = Field(
        default="dev-only-insecure-change-me-at-least-32-bytes-long",
        min_length=32,
    )
    jwt_algorithm: str = "HS256"
    access_token_expire_minutes: int = 60

    cors_origins: str = "http://localhost:5173,http://127.0.0.1:5173,http://localhost:4173,http://127.0.0.1:4173"

    bootstrap_admin_email: str = "admin@taskforge.dev"
    bootstrap_admin_password: str = ""
    allow_public_signup: bool = False
    signup_invite_code: str = ""
    signup_allowlist_emails: str = ""

    database_url: str = "postgresql+psycopg://taskforge:taskforge@localhost:5432/taskforge"
    redis_url: str = "redis://localhost:6379/0"
    use_inline_queue: bool = False

    storage_root: Path = Path("./data")
    artifacts_dir: Path | None = None
    auto_hydrate_verified_evidence: bool = False
    max_clone_size_mb: int = 512
    max_archive_extraction_mb: int = 512
    max_archive_depth: int = 16

    llm_default_provider: Literal["openai", "anthropic", "gemini"] = "openai"
    llm_default_model: str = "gpt-4o-mini"
    llm_timeout_seconds: float = 45.0
    llm_max_retries: int = 2

    openai_api_key: str = ""
    openai_base_url: str = "https://api.openai.com/v1"
    anthropic_api_key: str = ""
    anthropic_base_url: str = "https://api.anthropic.com/v1"
    gemini_api_key: str = ""
    gemini_base_url: str = "https://generativelanguage.googleapis.com/v1beta"

    rate_limit_requests_per_minute: int = 600
    auth_rate_limit_per_minute: int = 60
    expensive_rate_limit_per_minute: int = 20
    daily_pipeline_run_quota: int = 50
    daily_llm_token_quota: int = 500_000
    error_reporting_webhook_url: str = ""

    sandbox_cpu_limit: float = 1.0
    sandbox_memory_limit: str = "1g"
    sandbox_timeout_seconds: int = 120
    sandbox_network_disabled: bool = True

    @field_validator("debug")
    @classmethod
    def disallow_debug_in_production(cls, value: bool, info) -> bool:
        if info.data.get("app_env") == "production" and value:
            raise ValueError("DEBUG must be false in production")
        return value

    @field_validator("secret_key")
    @classmethod
    def validate_secret_key_in_production(cls, value: str, info) -> str:
        if info.data.get("app_env") == "production" and "change-me" in value:
            raise ValueError("SECRET_KEY must be changed in production")
        return value

    @property
    def jwt_signing_key(self) -> str:
        """
        Use explicit SECRET_KEY when configured; in local development without .env,
        persist a stable random key under STORAGE_ROOT so tokens survive reloads.
        """
        default_prefix = "dev-only-insecure-change-me"
        if not self.secret_key.startswith(default_prefix):
            return self.secret_key
        key_file = self.resolved_storage_root / ".dev_jwt_secret"
        try:
            key_file.parent.mkdir(parents=True, exist_ok=True)
            if key_file.exists():
                existing = key_file.read_text(encoding="utf-8").strip()
                if len(existing) >= 32:
                    return existing
            generated = secrets.token_urlsafe(48)
            key_file.write_text(generated, encoding="utf-8")
            key_file.chmod(0o600)
            return generated
        except OSError:
            return self.secret_key

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]

    @property
    def signup_allowlist_set(self) -> set[str]:
        return {e.strip().lower() for e in self.signup_allowlist_emails.split(",") if e.strip()}

    @property
    def effective_openai_base_url(self) -> str:
        url = self.openai_base_url.rstrip("/")
        if Path("/.dockerenv").exists():
            url = url.replace("://127.0.0.1:", "://host.docker.internal:").replace(
                "://localhost:", "://host.docker.internal:"
            )
        return url

    @property
    def resolved_storage_root(self) -> Path:
        return self.storage_root.resolve()

    @property
    def snapshots_dir(self) -> Path:
        return self.resolved_storage_root / "snapshots"

    @property
    def workspaces_dir(self) -> Path:
        return self.resolved_storage_root / "workspaces"

    @property
    def exports_dir(self) -> Path:
        return self.resolved_storage_root / "exports"


@lru_cache
def get_settings() -> Settings:
    return Settings()
