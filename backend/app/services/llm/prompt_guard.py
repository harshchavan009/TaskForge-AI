import re

PROMPT_BOUNDARY_RE = re.compile(
    r"(<<<\s*(?:CODE|DIFF|TESTS?)_(?:START|END)\s*>>>|<\|im_(?:start|end)\|>)",
    re.IGNORECASE,
)

INJECTION_LINE_PATTERNS: tuple[re.Pattern[str], ...] = (
    re.compile(
        r"\b(?:ignore|disregard|forget|override)\s+(?:all\s+)?(?:previous|prior|above|system)\s+instructions?\b",
        re.IGNORECASE,
    ),
    re.compile(
        r"^\s*(?:#|//|/\*|\*)?\s*(?:system|developer|assistant)\s*:\s*.+$",
        re.IGNORECASE,
    ),
    re.compile(
        r"\b(?:reveal|exfiltrate|print|output)\b.{0,40}\b(?:secret_key|api[_ ]?key|token|password|env)\b",
        re.IGNORECASE,
    ),
)


def sanitize_untrusted_text(raw: str, max_chars: int = 4000) -> str:
    """Neutralize prompt-injection directives and spoofed boundaries inside untrusted repository text."""
    clipped = PROMPT_BOUNDARY_RE.sub("[BOUNDARY_STRIPPED]", (raw or "")[:max_chars])
    sanitized_lines: list[str] = []
    for line in clipped.splitlines():
        if any(pattern.search(line) for pattern in INJECTION_LINE_PATTERNS):
            sanitized_lines.append("# [UNTRUSTED_DIRECTIVE_NEUTRALIZED]")
        else:
            sanitized_lines.append(line)
    return "\n".join(sanitized_lines)
