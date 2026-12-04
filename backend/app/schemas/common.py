from pydantic import BaseModel, Field


class DashboardSummaryResponse(BaseModel):
    connected_repositories: int
    ready_repositories: int
    failed_repositories: int
    generated_tasks: int
    validated_tasks: int
    failed_tasks: int
    running_workflows: int
    recent_repositories: list[dict]
    recent_workflows: list[dict]
    validation_history: list[dict]


class HealthResponse(BaseModel):
    status: str = Field(default="ok")
    app_name: str
    environment: str
    database_ok: bool
    version: str = Field(default="0.1.0")
    sandbox_available: bool = False
    sandbox_isolation: str = Field(default="docker_unavailable")
    snapshot_mode_verified: bool = True
    harbor_version: str | None = None
    harbor_compatible: bool = False
    docker_status: str = Field(default="unavailable")
    docker_reason: str | None = None
    git_status: str = Field(default="unavailable")
    git_version: str | None = None
    system_ready: bool = False
    readiness_issues: list[str] = Field(default_factory=list)
