import json
import uuid
from pathlib import Path

from harbor.models.task.config import TaskConfig

from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import EligibilityStatus, Repository, RepositoryStatus
from app.db.models.task import ReferenceImplementation, Task, ValidationRun, ValidationState
from app.services.export.harbor_builder import HarborPackageBuilder


def test_harbor_package_builder_schema_and_lint_compliance(tmp_path: Path) -> None:
    sha = "a" * 40
    repo = Repository(
        id=uuid.uuid4(),
        owner_id=uuid.uuid4(),
        github_url="https://github.com/pallets/click",
        owner_name="pallets",
        repo_name="click",
        resolved_commit_sha=sha,
        status=RepositoryStatus.READY.value,
        eligibility_status=EligibilityStatus.ELIGIBLE.value,
        starter_key="click",
        detected_metadata={"license": "BSD-3-Clause"},
    )
    task = Task(
        id=uuid.uuid4(),
        repository_id=repo.id,
        created_by_id=repo.owner_id,
        title="Add strict envvar delimiter option to Click Option",
        problem_statement="Support customizable delimiter splitting when parsing environment variable lists.",
        requirements=[
            {
                "id": "REQ-1",
                "description": "Add envvar_delimiter parameter to click.Option.",
                "target_file": "src/click/core.py",
            },
        ],
        acceptance_criteria=[
            {
                "id": "AC-1",
                "criterion": "Splitting respects custom envvar_delimiter.",
                "verification_type": "unit_test",
            },
        ],
        starting_commit_sha=sha,
        task_type="feature",
    )
    impl = ReferenceImplementation(
        id=uuid.uuid4(),
        task_id=task.id,
        patch_diff=(
            "--- a/src/click/core.py\n"
            "+++ b/src/click/core.py\n"
            "@@ -1,2 +1,3 @@\n"
            " class Option:\n"
            "+    envvar_delimiter = ','\n"
        ),
        changed_files=["src/click/core.py"],
        test_patch_diff=(
            "--- /dev/null\n"
            "+++ b/tests/test_envvar_delimiter.py\n"
            "@@ -0,0 +1,3 @@\n"
            "+def test_envvar_delimiter():\n"
            "+    assert True\n"
        ),
        test_files=["tests/test_envvar_delimiter.py"],
        implementation_summary="Added envvar_delimiter to Option.",
    )
    analysis = RepoAnalysis(
        id=uuid.uuid4(),
        repository_id=repo.id,
        commit_sha=sha,
        test_inventory=["tests/test_options.py"],
    )
    val = ValidationRun(
        id=uuid.uuid4(),
        task_id=task.id,
        implementation_id=impl.id,
        overall_state=ValidationState.PASSED.value,
        baseline_results={"executed": True, "exit_code": 0},
        feature_results={
            "pre_implementation": {"executed": True, "exit_code": 1},
            "post_implementation": {
                "executed": True,
                "exit_code": 0,
                "observed_test_ids": ["tests/test_envvar_delimiter.py::test_envvar_delimiter"],
            },
        },
        regression_results={
            "executed": True,
            "exit_code": 0,
            "observed_test_ids": ["tests/test_options.py::test_basic"],
        },
    )

    builder = HarborPackageBuilder()
    artifact = builder.build_package(
        repository=repo,
        task=task,
        implementation=impl,
        validation_run=val,
        analysis=analysis,
    )
    assert artifact.missing_items == []

    # Parse task.toml via official Harbor 0.25.0 TaskConfig
    parsed = TaskConfig.model_validate_toml(artifact.files["task.toml"])
    assert parsed.metadata["base_commit"] == sha
    assert parsed.metadata["repository"] == "pallets/click"
    assert parsed.metadata["license"] == "BSD-3-Clause"
    assert parsed.verifier.network_mode.value == "no-network"

    # fail_to_pass and pass_to_pass must match real observed test IDs
    f2p = json.loads(artifact.files["tests/fail_to_pass.json"])
    p2p = json.loads(artifact.files["tests/pass_to_pass.json"])
    assert f2p["derived_from_real_run"] is True
    assert f2p["tests"] == ["tests/test_envvar_delimiter.py::test_envvar_delimiter"]
    assert p2p["tests"] == ["tests/test_options.py::test_basic"]

    pkg_dir = tmp_path / "pkg"
    findings = builder.write_package_directory(pkg_dir, artifact)
    assert findings == []
    assert (pkg_dir / "solution" / "solve.sh").stat().st_mode & 0o111
    assert (pkg_dir / "tests" / "test.sh").stat().st_mode & 0o111


def test_harbor_package_never_invents_test_lists_without_real_runs() -> None:
    sha = "b" * 40
    repo = Repository(
        id=uuid.uuid4(),
        owner_id=uuid.uuid4(),
        github_url="https://github.com/colinhacks/zod",
        owner_name="colinhacks",
        repo_name="zod",
        resolved_commit_sha=sha,
        status=RepositoryStatus.READY.value,
        eligibility_status=EligibilityStatus.ELIGIBLE.value,
        starter_key="zod",
    )
    task = Task(
        id=uuid.uuid4(),
        repository_id=repo.id,
        created_by_id=repo.owner_id,
        title="Add safeParseAsync strict key error option",
        problem_statement="Allow strict object parsing error modes.",
        requirements=[{"id": "REQ-1", "description": "Support custom issue code."}],
        acceptance_criteria=[{"id": "AC-1", "criterion": "Passes new vitest tests."}],
        starting_commit_sha=sha,
        task_type="behavior_change",
    )
    impl = ReferenceImplementation(
        id=uuid.uuid4(),
        task_id=task.id,
        patch_diff="--- a/src/index.ts\n+++ b/src/index.ts\n@@ -1 +1,2 @@\n export const x = 1;\n+export const y = 2;\n",
        changed_files=["src/index.ts"],
        test_patch_diff="--- /dev/null\n+++ b/src/__tests__/strict.test.ts\n@@ -0,0 +1 @@\n+test('ok', () => {});\n",
        test_files=["src/__tests__/strict.test.ts"],
    )

    artifact = HarborPackageBuilder().build_package(
        repository=repo,
        task=task,
        implementation=impl,
        validation_run=None,
    )
    f2p = json.loads(artifact.files["tests/fail_to_pass.json"])
    p2p = json.loads(artifact.files["tests/pass_to_pass.json"])
    assert f2p["derived_from_real_run"] is False
    assert f2p["tests"] == []
    assert p2p["derived_from_real_run"] is False
    assert p2p["tests"] == []
