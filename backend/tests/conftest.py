from collections.abc import Generator
from pathlib import Path
import tempfile

from fastapi.testclient import TestClient
import pytest
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.core.middleware import RateLimitMiddleware
from app.core.security import reset_revoked_tokens
from app.db.base import Base
import app.db.models  # noqa: F401
from app.db.session import get_db
from app.main import create_app


@pytest.fixture()
def temp_env(monkeypatch: pytest.MonkeyPatch) -> Generator[Path, None, None]:
    with tempfile.TemporaryDirectory() as tmpdir:
        tmp_path = Path(tmpdir)
        db_path = tmp_path / "test.db"
        storage_path = tmp_path / "storage"
        monkeypatch.setenv("APP_ENV", "test")
        monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_path}")
        monkeypatch.setenv("STORAGE_ROOT", str(storage_path))
        monkeypatch.setenv("USE_INLINE_QUEUE", "true")
        monkeypatch.setenv("ALLOW_PUBLIC_SIGNUP", "true")
        monkeypatch.setenv("SECRET_KEY", "test-secret-key-at-least-32-characters-long-1234")
        monkeypatch.setenv("OPENAI_API_KEY", "")
        monkeypatch.setenv("ANTHROPIC_API_KEY", "")
        monkeypatch.setenv("GEMINI_API_KEY", "")
        get_settings.cache_clear()
        reset_revoked_tokens()
        yield tmp_path
        reset_revoked_tokens()
        get_settings.cache_clear()


@pytest.fixture()
def db_session(temp_env: Path) -> Generator[Session, None, None]:
    db_url = get_settings().database_url
    engine = create_engine(db_url, connect_args={"check_same_thread": False})
    Base.metadata.create_all(bind=engine)
    TestingSessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False, expire_on_commit=False)
    session = TestingSessionLocal()
    try:
        yield session
    finally:
        session.close()
        Base.metadata.drop_all(bind=engine)
        engine.dispose()


@pytest.fixture()
def client(db_session: Session) -> Generator[TestClient, None, None]:
    app = create_app()

    def override_get_db() -> Generator[Session, None, None]:
        yield db_session

    app.dependency_overrides[get_db] = override_get_db

    # Reset in-memory rate limiters between tests
    middleware_ptr = app.middleware_stack
    while middleware_ptr is not None:
        if isinstance(middleware_ptr, RateLimitMiddleware):
            middleware_ptr.reset()
        middleware_ptr = getattr(middleware_ptr, "app", None)

    with TestClient(app) as test_client:
        yield test_client
