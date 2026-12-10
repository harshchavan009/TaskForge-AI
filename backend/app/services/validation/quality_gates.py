import re
from dataclasses import dataclass, field
from difflib import SequenceMatcher

from app.db.models.task import ReferenceImplementation, Task
from app.services.tasks.duplicate_detector import _tokenize

NETWORK_FORBIDDEN_PATTERNS: list[tuple[str, re.Pattern[str]]] = [
    (
        "python_http_client",
        re.compile(
            r"\b(requests|httpx|aiohttp|urllib\.request|urllib3)\s*\.\s*(get|post|put|delete|request|urlopen)\b"
        ),
    ),
    ("js_network_client", re.compile(r"\b(fetch|axios\.(get|post|request)|node-fetch)\s*\(")),
    ("external_url_literal", re.compile(r"https?://(?!localhost\b|127\.0\.0\.1\b|0\.0\.0\.0\b)[A-Za-z0-9._-]+")),
    ("raw_socket_connect", re.compile(r"\.connect\s*\(\s*\(")),
    ("shell_network_tool", re.compile(r"\b(curl|wget|nc|ncat)\s+")),
    (
        "external_credential_lookup",
        re.compile(r"(OPENAI_API_KEY|ANTHROPIC_API_KEY|GEMINI_API_KEY|AWS_SECRET_ACCESS_KEY|GITHUB_TOKEN)"),
    ),
]

BUGFIX_FRAMING_PATTERNS: list[re.Pattern[str]] = [
    re.compile(
        r"\b(fix(es|ed|ing)?\s+(a\s+)?(bug|crash|regression|defect|issue|exception|traceback|typo|broken))\b",
        re.IGNORECASE,
    ),
    re.compile(r"\b(bug[- ]?fix|hotfix|patch\s+bug|resolve\s+issue\s*#\d+)\b", re.IGNORECASE),
    re.compile(r"^(fix|repair|patch)\s+", re.IGNORECASE),
]

ADDED_PUBLIC_SYMBOL_PATTERNS: list[re.Pattern[str]] = [
    re.compile(r"^\+\s*(?:async\s+)?def\s+([A-Za-z][A-Za-z0-9_]{2,})\s*\(", re.MULTILINE),
    re.compile(r"^\+\s*class\s+([A-Za-z][A-Za-z0-9_]{2,})\b", re.MULTILINE),
    re.compile(
        r"^\+\s*export\s+(?:async\s+)?(?:function|const|class|type|interface)\s+([A-Za-z][A-Za-z0-9_]{2,})\b",
        re.MULTILINE,
    ),
]


@dataclass
class QualityGateReport:
    passed: bool
    hermetic_ok: bool
    hermetic_violations: list[dict] = field(default_factory=list)
    instruction_alignment_ok: bool = True
    unmentioned_symbols: list[str] = field(default_factory=list)
    scope_ok: bool = True
    scope_violations: list[str] = field(default_factory=list)
    behavioral_uniqueness_ok: bool = True
    similar_task_conflicts: list[dict] = field(default_factory=list)
    notes: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "passed": self.passed,
            "hermetic_ok": self.hermetic_ok,
            "hermetic_violations": self.hermetic_violations,
            "instruction_alignment_ok": self.instruction_alignment_ok,
            "unmentioned_symbols": self.unmentioned_symbols,
            "scope_ok": self.scope_ok,
            "scope_violations": self.scope_violations,
            "behavioral_uniqueness_ok": self.behavioral_uniqueness_ok,
            "similar_task_conflicts": self.similar_task_conflicts,
            "notes": self.notes,
        }


def check_hermetic_tests(test_diff_or_code: str) -> tuple[bool, list[dict]]:
    """Reject tests requiring outbound network access or external API credentials."""
    violations: list[dict] = []
    for name, pattern in NETWORK_FORBIDDEN_PATTERNS:
        match = pattern.search(test_diff_or_code or "")
        if match:
            violations.append(
                {
                    "rule": name,
                    "snippet": match.group(0)[:120],
                    "reason": "Tests must be hermetic and offline; network calls or real credentials are forbidden.",
                }
            )
    return len(violations) == 0, violations


def check_feature_scope(title: str, problem_statement: str, task_type: str = "feature") -> tuple[bool, list[str]]:
    """Ensure tasks are genuine feature-development or behavior-change requests, not bug-fix tasks."""
    violations: list[str] = []
    if task_type not in {"feature", "behavior_change"}:
        violations.append(f"Unsupported task_type '{task_type}'. Must be 'feature' or 'behavior_change'.")

    combined = f"{title.strip()}\n{problem_statement.strip()}"
    if any(p.search(title.strip()) for p in BUGFIX_FRAMING_PATTERNS) or any(
        p.search(combined) for p in BUGFIX_FRAMING_PATTERNS
    ):
        # Allow intentional behavior changes that mention replacing old behavior, reject bug-fix framing
        violations.append(
            "BUG_FIX_OUT_OF_SCOPE: Task frames a bug-fix or crash patch rather than feature development or change to existing behavior."
        )
    return len(violations) == 0, violations


