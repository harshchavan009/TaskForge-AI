from collections.abc import Callable
from typing import Any

from redis import Redis
from rq import Queue

from app.core.config import get_settings


def get_task_queue() -> Queue | None:
    """Return an RQ queue backed by Redis, or None when inline execution is configured."""
    settings = get_settings()
    if settings.use_inline_queue:
        return None
    connection = Redis.from_url(settings.redis_url)
    return Queue("taskforge", connection=connection)


def enqueue_job(func: Callable[..., Any], *args: Any, **kwargs: Any) -> str | None:
    """Enqueue a background job in RQ or execute inline in test/inline mode."""
    queue = get_task_queue()
    if queue is None:
        func(*args, **kwargs)
        return None
    job = queue.enqueue(func, *args, **kwargs)
    return job.id
