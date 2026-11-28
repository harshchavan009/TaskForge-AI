from difflib import SequenceMatcher
import re
import uuid

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.db.models.task import Task

TOKEN_RE = re.compile(r"[a-z0-9_]+")


def _tokenize(text: str) -> set[str]:
    return {t for t in TOKEN_RE.findall(text.lower()) if len(t) > 2}


def _extract_target_files(requirements: list[dict]) -> set[str]:
    return {
        str(item["target_file"]).strip()
        for item in requirements
        if isinstance(item, dict) and item.get("target_file")
    }


def run_duplicate_and_variation_check(
    db: Session,
    repository_id: uuid.UUID,
    title: str,
    problem_statement: str,
    requirements: list[dict],
    exclude_task_id: uuid.UUID | None = None,
) -> dict:
    """Compare a candidate task against existing tasks for semantic/file overlap."""
    existing_tasks = list(
        db.scalars(
            select(Task)
            .where(Task.repository_id == repository_id)
            .order_by(Task.created_at.desc())
        )
    )

    candidate_text = f"{title}\n{problem_statement}"
    candidate_tokens = _tokenize(candidate_text)
    candidate_files = _extract_target_files(requirements)

    similar_tasks: list[dict] = []
    max_similarity = 0.0

    for other in existing_tasks:
        if exclude_task_id and other.id == exclude_task_id:
            continue
        other_text = f"{other.title}\n{other.problem_statement}"
        other_tokens = _tokenize(other_text)
        other_files = _extract_target_files(other.requirements or [])

        union = candidate_tokens | other_tokens
        jaccard = (len(candidate_tokens & other_tokens) / len(union)) if union else 0.0
        seq_ratio = SequenceMatcher(None, title.lower(), other.title.lower()).ratio()
        overlapping_files = sorted(candidate_files & other_files)
        file_union = candidate_files | other_files
        file_overlap = (len(overlapping_files) / len(file_union)) if file_union else 0.0

        score = round(0.45 * jaccard + 0.35 * seq_ratio + 0.20 * file_overlap, 3)
        if score > max_similarity:
            max_similarity = score

        if score >= 0.35 or overlapping_files:
            similar_tasks.append(
                {
                    "task_id": str(other.id),
                    "title": other.title,
                    "status": other.status,
                    "similarity_score": score,
                    "overlapping_files": overlapping_files,
                }
            )

    similar_tasks.sort(key=lambda item: item["similarity_score"], reverse=True)
    is_duplicate = max_similarity >= 0.65

    variation_suggestions: list[str] = []
    if is_duplicate:
        variation_suggestions.append(
            "High textual or target-file overlap detected. Narrow requirements to an untested edge case or separate module."
        )
    elif similar_tasks:
        variation_suggestions.append(
            "Partial overlap found with existing task(s). Ensure acceptance criteria assert distinct behaviors."
        )
    else:
        variation_suggestions.append(
            "No overlapping tasks found in this repository. Task scope is distinct."
        )

    return {
        "checked_against_count": max(0, len(existing_tasks) - (1 if exclude_task_id else 0)),
        "is_potential_duplicate": is_duplicate,
        "max_similarity": round(max_similarity, 3),
        "similar_tasks": similar_tasks[:5],
        "variation_suggestions": variation_suggestions,
    }
