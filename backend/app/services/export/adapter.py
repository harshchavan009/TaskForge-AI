from dataclasses import dataclass
import json
import re
from typing import Protocol

from app.db.models.repository import Repository
from app.db.models.task import (
    ReferenceImplementation,
    Task,
    ValidationRun,
    ValidationState,
)

SHA40_RE = re.compile(r"^[0-9a-f]{40}$")


@dataclass
class AdaptedTaskPackage:
    adapter_name: str
    adapter_version: str
    schema_status: str
    package_valid: bool
    missing_fields: list[str]
    manifest: dict
    files: dict[str, str]


class TaskExportAdapter(Protocol):
    """Swappable interface for adapting TaskForge task artifacts to an external benchmark schema."""

    adapter_name: str
    adapter_version: str
    schema_status: str

    def adapt(
        self,
        repository: Repository,
        task: Task,
        implementation: ReferenceImplementation | None,
        validation_run: ValidationRun | None,
        raw_log_text: str,
    ) -> AdaptedTaskPackage:
        ...


class IsolatedOrganizerTaskAdapter:
    """Isolated placeholder adapter used when the official organizer schema is not supplied.

    NOTE: Do not treat this structure as the official Innodata Frontier AI Hackathon 2026
    task schema. Replace or subclass TaskExportAdapter once the organizer specification is provided.
    """

    adapter_name = "innodata-placeholder-adapter"
    adapter_version = "0.1.0-unverified"
    schema_status = "UNVERIFIED_PLACEHOLDER_ORGANIZER_SCHEMA_NOT_SUPPLIED"

    def adapt(
        self,
        repository: Repository,
        task: Task,
        implementation: ReferenceImplementation | None,
        validation_run: ValidationRun | None,
        raw_log_text: str,
    ) -> AdaptedTaskPackage:
        missing: list[str] = []

        if not repository.github_url:
            missing.append("repository.github_url")
        if not task.starting_commit_sha or not SHA40_RE.match(task.starting_commit_sha.lower()):
            missing.append("task.starting_commit_sha (40-char commit SHA)")
        if not task.title or not task.title.strip():
            missing.append("task.title")
        if not task.problem_statement or not task.problem_statement.strip():
            missing.append("task.problem_statement")
        if not task.requirements:
            missing.append("task.requirements")
        if not task.acceptance_criteria:
            missing.append("task.acceptance_criteria")

        if implementation is None:
            missing.append("reference_implementation")
        else:
            if not implementation.patch_diff.strip() or not implementation.changed_files:
                missing.append("reference_implementation.patch_diff")
            if not implementation.test_patch_diff.strip() or not implementation.test_files:
                missing.append("reference_implementation.test_patch_diff")

        if validation_run is None:
            missing.append("validation_run")
        else:
            if validation_run.overall_state != ValidationState.PASSED.value:
                missing.append(
                    f"validation_run.overall_state (must be PASSED, got {validation_run.overall_state})"
                )
            if not validation_run.baseline_results:
                missing.append("validation_run.baseline_results")
            if not validation_run.feature_results:
                missing.append("validation_run.feature_results")
            if not validation_run.regression_results:
                missing.append("validation_run.regression_results")
            if not raw_log_text.strip():
                missing.append("validation_run.raw_log")

        manifest = {
            "adapter": {
                "name": self.adapter_name,
                "version": self.adapter_version,
                "schema_status": self.schema_status,
                "notice": (
                    "Official organizer task schema was not supplied. This bundle uses TaskForge's "
                    "isolated canonical structure and can be re-adapted cleanly without altering task evidence."
                ),
            },
            "task": {
                "id": str(task.id),
                "title": task.title,
                "status": task.status,
                "starting_commit_sha": task.starting_commit_sha,
                "repository_url": repository.github_url,
                "owner_repo": f"{repository.owner_name}/{repository.repo_name}",
                "requirements_count": len(task.requirements or []),
                "acceptance_criteria_count": len(task.acceptance_criteria or []),
            },
            "implementation": {
                "id": str(implementation.id) if implementation else None,
                "changed_files": implementation.changed_files if implementation else [],
                "test_files": implementation.test_files if implementation else [],
            },
            "validation": {
                "id": str(validation_run.id) if validation_run else None,
                "overall_state": validation_run.overall_state if validation_run else None,
                "duration_seconds": validation_run.duration_seconds if validation_run else None,
                "exit_code": validation_run.exit_code if validation_run else None,
                "mutation_testing_ran": bool(validation_run and validation_run.mutation_results is not None),
            },
        }

        spec_md_lines = [
            f"# {task.title}",
            "",
            f"- Repository: `{repository.github_url}`",
            f"- Starting Commit SHA: `{task.starting_commit_sha}`",
            "",
            "## Problem Statement",
            task.problem_statement,
            "",
            "## Requirements",
        ]
        for req in task.requirements or []:
            target = f" (`{req['target_file']}`)" if req.get("target_file") else ""
            spec_md_lines.append(f"- **{req.get('id', 'REQ')}**: {req.get('description', '')}{target}")
        spec_md_lines.extend(["", "## Acceptance Criteria"])
        for ac in task.acceptance_criteria or []:
            spec_md_lines.append(
                f"- **{ac.get('id', 'AC')}** [{ac.get('verification_type', 'unit_test')}]: {ac.get('criterion', '')}"
            )

        evidence = {
            "validation_run_id": str(validation_run.id) if validation_run else None,
            "overall_state": validation_run.overall_state if validation_run else None,
            "duration_seconds": validation_run.duration_seconds if validation_run else None,
            "exit_code": validation_run.exit_code if validation_run else None,
            "baseline_results": validation_run.baseline_results if validation_run else {},
            "feature_results": validation_run.feature_results if validation_run else {},
            "regression_results": validation_run.regression_results if validation_run else {},
            "mutation_results": validation_run.mutation_results if validation_run else None,
        }

        files = {
            "manifest.json": json.dumps(manifest, indent=2) + "\n",
            "task_spec.md": "\n".join(spec_md_lines) + "\n",
            "reference_implementation.patch": (implementation.patch_diff if implementation else ""),
            "feature_tests.patch": (implementation.test_patch_diff if implementation else ""),
            "validation_evidence.json": json.dumps(evidence, indent=2) + "\n",
            "logs/validation.log": raw_log_text,
        }

        return AdaptedTaskPackage(
            adapter_name=self.adapter_name,
            adapter_version=self.adapter_version,
            schema_status=self.schema_status,
            package_valid=len(missing) == 0,
            missing_fields=missing,
            manifest=manifest,
            files=files,
        )


