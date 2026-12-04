from dataclasses import dataclass
import json
from pathlib import Path
import re
import subprocess

from harbor.lint.task import LintRule, lint_task
from harbor.models.task.config import (
    AgentConfig,
    Author,
    EnvironmentConfig,
    NetworkMode,
    PackageInfo,
    SolutionConfig,
    TaskConfig,
    VerifierConfig,
    VerifierEnvironmentMode,
)

from app.core.exceptions import TaskForgeError
from app.db.models.analysis import RepoAnalysis
from app.db.models.repository import Repository
from app.db.models.task import ReferenceImplementation, Task, ValidationRun
from app.services.baseline_service import normalize_full_sha
from app.services.starter_repos import StarterRepoSpec, get_starter_spec_by_owner_repo

SLUG_RE = re.compile(r"[^a-z0-9\-]+")

DEFAULT_LINT_RULES: set[LintRule] = {
    LintRule.INVALID_TASK_CONFIG,
    LintRule.UNKNOWN_CONFIG_FIELD,
    LintRule.INVALID_TASK_FILES,
    LintRule.OVERLAPPING_ARTIFACTS,
    LintRule.ARTIFACT_LOG_OVERLAP,
    LintRule.COMPOSE_PRIVILEGED,
    LintRule.COMPOSE_ADDITIONAL_CAPABILITIES,
    LintRule.COMPOSE_WRITABLE_BIND_MOUNT,
    LintRule.COMPOSE_EXTERNAL_BIND_MOUNT,
    LintRule.COMPOSE_SYMLINK_BIND_MOUNT,
}


@dataclass
class HarborPackageArtifact:
    package_name: str
    base_commit: str
    files: dict[str, str]
    task_toml_valid: bool
    lint_findings: list[dict]
    missing_items: list[str]


def _slugify_task_title(title: str, task_id: str) -> str:
    raw = SLUG_RE.sub("-", title.lower()).strip("-")
    raw = re.sub(r"-{2,}", "-", raw)[:48].strip("-")
    suffix = task_id.replace("-", "")[:8]
    return f"{raw or 'task'}-{suffix}"


def _contains_code_leak(instruction_text: str, implementation: ReferenceImplementation | None) -> list[str]:
    """Detect accidental leakage of solution code diff or test bodies into instruction.md."""
    leaks: list[str] = []
    if implementation is None:
        return leaks
    if implementation.patch_diff and "diff --git " in instruction_text:
        leaks.append("instruction.md contains raw diff header")
    for test_file in implementation.test_files or []:
        if test_file and f"def test_" in instruction_text and test_file in instruction_text:
            leaks.append(f"instruction.md references test implementation detail for {test_file}")
    # Check substantial non-trivial added code lines (> 36 chars) from patch_diff
    for line in (implementation.patch_diff or "").splitlines():
        if line.startswith("+") and not line.startswith("+++"):
            added = line[1:].strip()
            if len(added) >= 36 and added in instruction_text:
                leaks.append("instruction.md leaks a solution implementation line")
                break
    return leaks


def verify_patch_applies_cleanly(workspace_path: Path, patch_diff: str) -> tuple[bool, str | None]:
    """Verify via git apply --check inside an isolated workspace copy without mutating tracked files."""
    if not patch_diff.strip():
        return False, "Solution patch diff is empty."
    proc = subprocess.run(
        ["git", "apply", "--check", "--whitespace=nowarn", "-"],
        input=patch_diff,
        cwd=str(workspace_path),
        capture_output=True,
        text=True,
        check=False,
    )
    if proc.returncode != 0:
        return False, (proc.stderr or proc.stdout or "git apply --check failed").strip()
    return True, None


def _format_requirement_item(idx: int, item) -> str:
    if isinstance(item, dict):
        rid = item.get("id") or f"REQ-{idx}"
        desc = item.get("description") or item.get("text") or str(item)
        target = f" (`{item['target_file']}`)" if item.get("target_file") else ""
        return f"{idx}. **{rid}**: {desc}{target}"
    return f"{idx}. {item}"


def _format_criterion_item(item) -> str:
    if isinstance(item, dict):
        cid = item.get("id") or "AC"
        vtype = item.get("verification_type") or "unit_test"
        crit = item.get("criterion") or item.get("description") or str(item)
        return f"- **{cid}** [{vtype}]: {crit}"
    return f"- {item}"


