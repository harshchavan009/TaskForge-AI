import ast
import shutil
import subprocess
import tempfile
from dataclasses import dataclass
from pathlib import Path

from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import TaskForgeError
from app.db.models.repository import Repository
from app.db.models.task import ReferenceImplementation, ValidationRun, ValidationState
from app.services.repo_service import RepoIngestionService
from app.services.starter_repos import StarterRepoSpec, get_starter_spec_by_owner_repo, render_starter_dockerfile
from app.services.validation.engine import _apply_unified_diff_to_workspace, _build_targeted_feature_command
from app.services.validation.sandbox import (
    DockerSandboxRunner,
    SandboxRunnerProtocol,
    select_sandbox_image,
    validate_sandbox_command,
)


@dataclass
class MutantCandidate:
    file_path: str
    line: int
    description: str
    mutated_source: str


def generate_python_mutants(file_path: str, source_text: str, max_mutants: int = 8) -> list[MutantCandidate]:
    """Generate deterministic single-site AST mutants for a Python source file."""
    try:
        tree = ast.parse(source_text, filename=file_path)
    except SyntaxError:
        return []

    lines = source_text.splitlines(keepends=True)
    mutants: list[MutantCandidate] = []

    op_swaps = {
        ast.Add: ("+", "-"),
        ast.Sub: ("-", "+"),
        ast.Mult: ("*", "//"),
        ast.Eq: ("==", "!="),
        ast.NotEq: ("!=", "=="),
        ast.Lt: ("<", ">="),
        ast.Gt: (">", "<="),
    }

    for node in ast.walk(tree):
        if len(mutants) >= max_mutants:
            break
        if isinstance(node, ast.BinOp):
            swap = op_swaps.get(type(node.op))
            if swap and hasattr(node, "lineno"):
                idx = node.lineno - 1
                if 0 <= idx < len(lines) and swap[0] in lines[idx]:
                    mutated_line = lines[idx].replace(swap[0], swap[1], 1)
                    if mutated_line != lines[idx]:
                        new_lines = list(lines)
                        new_lines[idx] = mutated_line
                        candidate_src = "".join(new_lines)
                        if _is_valid_python(candidate_src):
                            mutants.append(
                                MutantCandidate(
                                    file_path=file_path,
                                    line=node.lineno,
                                    description=f"BinOp '{swap[0]}' -> '{swap[1]}'",
                                    mutated_source=candidate_src,
                                )
                            )
        elif isinstance(node, ast.Compare) and len(node.ops) == 1:
            op = node.ops[0]
            cmp_swaps = {
                ast.In: (" in ", " not in "),
                ast.NotIn: (" not in ", " in "),
                ast.Is: (" is ", " is not "),
                ast.IsNot: (" is not ", " is "),
            }
            swap = op_swaps.get(type(op)) or cmp_swaps.get(type(op))
            if swap and hasattr(node, "lineno"):
                idx = node.lineno - 1
                if 0 <= idx < len(lines) and swap[0] in lines[idx]:
                    mutated_line = lines[idx].replace(swap[0], swap[1], 1)
                    if mutated_line != lines[idx]:
                        new_lines = list(lines)
                        new_lines[idx] = mutated_line
                        candidate_src = "".join(new_lines)
                        if _is_valid_python(candidate_src):
                            mutants.append(
                                MutantCandidate(
                                    file_path=file_path,
                                    line=node.lineno,
                                    description=f"Compare '{swap[0].strip()}' -> '{swap[1].strip()}'",
                                    mutated_source=candidate_src,
                                )
                            )
        elif isinstance(node, ast.If) and hasattr(node, "lineno"):
            idx = node.lineno - 1
            if 0 <= idx < len(lines):
                stripped = lines[idx].lstrip()
                indent = lines[idx][: len(lines[idx]) - len(stripped)]
                if stripped.startswith("if ") and stripped.rstrip().endswith(":"):
                    cond = stripped[3:].rstrip()[:-1].strip()
                    mutated_line = f"{indent}if not ({cond}):\n"
                    new_lines = list(lines)
                    new_lines[idx] = mutated_line
                    candidate_src = "".join(new_lines)
                    if _is_valid_python(candidate_src):
                        mutants.append(
                            MutantCandidate(
                                file_path=file_path,
                                line=node.lineno,
                                description="Negate 'if' branch condition",
                                mutated_source=candidate_src,
                            )
                        )
        elif isinstance(node, ast.Constant) and isinstance(node.value, bool) and hasattr(node, "lineno"):
            idx = node.lineno - 1
            old_lit = "True" if node.value else "False"
            new_lit = "False" if node.value else "True"
            if 0 <= idx < len(lines) and old_lit in lines[idx]:
                mutated_line = lines[idx].replace(old_lit, new_lit, 1)
                new_lines = list(lines)
                new_lines[idx] = mutated_line
                candidate_src = "".join(new_lines)
                if _is_valid_python(candidate_src):
                    mutants.append(
                        MutantCandidate(
                            file_path=file_path,
                            line=node.lineno,
                            description=f"Bool '{old_lit}' -> '{new_lit}'",
                            mutated_source=candidate_src,
                        )
                    )

    return mutants