def check_instruction_test_alignment(
    instruction_text: str,
    implementation: ReferenceImplementation | None,
) -> tuple[bool, list[str]]:
    """Verify public symbols added in reference solution and tested in feature tests are specified in instruction.md."""
    if implementation is None or not (implementation.patch_diff and implementation.test_patch_diff):
        return True, []

    instr_lower = instruction_text.lower()
    test_text = implementation.test_patch_diff
    public_symbols: set[str] = set()
    for pat in ADDED_PUBLIC_SYMBOL_PATTERNS:
        for sym in pat.findall(implementation.patch_diff):
            if not sym.startswith("_") and not sym.startswith("test_"):
                public_symbols.add(sym)

    # Only check public symbols that the feature test patch explicitly exercises
    exercised = [sym for sym in sorted(public_symbols) if re.search(rf"\b{re.escape(sym)}\b", test_text)]
    if not exercised:
        return True, []

    missing = [sym for sym in exercised if sym.lower() not in instr_lower]
    return len(missing) == 0, missing


def _behavior_signature(task: Task) -> tuple[set[str], set[str], str]:
    target_files = {
        str(req.get("target_file")).strip()
        for req in (task.requirements or [])
        if isinstance(req, dict) and req.get("target_file")
    }
    rule_text = " ".join(
        [
            task.problem_statement or "",
            " ".join((r.get("description", "") if isinstance(r, dict) else str(r)) for r in (task.requirements or [])),
            " ".join(
                (a.get("criterion", "") if isinstance(a, dict) else str(a)) for a in (task.acceptance_criteria or [])
            ),
        ]
    )
    return target_files, _tokenize(rule_text), task.task_type


def check_behavioral_uniqueness(
    candidate: Task,
    siblings: list[Task],
    *,
    similarity_threshold: float = 0.58,
) -> tuple[bool, list[dict]]:
    """Reject candidates that merely reword or rename a sibling task's behavior."""
    cand_files, cand_tokens, cand_type = _behavior_signature(candidate)
    conflicts: list[dict] = []

    for other in siblings:
        if other.id == candidate.id:
            continue
        oth_files, oth_tokens, oth_type = _behavior_signature(other)

        same_variation_key = bool(
            candidate.variation_key and other.variation_key and candidate.variation_key == other.variation_key
        )
        union_tok = cand_tokens | oth_tokens
        token_jaccard = (len(cand_tokens & oth_tokens) / len(union_tok)) if union_tok else 0.0
        file_union = cand_files | oth_files
        file_overlap = (len(cand_files & oth_files) / len(file_union)) if file_union else 0.0
        title_ratio = SequenceMatcher(None, candidate.title.lower(), other.title.lower()).ratio()

        # Strong penalty when two tasks hit the exact same target_files with the same behavior rules even after renaming
        behavior_score = round(0.55 * token_jaccard + 0.30 * file_overlap + 0.15 * title_ratio, 3)
        same_target_and_high_rules = bool(
            cand_files and cand_files == oth_files and token_jaccard >= 0.45 and cand_type == oth_type
        )

        if same_variation_key or behavior_score >= similarity_threshold or same_target_and_high_rules:
            conflicts.append(
                {
                    "sibling_task_id": str(other.id),
                    "sibling_title": other.title,
                    "behavior_score": behavior_score,
                    "token_jaccard": round(token_jaccard, 3),
                    "shared_files": sorted(cand_files & oth_files),
                    "reason": "DUPLICATE_BEHAVIOR: Substantively identical behavior/rules to sibling task.",
                }
            )

    return len(conflicts) == 0, conflicts


class QualityGateService:
    """Runs deterministic hermetic, alignment, scope, and behavioral uniqueness gates."""

    def evaluate_task(
        self,
        *,
        task: Task,
        siblings: list[Task],
        instruction_text: str,
        implementation: ReferenceImplementation | None = None,
    ) -> QualityGateReport:
        hermetic_ok, hermetic_violations = check_hermetic_tests(
            implementation.test_patch_diff if implementation else ""
        )
        scope_ok, scope_violations = check_feature_scope(task.title, task.problem_statement, task.task_type)
        align_ok, unmentioned = check_instruction_test_alignment(instruction_text, implementation)
        unique_ok, conflicts = check_behavioral_uniqueness(task, siblings)

        notes: list[str] = []
        if not hermetic_ok:
            notes.append("Hermetic test violation: remove network or external credential dependencies.")
        if not scope_ok:
            notes.extend(scope_violations)
        if not align_ok:
            notes.append(f"Instruction omits tested public symbol(s): {', '.join(unmentioned)}")
        if not unique_ok:
            notes.append("Candidate fails behavioral variation check against existing sibling tasks.")

        passed = hermetic_ok and scope_ok and align_ok and unique_ok
        return QualityGateReport(
            passed=passed,
            hermetic_ok=hermetic_ok,
            hermetic_violations=hermetic_violations,
            instruction_alignment_ok=align_ok,
            unmentioned_symbols=unmentioned,
            scope_ok=scope_ok,
            scope_violations=scope_violations,
            behavioral_uniqueness_ok=unique_ok,
            similar_task_conflicts=conflicts,
            notes=notes,
        )