def render_instruction_md(task: Task, repository: Repository, spec: StarterRepoSpec) -> str:
    reqs = "\n".join(_format_requirement_item(idx, item) for idx, item in enumerate(task.requirements or [], 1))
    criteria = "\n".join(_format_criterion_item(item) for item in (task.acceptance_criteria or []))
    kind_label = "Behavior Change" if task.task_type == "behavior_change" else "Feature Development"
    return (
        f"# {task.title.strip()}\n\n"
        f"- **Repository**: `{repository.owner_name}/{repository.repo_name}` ({spec.language})\n"
        f"- **Task Type**: {kind_label}\n"
        f"- **Base Commit**: `{task.starting_commit_sha}`\n"
        f"- **Test Runner**: `{spec.test_runner}`\n\n"
        f"## Problem Statement\n\n"
        f"{task.problem_statement.strip()}\n\n"
        f"## Requirements\n\n"
        f"{reqs or '1. Implement the requested behavior change cleanly.'}\n\n"
        f"## Acceptance Criteria\n\n"
        f"{criteria or '- All new feature tests and existing regression tests pass.'}\n"
    )


def render_environment_dockerfile(spec: StarterRepoSpec, base_commit: str) -> str:
    if spec.key == "click":
        return "\n".join(
            [
                f"FROM {spec.docker_base_image}",
                "RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*",
                "WORKDIR /app",
                f"RUN git clone {spec.github_url}.git /app && git checkout {base_commit}",
                "RUN pip install --no-cache-dir -e . pytest==8.4.1",
                "",
            ]
        )
    if spec.key == "zod":
        return "\n".join(
            [
                f"FROM {spec.docker_base_image}",
                "RUN apt-get update && apt-get install -y --no-install-recommends git && rm -rf /var/lib/apt/lists/*",
                "RUN corepack enable && corepack prepare pnpm@latest --activate",
                "WORKDIR /app",
                f"RUN git clone {spec.github_url}.git /app && git checkout {base_commit}",
                f"RUN {spec.setup_command}",
                "",
            ]
        )
    return "\n".join(
        [
            f"FROM {spec.docker_base_image}",
            "RUN apt-get update && apt-get install -y --no-install-recommends git cmake && rm -rf /var/lib/apt/lists/*",
            "WORKDIR /app",
            f"RUN git clone {spec.github_url}.git /app && git checkout {base_commit}",
            f"RUN {spec.setup_command}",
            "",
        ]
    )


def render_solve_sh() -> str:
    return (
        "#!/usr/bin/env bash\n"
        "set -euo pipefail\n"
        "cd /app\n"
        "git apply --whitespace=nowarn /solution/patch.diff\n"
    )


