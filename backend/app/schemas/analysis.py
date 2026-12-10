import uuid
from datetime import datetime

from pydantic import BaseModel, ConfigDict


class RepoAnalysisResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: uuid.UUID
    repository_id: uuid.UUID
    commit_sha: str
    languages: dict[str, int]
    frameworks: list[str]
    dependencies: list[dict]
    test_frameworks: list[str]
    detected_commands: dict[str, str]
    module_graph: dict
    api_endpoints: list[dict]
    test_inventory: list[dict]
    file_tree: list[dict]
    architecture_summary: str
    created_at: datetime


class RepoFileContentResponse(BaseModel):
    path: str
    size_bytes: int
    content: str
