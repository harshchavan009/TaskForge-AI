from pathlib import Path
import uuid

from git import Repo

from app.db.models.task import ReferenceImplementation
from app.db.models.user import User
from app.schemas.repository import RepositoryIngestRequest
from app.services.analysis.analyzer import RepoAnalysisService
from app.services.repo_service import RepoIngestionService
from app.services.tasks.task_service import generate_task
from app.schemas.task import TaskGenerateRequest


def _bootstrap_repo_and_auth(client, db_session, tmp_path: Path):
    res = client.post(
        "/api/v1/auth/register",
        json={
            "email": f"api_{uuid.uuid4().hex[:6]}@example.com",
            "full_name": "Track1 API Tester",
            "password": "StrongApiPassword123!",
        },
    )
    assert res.status_code == 201
    token = res.json()["access_token"]
    user_id = uuid.UUID(res.json()["user"]["id"])
    headers = {"Authorization": f"Bearer {token}"}

    upstream = tmp_path / "zod_upstream"
    upstream.mkdir()
    git_repo = Repo.init(upstream)
    with git_repo.config_writer() as cw:
        cw.set_value("user", "name", "Test")
        cw.set_value("user", "email", "t@t.local")
    (upstream / "src").mkdir()
    (upstream / "package.json").write_text('{"name":"zod"}', encoding="utf-8")
    for fname in ("types.ts", "errors.ts", "helpers.ts", "locales.ts", "parse.ts"):
        (upstream / "src" / fname).write_text(f"export const {fname[:-3]}Flag = true;\n", encoding="utf-8")
    git_repo.index.add(
        ["package.json", "src/types.ts", "src/errors.ts", "src/helpers.ts", "src/locales.ts", "src/parse.ts"]
    )
    c1 = git_repo.index.commit("Zod baseline")

    repo_record = RepoIngestionService().ingest_repository(
        db_session,
        owner_id=user_id,
        payload=RepositoryIngestRequest(github_url="https://github.com/colinhacks/zod", requested_ref=c1.hexsha),
        clone_source_override=str(upstream),
    )
    RepoAnalysisService().analyze_repository(db_session, repo_record)
    return headers, user_id, repo_record


def test_openapi_documents_all_track1_endpoints(client) -> None:
    schema = client.get("/openapi.json").json()
    paths = set(schema["paths"].keys())
    expected = {
        "/api/v1/health",
        "/api/v1/repositories/starter-repos",
        "/api/v1/repositories/{repository_id}/refs",
        "/api/v1/repositories/{repository_id}/baseline-verify",
        "/api/v1/repositories/{repository_id}/baseline-runs",
        "/api/v1/tasks/{task_id}/validate-harbor",
        "/api/v1/tasks/{task_id}/quality-gates",
        "/api/v1/tasks/{task_id}/upstream-check",
        "/api/v1/task-sets",
        "/api/v1/task-sets/{task_set_id}",
        "/api/v1/task-sets/{task_set_id}/manual-fixes",
        "/api/v1/task-sets/{task_set_id}/declarations",
        "/api/v1/task-sets/{task_set_id}/export-evidence",
    }
    assert expected.issubset(paths)


def test_end_to_end_task_set_api_and_quality_negative_cases(client, db_session, tmp_path: Path) -> None:
    headers, user_id, repo = _bootstrap_repo_and_auth(client, db_session, tmp_path)

    # Create 5-task variation matrix set via API
    ts_res = client.post(
        "/api/v1/task-sets",
        headers=headers,
        json={"repository_id": str(repo.id), "count": 5, "require_baseline_verified": False},
    )
    assert ts_res.status_code == 201
    ts_body = ts_res.json()
    task_set_id = ts_body["task_set"]["id"]
    tasks = ts_body["tasks"]
    assert len(tasks) == 5
    assert len(ts_body["task_set"]["run_config_hash"]) == 64

    # Evaluate quality gates on task 0 -> passed
    qg_ok = client.post(f"/api/v1/tasks/{tasks[0]['id']}/quality-gates", headers=headers)
    assert qg_ok.status_code == 200
    assert qg_ok.json()["passed"] is True

    # Negative Case 4: Bug-fix framing rejected by quality gates
    bug_task = generate_task(
        db_session,
        repository=repo,
        created_by_id=user_id,
        payload=TaskGenerateRequest(
            repository_id=repo.id,
            custom_title="Fix crash bug in schema parser",
            mode="static",
        ),
    )
    qg_bug = client.post(f"/api/v1/tasks/{bug_task.id}/quality-gates", headers=headers)
    assert qg_bug.status_code == 200
    assert qg_bug.json()["passed"] is False
    assert qg_bug.json()["scope_ok"] is False

    # Negative Case 5: Network test rejected by hermetic gate
    net_impl = ReferenceImplementation(
        id=uuid.uuid4(),
        task_id=uuid.UUID(tasks[1]["id"]),
        patch_diff="--- a/src/types.ts\n+++ b/src/types.ts\n@@ -1 +1,2 @@\n export const a = 1;\n+export function newRule() { return 1; }\n",
        changed_files=["src/types.ts"],
        test_patch_diff="--- /dev/null\n+++ b/src/net.test.ts\n@@ -0,0 +1,2 @@\n+await fetch('https://example.com/api');\n",
        test_files=["src/net.test.ts"],
    )
    db_session.add(net_impl)
    db_session.commit()
    qg_net = client.post(f"/api/v1/tasks/{tasks[1]['id']}/quality-gates", headers=headers)
    assert qg_net.status_code == 200
    assert qg_net.json()["passed"] is False
    assert qg_net.json()["hermetic_ok"] is False

    # Manual fix + declarations + evidence export bundle
    fix_res = client.post(
        f"/api/v1/task-sets/{task_set_id}/manual-fixes",
        headers=headers,
        json={
            "task_id": tasks[0]["id"],
            "stage": "tests",
            "fix_type": "manual_patch",
            "description": "Tightened vitest strict error assertion.",
        },
    )
    assert fix_res.status_code == 201

    decl = client.get(f"/api/v1/task-sets/{task_set_id}/declarations", headers=headers)
    assert decl.status_code == 200
    assert decl.json()["automation_rate"] == 0.8
    assert decl.json()["manual_fix_count"] == 1

    ev_res = client.post(f"/api/v1/task-sets/{task_set_id}/export-evidence", headers=headers)
    assert ev_res.status_code == 200
    assert len(ev_res.json()["tasks"]) == 5