def render_test_sh(spec: StarterRepoSpec, feature_test_files: list[str], regression_tests: list[str]) -> str:
    """Render deterministic Harbor verifier script implementing the Track 1 reward contract."""
    feature_args = " ".join(feature_test_files) if feature_test_files else ""
    reg_args = " ".join(regression_tests) if regression_tests else ""

    if spec.test_runner == "pytest":
        return (
            "#!/usr/bin/env bash\n"
            "set -uo pipefail\n"
            "mkdir -p /logs/verifier\n"
            "cd /app\n"
            "if [ -s /tests/feature.patch ]; then\n"
            "  git apply --whitespace=nowarn /tests/feature.patch || {\n"
            "    echo '0.0' > /logs/verifier/reward.txt\n"
            "    echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
            "    exit 1\n"
            "  }\n"
            "fi\n"
            f"REGRESSION_TARGETS=\"{reg_args}\"\n"
            f"FEATURE_TARGETS=\"{feature_args}\"\n"
            "REGRESSION_EXIT=0\n"
            "if [ -n \"$REGRESSION_TARGETS\" ]; then\n"
            "  pytest -q $REGRESSION_TARGETS || REGRESSION_EXIT=$?\n"
            "fi\n"
            "if [ \"$REGRESSION_EXIT\" -ne 0 ]; then\n"
            "  echo '0.0' > /logs/verifier/reward.txt\n"
            "  echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
            "  exit 1\n"
            "fi\n"
            "if [ -z \"$FEATURE_TARGETS\" ]; then\n"
            "  echo '0.0' > /logs/verifier/reward.txt\n"
            "  echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
            "  exit 1\n"
            "fi\n"
            "OUT=$(pytest -q $FEATURE_TARGETS 2>&1) ; FEXIT=$?\n"
            "echo \"$OUT\"\n"
            "PASSED=$(echo \"$OUT\" | sed -n 's/.*\\([0-9][0-9]*\\) passed.*/\\1/p' | head -n1)\n"
            "FAILED=$(echo \"$OUT\" | sed -n 's/.*\\([0-9][0-9]*\\) failed.*/\\1/p' | head -n1)\n"
            "PASSED=${PASSED:-0}\n"
            "FAILED=${FAILED:-0}\n"
            "REWARD=$(python3 -c \"p=$PASSED; f=$FAILED; tot=p+f; print(1.0 if ($FEXIT==0 and p>0 and f==0) else (round(p/tot, 4) if tot>0 else 0.0))\")\n"
            "echo \"$REWARD\" > /logs/verifier/reward.txt\n"
            "echo \"{\\\"reward\\\": $REWARD}\" > /logs/verifier/reward.json\n"
            "[ \"$FEXIT\" -eq 0 ]\n"
        )

    if spec.test_runner == "vitest":
        return (
            "#!/usr/bin/env bash\n"
            "set -uo pipefail\n"
            "mkdir -p /logs/verifier\n"
            "cd /app\n"
            "if [ -s /tests/feature.patch ]; then\n"
            "  git apply --whitespace=nowarn /tests/feature.patch || {\n"
            "    echo '0.0' > /logs/verifier/reward.txt\n"
            "    echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
            "    exit 1\n"
            "  }\n"
            "fi\n"
            f"REGRESSION_TARGETS=\"{reg_args}\"\n"
            f"FEATURE_TARGETS=\"{feature_args}\"\n"
            "REGRESSION_EXIT=0\n"
            "if [ -n \"$REGRESSION_TARGETS\" ]; then\n"
            "  pnpm exec vitest run $REGRESSION_TARGETS || REGRESSION_EXIT=$?\n"
            "fi\n"
            "if [ \"$REGRESSION_EXIT\" -ne 0 ] || [ -z \"$FEATURE_TARGETS\" ]; then\n"
            "  echo '0.0' > /logs/verifier/reward.txt\n"
            "  echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
            "  exit 1\n"
            "fi\n"
            "pnpm exec vitest run $FEATURE_TARGETS\n"
            "FEXIT=$?\n"
            "if [ \"$FEXIT\" -eq 0 ]; then\n"
            "  echo '1.0' > /logs/verifier/reward.txt\n"
            "  echo '{\"reward\": 1.0}' > /logs/verifier/reward.json\n"
            "else\n"
            "  echo '0.0' > /logs/verifier/reward.txt\n"
            "  echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
            "fi\n"
            "[ \"$FEXIT\" -eq 0 ]\n"
        )

    # ctest (open-source-parsers/jsoncpp)
    return (
        "#!/usr/bin/env bash\n"
        "set -uo pipefail\n"
        "mkdir -p /logs/verifier\n"
        "cd /app\n"
        "if [ -s /tests/feature.patch ]; then\n"
        "  git apply --whitespace=nowarn /tests/feature.patch || {\n"
        "    echo '0.0' > /logs/verifier/reward.txt\n"
        "    echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
        "    exit 1\n"
        "  }\n"
        "fi\n"
        f"cmake --build build || {{\n"
        "  echo '0.0' > /logs/verifier/reward.txt\n"
        "  echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
        "  exit 1\n"
        "}\n"
        "ctest --test-dir build --output-on-failure\n"
        "FEXIT=$?\n"
        "if [ \"$FEXIT\" -eq 0 ]; then\n"
        "  echo '1.0' > /logs/verifier/reward.txt\n"
        "  echo '{\"reward\": 1.0}' > /logs/verifier/reward.json\n"
        "else\n"
        "  echo '0.0' > /logs/verifier/reward.txt\n"
        "  echo '{\"reward\": 0.0}' > /logs/verifier/reward.json\n"
        "fi\n"
        "[ \"$FEXIT\" -eq 0 ]\n"
    )