def _is_valid_python(source_text: str) -> bool:
    try:
        ast.parse(source_text)
        return True
    except SyntaxError:
        return False


def generate_line_mutants(file_path: str, source_text: str, max_mutants: int = 8) -> list[MutantCandidate]:
    """Generate single-site mutants across Python, TypeScript/JS, or C++ files."""
    if file_path.endswith(".py"):
        return generate_python_mutants(file_path, source_text, max_mutants=max_mutants)

    if not file_path.endswith((".ts", ".tsx", ".js", ".jsx", ".cpp", ".cc", ".h", ".hpp")):
        return []

    swaps = [
        ("===", "!=="),
        ("==", "!="),
        ("!=", "=="),
        ("true", "false"),
        ("false", "true"),
        (" + ", " - "),
        (" - ", " + "),
    ]
    lines = source_text.splitlines(keepends=True)
    mutants: list[MutantCandidate] = []
    for idx, line in enumerate(lines):
        if len(mutants) >= max_mutants:
            break
        stripped = line.strip()
        if not stripped or stripped.startswith(("//", "/*", "*", "#include", "import ", "export ")):
            continue
        for old, new in swaps:
            if old in line:
                mutated_line = line.replace(old, new, 1)
                if mutated_line != line:
                    new_lines = list(lines)
                    new_lines[idx] = mutated_line
                    mutants.append(
                        MutantCandidate(
                            file_path=file_path,
                            line=idx + 1,
                            description=f"Operator '{old.strip()}' -> '{new.strip()}'",
                            mutated_source="".join(new_lines),
                        )
                    )
                    break
    return mutants


def _extract_changed_lines_by_file(patch_diff: str) -> dict[str, set[int]]:
    """Parse added/modified new-file line numbers per file from a unified diff."""
    changed: dict[str, set[int]] = {}
    current_file: str | None = None
    new_line = 0
    for line in (patch_diff or "").splitlines():
        if line.startswith("+++ b/"):
            current_file = line[6:].strip()
            changed.setdefault(current_file, set())
        elif line.startswith("@@ ") and current_file:
            # @@ -old_start,old_len +new_start,new_len @@
            plus_part = [p for p in line.split(" ") if p.startswith("+")]
            if plus_part:
                start_str = plus_part[0][1:].split(",")[0]
                try:
                    new_line = int(start_str)
                except ValueError:
                    new_line = 1
        elif current_file and line.startswith("+") and not line.startswith("+++"):
            changed[current_file].add(new_line)
            new_line += 1
        elif (
            current_file
            and not line.startswith("-")
            and not line.startswith("\\")
            and not line.startswith("diff ")
            and not line.startswith("index ")
            and not line.startswith("---")
        ):
            new_line += 1
    return changed


