import ast
import difflib
from pathlib import Path
import re

from app.core.exceptions import TaskForgeError
from app.services.repo_service import safe_resolve_under

DANGEROUS_PATTERNS: list[tuple[re.Pattern[str], str, str]] = [
    (re.compile(r"\beval\s*\("), "unsafe_eval", "Avoid dynamic eval() in reference implementation."),
    (re.compile(r"\bexec\s*\("), "unsafe_exec", "Avoid dynamic exec() in reference implementation."),
    (re.compile(r"shell\s*=\s*True"), "shell_injection_risk", "Subprocess call with shell=True detected."),
    (re.compile(r"\bos\.system\s*\("), "os_system_call", "Direct os.system() invocation detected."),
    (
        re.compile(r"(?:api_key|secret_key|password)\s*=\s*['\"][^'\"]{8,}['\"]", re.IGNORECASE),
        "hardcoded_secret",
        "Potential hardcoded credential literal detected in patch.",
    ),
]


def validate_working_file_path(working_root: Path, rel_path: str) -> Path:
    """Validate a relative path inside working_root, forbidding .git edits and traversal."""
    cleaned = rel_path.strip().lstrip("/")
    if not cleaned or cleaned.startswith(".git/") or cleaned == ".git" or "/.git/" in cleaned:
        raise TaskForgeError(f"Unsafe or forbidden file path: {rel_path}", status_code=400, code="unsafe_file_path")
    return safe_resolve_under(working_root, cleaned)


def apply_edits_and_generate_diff(working_root: Path, edits: list[tuple[str, str]]) -> tuple[str, list[str]]:
    """Apply file edits in an isolated working copy and produce a real unified diff."""
    diff_chunks: list[str] = []
    changed_files: list[str] = []

    for raw_path, new_content in edits:
        cleaned_rel = raw_path.strip().lstrip("/")
        target = validate_working_file_path(working_root, cleaned_rel)
        existed = target.exists()
        old_lines: list[str] = []
        if existed:
            if target.is_symlink():
                raise TaskForgeError(f"Refusing to modify symlink: {cleaned_rel}", status_code=400)
            old_lines = target.read_text(encoding="utf-8", errors="replace").splitlines(keepends=True)

        target.parent.mkdir(parents=True, exist_ok=True)
        normalized_new = new_content if new_content.endswith("\n") or new_content == "" else f"{new_content}\n"
        target.write_text(normalized_new, encoding="utf-8")
        new_lines = normalized_new.splitlines(keepends=True)

        from_file = f"a/{cleaned_rel}" if existed else "/dev/null"
        to_file = f"b/{cleaned_rel}"
        unified = list(
            difflib.unified_diff(
                old_lines,
                new_lines,
                fromfile=from_file,
                tofile=to_file,
                n=3,
            )
        )
        if unified:
            extra_header = "" if existed else "new file mode 100644\n"
            diff_header = f"diff --git a/{cleaned_rel} b/{cleaned_rel}\n{extra_header}"
            diff_chunks.append(diff_header + "".join(unified))
            changed_files.append(cleaned_rel)

    return "\n".join(diff_chunks), changed_files


def inspect_changes_for_warnings(
    working_root: Path,
    changed_files: list[str],
    test_files: list[str],
    patch_diff: str,
    test_patch_diff: str,
) -> list[dict]:
    """Run static AST syntax and security checks on generated implementation and test files."""
    warnings: list[dict] = []

    if not patch_diff.strip():
        warnings.append(
            {
                "severity": "error",
                "code": "empty_implementation_diff",
                "file_path": None,
                "message": "Reference implementation produced an empty unified diff.",
            }
        )

    if not test_patch_diff.strip():
        warnings.append(
            {
                "severity": "warning",
                "code": "missing_feature_tests",
                "file_path": None,
                "message": "No new feature test diff was generated.",
            }
        )

    for rel in changed_files:
        if "test" in rel.lower():
            warnings.append(
                {
                    "severity": "warning",
                    "code": "impl_touches_test_file",
                    "file_path": rel,
                    "message": f"Implementation patch modifies test path {rel}; keep reference code and feature tests separated.",
                }
            )

    for rel in changed_files + test_files:
        target = validate_working_file_path(working_root, rel)
        if not target.is_file():
            continue
        text = target.read_text(encoding="utf-8", errors="replace")

        if rel.endswith(".py"):
            try:
                tree = ast.parse(text, filename=rel)
                if rel in test_files:
                    has_assert = any(isinstance(node, ast.Assert) for node in ast.walk(tree)) or "assert" in text
                    if not has_assert:
                        warnings.append(
                            {
                                "severity": "warning",
                                "code": "test_missing_assertions",
                                "file_path": rel,
                                "message": f"Test file {rel} contains no explicit assertions.",
                            }
                        )
            except SyntaxError as exc:
                warnings.append(
                    {
                        "severity": "error",
                        "code": "python_syntax_error",
                        "file_path": rel,
                        "message": f"SyntaxError in {rel} at line {exc.lineno}: {exc.msg}",
                    }
                )

        for pattern, code, msg in DANGEROUS_PATTERNS:
            if pattern.search(text):
                warnings.append(
                    {
                        "severity": "warning",
                        "code": code,
                        "file_path": rel,
                        "message": msg,
                    }
                )

    return warnings