def _extract_test_paths(items: list | None) -> list[str]:
    paths: list[str] = []
    for item in items or []:
        if isinstance(item, dict):
            path = item.get("file_path") or item.get("path") or item.get("file") or item.get("name")
            if path:
                paths.append(str(path))
        elif isinstance(item, str) and item.strip():
            paths.append(item.strip())
    seen: set[str] = set()
    return [p for p in paths if not (p in seen or seen.add(p))]


def derive_real_test_lists(
    validation_run: ValidationRun | None,
    feature_test_files: list[str],
    regression_inventory: list[str],
) -> tuple[dict, dict]:
    """Derive fail_to_pass.json and pass_to_pass.json strictly from real observed runs."""
    if validation_run is None or not validation_run.baseline_results or not validation_run.feature_results:
        return (
            {
                "derived_from_real_run": False,
                "status": "pending_real_execution",
                "tests": [],
                "candidate_test_files": feature_test_files,
            },
            {
                "derived_from_real_run": False,
                "status": "pending_real_execution",
                "tests": [],
                "candidate_test_files": regression_inventory,
            },
        )

    pre_impl = validation_run.feature_results.get("pre_implementation") or {}
    post_impl = validation_run.feature_results.get("post_implementation") or {}
    baseline = validation_run.baseline_results or {}
    reg = validation_run.regression_results or {}

    if not pre_impl and "pre_impl_exit_code" in validation_run.feature_results:
        pre_impl = {
            "executed": validation_run.feature_results.get("executed", False),
            "exit_code": validation_run.feature_results.get("pre_impl_exit_code"),
        }
    if not post_impl and "exit_code" in validation_run.feature_results:
        post_impl = {
            "executed": validation_run.feature_results.get("executed", False),
            "exit_code": validation_run.feature_results.get("exit_code"),
            "observed_test_ids": validation_run.feature_results.get("observed_test_ids"),
        }

    f2p_tests: list[str] = []
    if pre_impl.get("executed") and post_impl.get("executed"):
        if pre_impl.get("exit_code", 0) != 0 and post_impl.get("exit_code") == 0:
            observed = post_impl.get("observed_test_ids")
            f2p_tests = list(observed) if observed else list(feature_test_files)

    p2p_tests: list[str] = []
    if baseline.get("executed") and reg.get("executed"):
        if baseline.get("exit_code") == 0 and reg.get("exit_code") == 0:
            observed_reg = reg.get("observed_test_ids")
            p2p_tests = list(observed_reg) if observed_reg else list(regression_inventory)

    return (
        {
            "derived_from_real_run": bool(pre_impl.get("executed") and post_impl.get("executed")),
            "pre_solution_exit_code": pre_impl.get("exit_code"),
            "post_solution_exit_code": post_impl.get("exit_code"),
            "tests": f2p_tests,
        },
        {
            "derived_from_real_run": bool(baseline.get("executed") and reg.get("executed")),
            "baseline_exit_code": baseline.get("exit_code"),
            "post_solution_exit_code": reg.get("exit_code"),
            "tests": p2p_tests,
        },
    )