class MutationTestingService:
    """Executes real AST-based mutation testing inside an isolated sandbox."""

    def __init__(
        self,
        settings: Settings | None = None,
        sandbox: SandboxRunnerProtocol | None = None,
        repo_service: RepoIngestionService | None = None,
    ) -> None:
        self._settings = settings or get_settings()
        self._sandbox = sandbox or DockerSandboxRunner(settings=self._settings)
        self._repo_service = repo_service or RepoIngestionService(settings=self._settings)

    def run_mutation_testing(
        self,
        db: Session,
        validation_run: ValidationRun,
        repository: Repository,
        implementation: ReferenceImplementation,
        max_mutants: int = 8,
    ) -> ValidationRun:
        if validation_run.overall_state != ValidationState.PASSED.value:
            raise TaskForgeError(
                "Mutation testing requires a PASSED validation run",
                status_code=409,
                code="validation_not_passed",
            )

        spec = get_starter_spec_by_owner_repo(repository.owner_name, repository.repo_name)
        base_cmd_str = (validation_run.feature_results or {}).get("command") or (
            spec.test_command if spec else "pytest"
        )
        command = validate_sandbox_command(base_cmd_str)
        image = self._resolve_mutation_image(repository, spec, command)
        feature_cmd = _build_targeted_feature_command(command, implementation.test_files or [])

        # Prepare a temporary workspace with the validated patches applied to extract mutants
        changed_lines_map = _extract_changed_lines_by_file(implementation.patch_diff)
        prioritized_files = sorted(
            implementation.changed_files or [],
            key=lambda p: (1 if p.endswith("__init__.py") else 0, p),
        )
        prep_ws = self._repo_service.create_working_copy(repository)
        candidates: list[MutantCandidate] = []
        fallback_candidates: list[MutantCandidate] = []
        try:
            ok_i, _ = _apply_unified_diff_to_workspace(prep_ws, implementation.patch_diff)
            ok_t, _ = _apply_unified_diff_to_workspace(prep_ws, implementation.test_patch_diff)
            if not (ok_i and ok_t):
                raise TaskForgeError("Failed to apply patches for mutation generation", status_code=409)

            for rel in prioritized_files:
                target = (prep_ws / rel).resolve()
                if target.is_file():
                    src = target.read_text(encoding="utf-8", errors="replace")
                    all_in_file = generate_line_mutants(rel, src, max_mutants=max_mutants * 3)
                    added_lines = changed_lines_map.get(rel) or set()
                    in_diff = [m for m in all_in_file if m.line in added_lines]
                    outside_diff = [m for m in all_in_file if m.line not in added_lines]
                    candidates.extend(in_diff[: max_mutants - len(candidates)])
                    if not rel.endswith("__init__.py"):
                        fallback_candidates.extend(outside_diff)
                if len(candidates) >= max_mutants:
                    break
            if not candidates and fallback_candidates:
                candidates = fallback_candidates[:max_mutants]
        finally:
            self._repo_service.cleanup_working_copy(prep_ws)

        if not candidates:
            validation_run.mutation_results = {
                "ran": True,
                "total": 0,
                "killed": 0,
                "survived": 0,
                "score": None,
                "mutants": [],
                "note": "No eligible Python AST mutation sites found in changed files.",
            }
            db.commit()
            db.refresh(validation_run)
            return validation_run

        killed = 0
        survived = 0
        mutant_records: list[dict] = []

        for mutant in candidates:
            ws = self._repo_service.create_working_copy(repository)
            try:
                _apply_unified_diff_to_workspace(ws, implementation.patch_diff)
                _apply_unified_diff_to_workspace(ws, implementation.test_patch_diff)
                (ws / mutant.file_path).write_text(mutant.mutated_source, encoding="utf-8")

                res = self._sandbox.run_in_sandbox(ws, feature_cmd, image=image, timeout_seconds=30)
                if not res.executed:
                    # Never fabricate a mutation score if sandbox could not run!
                    validation_run.mutation_results = None
                    db.commit()
                    db.refresh(validation_run)
                    raise TaskForgeError(
                        res.blocked_reason or "Sandbox unavailable for mutation testing",
                        status_code=503,
                        code="mutation_sandbox_blocked",
                    )

                is_killed = res.exit_code != 0
                if is_killed:
                    killed += 1
                else:
                    survived += 1

                mutant_records.append(
                    {
                        "file_path": mutant.file_path,
                        "line": mutant.line,
                        "description": mutant.description,
                        "status": "killed" if is_killed else "survived",
                        "exit_code": res.exit_code,
                    }
                )
            finally:
                self._repo_service.cleanup_working_copy(ws)

        total = killed + survived
        score = round((killed / total) * 100.0, 1) if total > 0 else None
        kill_rate = round(killed / total, 4) if total > 0 else None
        validation_run.mutation_results = {
            "ran": True,
            "mutants_tested": total,
            "total": total,
            "killed": killed,
            "survived": survived,
            "kill_rate": kill_rate,
            "score": score,
            "mutants": mutant_records,
        }
        db.commit()
        db.refresh(validation_run)
        return validation_run

    def _resolve_mutation_image(
        self,
        repository: Repository,
        spec: StarterRepoSpec | None,
        command: list[str],
    ) -> str:
        fallback = select_sandbox_image(command)
        target_sha = repository.baseline_commit_sha or repository.resolved_commit_sha
        if (
            spec is None
            or not target_sha
            or not isinstance(self._sandbox, DockerSandboxRunner)
            or not self._sandbox.is_docker_available()[0]
        ):
            return fallback

        docker_bin = shutil.which("docker") or "docker"
        image_tag = f"taskforge-mut-{spec.key}-{target_sha[:12]}"
        inspect_proc = subprocess.run(
            [docker_bin, "image", "inspect", image_tag],
            capture_output=True,
            text=True,
            check=False,
        )
        if inspect_proc.returncode == 0:
            return image_tag

        dockerfile_text = render_starter_dockerfile(spec, target_sha, trailing_newline=True)
        with tempfile.TemporaryDirectory() as tmpdir:
            ctx = Path(tmpdir)
            (ctx / "Dockerfile").write_text(dockerfile_text, encoding="utf-8")
            build_proc = subprocess.run(
                [docker_bin, "build", "-t", image_tag, str(ctx)],
                capture_output=True,
                text=True,
                timeout=300,
                check=False,
            )
            if build_proc.returncode == 0:
                return image_tag
        return fallback