class HarborTaskAdapter:
    """Official Harbor 0.25.x Task Package adapter for Innodata Track 1 (Coding Task Factory)."""

    adapter_name = "harbor-0.25-track1"
    adapter_version = "0.25.0"
    schema_status = "OFFICIAL_TRACK1_HARBOR_0_25"

    def adapt(
        self,
        repository: Repository,
        task: Task,
        implementation: ReferenceImplementation | None,
        validation_run: ValidationRun | None,
        raw_log_text: str,
        analysis=None,
    ) -> AdaptedTaskPackage:
        from app.services.export.harbor_builder import HarborPackageBuilder

        missing: list[str] = []
        if not repository.github_url:
            missing.append("repository.github_url")
        if not task.starting_commit_sha or not SHA40_RE.match(task.starting_commit_sha.lower()):
            missing.append("task.starting_commit_sha (40-char commit SHA)")
        if not task.title or not task.title.strip():
            missing.append("task.title")
        if not task.problem_statement or not task.problem_statement.strip():
            missing.append("task.problem_statement")
        if not task.requirements:
            missing.append("task.requirements")
        if not task.acceptance_criteria:
            missing.append("task.acceptance_criteria")
        if implementation is None:
            missing.append("reference_implementation")
        else:
            if not implementation.patch_diff.strip() or not implementation.changed_files:
                missing.append("reference_implementation.patch_diff")
            if not implementation.test_patch_diff.strip() or not implementation.test_files:
                missing.append("reference_implementation.test_patch_diff")
        if validation_run is None:
            missing.append("validation_run")
        elif validation_run.overall_state != ValidationState.PASSED.value:
            missing.append(f"validation_run.overall_state (must be PASSED, got {validation_run.overall_state})")

        files: dict[str, str] = {}
        manifest: dict = {
            "adapter": {
                "name": self.adapter_name,
                "version": self.adapter_version,
                "schema_status": self.schema_status,
            },
            "task": {
                "id": str(task.id),
                "title": task.title,
                "task_type": task.task_type,
                "starting_commit_sha": task.starting_commit_sha,
                "repository_url": repository.github_url,
                "owner_repo": f"{repository.owner_name}/{repository.repo_name}",
            },
            "validation": {
                "id": str(validation_run.id) if validation_run else None,
                "overall_state": validation_run.overall_state if validation_run else None,
                "harbor_nop_reward": validation_run.harbor_nop_reward if validation_run else None,
                "harbor_oracle_reward": validation_run.harbor_oracle_reward if validation_run else None,
            },
        }

        if SHA40_RE.match((task.starting_commit_sha or "").lower()):
            try:
                built = HarborPackageBuilder().build_package(
                    repository=repository,
                    task=task,
                    implementation=implementation,
                    validation_run=validation_run,
                    analysis=analysis,
                )
                files = dict(built.files)
                for item in built.missing_items:
                    if item not in missing:
                        missing.append(item)
                manifest["package_name"] = built.package_name
                manifest["base_commit"] = built.base_commit
            except Exception as exc:
                missing.append(str(exc))

        if raw_log_text.strip():
            files["evidence/validation.log"] = raw_log_text

        return AdaptedTaskPackage(
            adapter_name=self.adapter_name,
            adapter_version=self.adapter_version,
            schema_status=self.schema_status,
            package_valid=len(missing) == 0,
            missing_fields=missing,
            manifest=manifest,
            files=files,
        )
