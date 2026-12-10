from fastapi import APIRouter

from app.api.routes import (
    admin,
    analysis,
    auth,
    benchmarks,
    dashboard,
    exports,
    health,
    implementations,
    repositories,
    tasks,
    track1,
    validations,
    workflows,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(health.router)
api_router.include_router(auth.router)
api_router.include_router(admin.router)
api_router.include_router(repositories.router)
api_router.include_router(analysis.router)
api_router.include_router(tasks.router)
api_router.include_router(implementations.router)
api_router.include_router(validations.router)
api_router.include_router(exports.router)
api_router.include_router(workflows.router)
api_router.include_router(benchmarks.router)
api_router.include_router(dashboard.router)
api_router.include_router(track1.router)
