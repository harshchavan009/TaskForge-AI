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