class HarborPackageBuilder:
    """Builds Harbor 0.25.x compliant task packages from verified starter repo artifacts."""

    def build_package(
        self,
        *,
        repository: Repository,
        task: Task,
        implementation: ReferenceImplementation | None,
        validation_run: ValidationRun | None,
        analysis: RepoAnalysis | None = None,
        license_override: str | None = None,
    ) -> HarborPackageArtifact:
        spec = get_starter_spec_by_owner_repo(repository.owner_name, repository.repo_name)
        if spec is None:
            raise TaskForgeError(
                f"Cannot build Harbor package for non-allowlisted repo '{repository.owner_name}/{repository.repo_name}'.",
                status_code=422,
                code="REPO_NOT_ALLOWLISTED",
            )

        base_commit = normalize_full_sha(task.starting_commit_sha)
        slug = _slugify_task_title(task.title, str(task.id))
        package_name = f"taskforge/{slug}"

        missing_items: list[str] = []
        if not task.title.strip():
            missing_items.append("task.title")
        if not task.problem_statement.strip():
            missing_items.append("task.problem_statement")
        if implementation is None or not implementation.patch_diff.strip():
            missing_items.append("solution/patch.diff")
        if implementation is None or not implementation.test_patch_diff.strip():
            missing_items.append("tests/feature.patch")

        instruction_md = render_instruction_md(task, repository, spec)
        leaks = _contains_code_leak(instruction_md, implementation)
        if leaks:
            missing_items.extend(leaks)

        license_name = (
            license_override
            or (repository.detected_metadata or {}).get("license")
            or spec.default_license
        )

        config = TaskConfig(
            schema_version="1.4",
            source=repository.github_url,
            task=PackageInfo(
                name=package_name,
                version="1.0.0",
                description=task.title.strip()[:240],
                authors=[Author(name="TaskForge AI")],
                keywords=[spec.key, spec.language.lower(), task.task_type],
            ),
            metadata={
                "repository": f"{repository.owner_name}/{repository.repo_name}",
                "repository_url": repository.github_url,
                "base_commit": base_commit,
                "license": license_name,
                "language": spec.language,
                "test_runner": spec.test_runner,
                "task_type": task.task_type,
                "task_id": str(task.id),
            },
            verifier=VerifierConfig(
                network_mode=NetworkMode.NO_NETWORK,
                timeout_sec=600.0,
                environment_mode=VerifierEnvironmentMode.SHARED,
            ),
            agent=AgentConfig(
                network_mode=NetworkMode.NO_NETWORK,
                timeout_sec=600.0,
            ),
            environment=EnvironmentConfig(
                network_mode=NetworkMode.NO_NETWORK,
                build_timeout_sec=600.0,
                os="linux",
                workdir="/app",
            ),
            solution=SolutionConfig(env={}),
        )
        task_toml = config.model_dump_toml()
        # Verify round-trip parse cleanly via Harbor 0.25.0 TaskConfig
        TaskConfig.model_validate_toml(task_toml)

        regression_inventory = _extract_test_paths(analysis.test_inventory if analysis else [])
        feature_test_files = _extract_test_paths(implementation.test_files if implementation else [])
        f2p, p2p = derive_real_test_lists(validation_run, feature_test_files, regression_inventory)

        patch_diff = (implementation.patch_diff if implementation else "") or ""
        test_patch_diff = (implementation.test_patch_diff if implementation else "") or ""

        files: dict[str, str] = {
            "instruction.md": instruction_md,
            "task.toml": task_toml,
            "environment/Dockerfile": render_environment_dockerfile(spec, base_commit),
            "solution/patch.diff": patch_diff if patch_diff.endswith("\n") or not patch_diff else patch_diff + "\n",
            "solution/solve.sh": render_solve_sh(),
            "tests/feature.patch": test_patch_diff if test_patch_diff.endswith("\n") or not test_patch_diff else test_patch_diff + "\n",
            "tests/regression_tests.json": json.dumps(
                {"test_runner": spec.test_runner, "regression_tests": regression_inventory},
                indent=2,
            )
            + "\n",
            "tests/fail_to_pass.json": json.dumps(f2p, indent=2) + "\n",
            "tests/pass_to_pass.json": json.dumps(p2p, indent=2) + "\n",
            "tests/test.sh": render_test_sh(spec, feature_test_files, regression_inventory),
        }

        return HarborPackageArtifact(
            package_name=package_name,
            base_commit=base_commit,
            files=files,
            task_toml_valid=True,
            lint_findings=[],
            missing_items=missing_items,
        )

    def write_package_directory(self, target_dir: Path, artifact: HarborPackageArtifact) -> list[dict]:
        """Materialize Harbor task folder to disk and validate with harbor.lint.task.lint_task."""
        target_dir.mkdir(parents=True, exist_ok=True)
        for rel_path, content in artifact.files.items():
            full_path = target_dir / rel_path
            full_path.parent.mkdir(parents=True, exist_ok=True)
            full_path.write_text(content, encoding="utf-8")
            if rel_path in {"solution/solve.sh", "tests/test.sh"}:
                full_path.chmod(0o755)

        findings = lint_task(target_dir, selected_rules=DEFAULT_LINT_RULES)
        serialized = [
            {
                "rule": f.rule.value if hasattr(f.rule, "value") else str(f.rule),
                "path": f.path,
                "message": f.message,
            }
            for f in findings
        ]
        artifact.lint_findings = serialized
        return serialized
