from pathlib import Path

import pytest

from app.core.exceptions import TaskForgeError
from app.services.implementation.patch_utils import (
    apply_edits_and_generate_diff,
    inspect_changes_for_warnings,
    validate_working_file_path,
)


def test_validate_working_file_path_blocks_git_and_traversal(tmp_path: Path) -> None:
    with pytest.raises(TaskForgeError):
        validate_working_file_path(tmp_path, ".git/HEAD")
    with pytest.raises(TaskForgeError):
        validate_working_file_path(tmp_path, "../../etc/passwd")

    resolved = validate_working_file_path(tmp_path, "src/app.py")
    assert resolved == (tmp_path / "src" / "app.py").resolve()


def test_apply_edits_unified_diff_and_warning_scanner(tmp_path: Path) -> None:
    (tmp_path / "calc.py").write_text("def add(a: int, b: int) -> int:\n    return a + b\n", encoding="utf-8")

    diff_text, changed = apply_edits_and_generate_diff(
        tmp_path,
        [
            ("calc.py", "def add(a: int, b: int) -> int:\n    return eval('a + b')\n"),
        ],
    )
    assert changed == ["calc.py"]
    assert "--- a/calc.py" in diff_text
    assert "+++ b/calc.py" in diff_text
    assert "+    return eval('a + b')" in diff_text

    test_diff, test_files = apply_edits_and_generate_diff(
        tmp_path,
        [
            ("tests/test_calc.py", "def test_stub():\n    pass\n"),
        ],
    )
    assert test_files == ["tests/test_calc.py"]
    assert "--- /dev/null" in test_diff

    warnings = inspect_changes_for_warnings(
        working_root=tmp_path,
        changed_files=changed,
        test_files=test_files,
        patch_diff=diff_text,
        test_patch_diff=test_diff,
    )
    codes = {w["code"] for w in warnings}
    assert "unsafe_eval" in codes
    assert "test_missing_assertions" in codes
