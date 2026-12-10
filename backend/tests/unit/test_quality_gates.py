import uuid

from app.db.models.task import ReferenceImplementation, Task
from app.services.validation.mutation import generate_line_mutants
from app.services.validation.quality_gates import (
    QualityGateService,
    check_behavioral_uniqueness,
    check_feature_scope,
    check_hermetic_tests,
    check_instruction_test_alignment,
)


def test_hermetic_tests_block_network_and_credentials() -> None:
    ok, _ = check_hermetic_tests("def test_offline():\n    assert 1 + 1 == 2\n")
    assert ok is True

    bad_net, violations = check_hermetic_tests(
        'import requests\ndef test_net():\n    requests.get("https://api.example.com/v1")\n'
    )
    assert bad_net is False
    assert any(v["rule"] == "python_http_client" for v in violations)

    bad_cred, violations2 = check_hermetic_tests('import os\nKEY = os.environ["OPENAI_API_KEY"]\n')
    assert bad_cred is False
    assert any(v["rule"] == "external_credential_lookup" for v in violations2)


def test_feature_scope_rejects_bug_fixes() -> None:
    ok, _ = check_feature_scope(
        "Add strict delimiter parsing to envvar options",
        "Introduce an explicit envvar_delimiter configuration on Option.",
        task_type="feature",
    )
    assert ok is True

    bad, msgs = check_feature_scope(
        "Fix bug when parsing empty envvar string",
        "Resolves crash regression in Option parsing.",
        task_type="feature",
    )
    assert bad is False
    assert "BUG_FIX_OUT_OF_SCOPE" in msgs[0]


def test_instruction_test_alignment_catches_undocumented_public_symbol() -> None:
    impl = ReferenceImplementation(
        id=uuid.uuid4(),
        task_id=uuid.uuid4(),
        patch_diff="+def strict_split_tokens(value: str) -> list[str]:\n+    return value.split(',')\n",
        test_patch_diff="+def test_split():\n+    assert strict_split_tokens('a,b') == ['a', 'b']\n",
    )
    ok_missing, missing = check_instruction_test_alignment("Add token splitting helper to click.", impl)
    assert ok_missing is False
    assert missing == ["strict_split_tokens"]

    ok_present, missing2 = check_instruction_test_alignment(
        "Expose strict_split_tokens(value) to split comma-separated values.", impl
    )
    assert ok_present is True
    assert missing2 == []


def test_negative_duplicate_reworded_task_rejected_by_behavior_gate() -> None:
    repo_id = uuid.uuid4()
    sibling = Task(
        id=uuid.uuid4(),
        repository_id=repo_id,
        created_by_id=uuid.uuid4(),
        title="Support envvar_delimiter flag on Option",
        problem_statement="Allow overriding whitespace splitting for environment variables with a custom delimiter.",
        requirements=[
            {
                "id": "REQ-1",
                "description": "Add envvar_delimiter to Option and split values.",
                "target_file": "src/click/core.py",
            }
        ],
        acceptance_criteria=[{"id": "AC-1", "criterion": "envvar values split on custom delimiter"}],
        starting_commit_sha="a" * 40,
        task_type="feature",
    )
    reworded_candidate = Task(
        id=uuid.uuid4(),
        repository_id=repo_id,
        created_by_id=uuid.uuid4(),
        title="Rename envvar separator parameter in Option class",
        problem_statement="Permit custom separator splitting for environment variables instead of default whitespace in Option.",
        requirements=[
            {
                "id": "REQ-1",
                "description": "Configure envvar_delimiter on Option to split values.",
                "target_file": "src/click/core.py",
            }
        ],
        acceptance_criteria=[{"id": "AC-1", "criterion": "environment variable values split on custom delimiter"}],
        starting_commit_sha="a" * 40,
        task_type="feature",
    )

    unique_ok, conflicts = check_behavioral_uniqueness(reworded_candidate, [sibling])
    assert unique_ok is False
    assert len(conflicts) == 1
    assert "DUPLICATE_BEHAVIOR" in conflicts[0]["reason"]


def test_quality_gate_service_and_multilang_mutants() -> None:
    report = QualityGateService().evaluate_task(
        task=Task(
            id=uuid.uuid4(),
            repository_id=uuid.uuid4(),
            created_by_id=uuid.uuid4(),
            title="Add strict_mode flag to schema validation",
            problem_statement="Support strict_mode option returning validation errors on unknown keys.",
            requirements=[
                {"id": "REQ-1", "description": "Support strict_mode on object schemas.", "target_file": "src/types.ts"}
            ],
            acceptance_criteria=[{"id": "AC-1", "criterion": "Unknown keys fail when strict_mode is enabled."}],
            starting_commit_sha="a" * 40,
            task_type="behavior_change",
        ),
        siblings=[],
        instruction_text="Add strict_mode flag to object schemas.",
        implementation=None,
    )
    assert report.passed is True

    ts_mutants = generate_line_mutants(
        "src/types.ts",
        "export function check(a: number, b: number) {\n  if (a === b) return true;\n  return a + b > 0;\n}\n",
    )
    cpp_mutants = generate_line_mutants(
        "src/lib_json/json_value.cpp",
        "bool Value::isValid(int a, int b) {\n  return (a == b) ? true : false;\n}\n",
    )
    assert len(ts_mutants) >= 1
    assert len(cpp_mutants) >= 1
