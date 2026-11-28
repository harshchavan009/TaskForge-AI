import uuid

from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.config import Settings, get_settings
from app.core.exceptions import TaskForgeError
from app.core.logging import get_logger
from app.db.models.analysis import RepoAnalysis, TaskOpportunity
from app.db.models.repository import Repository
from app.schemas.llm import LLMMessage, LLMProvider, LLMRequest
from app.schemas.task import OpportunityDiscoverRequest
from app.services.analysis.analyzer import get_latest_analysis
from app.services.llm.adapter import LLMProviderError, ProviderIndependentLLMAdapter

logger = get_logger("taskforge.opportunities")


class _LLMOpportunityItem(BaseModel):
    title: str = Field(min_length=5, max_length=255)
    rationale: str = Field(min_length=10, max_length=2000)
    target_files: list[str] = Field(min_length=1, max_length=8)
    score: float = Field(ge=0.0, le=10.0)
    category: str = Field(min_length=2, max_length=64)


class _LLMOpportunityList(BaseModel):
    opportunities: list[_LLMOpportunityItem] = Field(min_length=1, max_length=12)


def has_provider_key(settings: Settings, provider: LLMProvider) -> bool:
    if provider == LLMProvider.OPENAI:
        return bool(settings.openai_api_key.strip())
    if provider == LLMProvider.ANTHROPIC:
        return bool(settings.anthropic_api_key.strip())
    if provider == LLMProvider.GEMINI:
        return bool(settings.gemini_api_key.strip())
    return False


def discover_opportunities(
    db: Session,
    repository: Repository,
    payload: OpportunityDiscoverRequest,
    llm_adapter: ProviderIndependentLLMAdapter | None = None,
    workflow_run_id: uuid.UUID | None = None,
) -> list[TaskOpportunity]:
    """Discover scored feature opportunities grounded in real static analysis records."""
    analysis = get_latest_analysis(db, repository.id)
    settings = get_settings()
    provider = LLMProvider(payload.provider or settings.llm_default_provider)
    has_override = bool(llm_adapter and getattr(llm_adapter, "_custom_transport_override", False))
    key_available = has_provider_key(settings, provider) or has_override

    if payload.mode == "llm" and not key_available:
        raise TaskForgeError(
            f"API key for provider '{provider.value}' is not configured in backend environment",
            status_code=400,
            code="missing_llm_api_key",
        )

    use_llm = payload.mode == "llm" or (payload.mode == "auto" and key_available)
    valid_paths = {n["path"] for n in (analysis.module_graph or {}).get("nodes", []) if "path" in n}

    candidates: list[dict]
    source_mode: str

    if use_llm:
        adapter = llm_adapter or ProviderIndependentLLMAdapter(settings=settings)
        candidates = _discover_via_llm(
            adapter=adapter,
            db=db,
            repository=repository,
            analysis=analysis,
            provider=provider,
            model=payload.model,
            max_opportunities=payload.max_opportunities,
            valid_paths=valid_paths,
            workflow_run_id=workflow_run_id,
        )
        source_mode = f"llm:{provider.value}"
    else:
        candidates = _discover_via_static_signals(
            analysis=analysis,
            max_opportunities=payload.max_opportunities,
        )
        source_mode = "static_analysis"

    created: list[TaskOpportunity] = []
    for item in candidates:
        opp = TaskOpportunity(
            repository_id=repository.id,
            analysis_id=analysis.id,
            title=item["title"][:255],
            rationale=item["rationale"],
            target_files=item["target_files"],
            score=round(float(item["score"]), 2),
            category=item["category"][:64],
            constraints_json={"generation_source": source_mode},
            status="discovered",
        )
        db.add(opp)
        created.append(opp)

    db.commit()
    for opp in created:
        db.refresh(opp)
    logger.info("opportunities_discovered", repository_id=str(repository.id), count=len(created), mode=source_mode)
    return created


def list_opportunities(db: Session, repository_id: uuid.UUID) -> list[TaskOpportunity]:
    return list(
        db.scalars(
            select(TaskOpportunity)
            .where(TaskOpportunity.repository_id == repository_id)
            .order_by(TaskOpportunity.score.desc(), TaskOpportunity.created_at.desc())
        )
    )


def _discover_via_llm(
    adapter: ProviderIndependentLLMAdapter,
    db: Session,
    repository: Repository,
    analysis: RepoAnalysis,
    provider: LLMProvider,
    model: str | None,
    max_opportunities: int,
    valid_paths: set[str],
    workflow_run_id: uuid.UUID | None = None,
) -> list[dict]:
    nodes = (analysis.module_graph or {}).get("nodes", [])[:40]
    endpoints = (analysis.api_endpoints or [])[:25]
    tests = (analysis.test_inventory or [])[:25]

    prompt = (
        f"Repository: {repository.owner_name}/{repository.repo_name} (commit {analysis.commit_sha[:12]})\n"
        f"Frameworks: {analysis.frameworks}\n"
        f"Architecture: {analysis.architecture_summary}\n"
        f"Modules: {[{'path': n['path'], 'symbols': n['symbol_count'], 'imports': n['imports_count']} for n in nodes]}\n"
        f"Endpoints: {endpoints}\n"
        f"Existing tests: {[t['file_path'] + ':' + t['test_name'] for t in tests]}\n\n"
        f"Propose up to {max_opportunities} realistic, testable feature-development engineering tasks "
        "grounded strictly in the module paths above. Only reference existing file paths in target_files."
    )
    req = LLMRequest(
        provider=provider,
        model=model,
        messages=[
            LLMMessage(
                role="system",
                content="You are a principal software architect proposing verifiable benchmark feature tasks.",
            ),
            LLMMessage(role="user", content=prompt),
        ],
        temperature=0.2,
    )
    try:
        parsed, _resp = adapter.complete_structured(
            req,
            _LLMOpportunityList,
            db=db,
            workflow_run_id=workflow_run_id,
        )
    except LLMProviderError as exc:
        raise TaskForgeError(exc.message, status_code=502, code="llm_discovery_failed") from exc

    results: list[dict] = []
    for item in parsed.opportunities[:max_opportunities]:
        filtered_files = [f for f in item.target_files if f in valid_paths]
        if not filtered_files and valid_paths:
            filtered_files = [sorted(valid_paths)[0]]
        results.append(
            {
                "title": item.title,
                "rationale": item.rationale,
                "target_files": filtered_files,
                "score": item.score,
                "category": item.category,
            }
        )
    return results


def _discover_via_static_signals(analysis: RepoAnalysis, max_opportunities: int) -> list[dict]:
    """Derive grounded feature opportunities strictly from AST/Tree-sitter structural signals."""
    nodes = (analysis.module_graph or {}).get("nodes", [])
    edges = (analysis.module_graph or {}).get("edges", [])
    endpoints = analysis.api_endpoints or []
    tests = analysis.test_inventory or []

    tested_targets = {
        edge["target"]
        for edge in edges
        if edge.get("is_internal") and ("test" in edge["source"].lower())
    }
    test_files = {t["file_path"] for t in tests}

    candidates: list[dict] = []

    # Signal 1: API endpoint modules needing pagination/filtering or input validation enhancements
    endpoint_files: dict[str, list[dict]] = {}
    for ep in endpoints:
        endpoint_files.setdefault(ep["file_path"], []).append(ep)

    for fpath, eps in endpoint_files.items():
        get_routes = [e["path"] for e in eps if e["method"] == "GET"]
        score = min(9.5, 7.2 + 0.4 * len(eps))
        candidates.append(
            {
                "title": f"Add structured query filtering and pagination to {fpath}",
                "rationale": (
                    f"Detected {len(eps)} HTTP endpoint(s) in {fpath} "
                    f"({', '.join(get_routes[:3]) or 'route handlers'}). Adding explicit limit/offset pagination "
                    "and validated query parameters improves contract safety and produces deterministic API tests."
                ),
                "target_files": [fpath],
                "score": score,
                "category": "api_feature",
            }
        )

    # Signal 2: Non-test source modules with symbols that lack direct test-file import edges
    non_test_nodes = [
        n
        for n in nodes
        if "test" not in n["path"].lower() and not n["path"].endswith("__init__.py")
    ]
    non_test_nodes.sort(key=lambda n: n.get("symbol_count", 0), reverse=True)

    for node in non_test_nodes:
        path = node["path"]
        if path in endpoint_files:
            continue
        is_tested = path in tested_targets
        sym_count = node.get("symbol_count", 0)
        score = 8.4 if not is_tested and sym_count >= 2 else 6.8
        coverage_note = (
            "No direct import from discovered test files was observed in the module dependency graph."
            if not is_tested
            else f"Module currently participates in {node.get('imports_count', 0)} import relationship(s)."
        )
        candidates.append(
            {
                "title": f"Extend {path} with batch execution and structured validation",
                "rationale": (
                    f"Static inspection found {sym_count} symbol(s) in {path} ({node.get('language', 'Source')}). "
                    f"{coverage_note} Extending this module with typed validation and dedicated regression tests "
                    "creates a self-contained, verifiable engineering task."
                ),
                "target_files": [path],
                "score": score,
                "category": "core_module",
            }
        )

    # Signal 3: Test suite expansion if repository has modules but sparse test files
    if non_test_nodes and len(test_files) < 2:
        anchor = non_test_nodes[0]["path"]
        candidates.append(
            {
                "title": f"Add error-recovery mode and contract tests around {anchor}",
                "rationale": (
                    f"Repository currently contains {len(test_files)} test file(s) and {len(non_test_nodes)} source module(s). "
                    f"Introducing an explicit failure-handling option with deterministic unit tests in {anchor} "
                    "strengthens benchmark observability."
                ),
                "target_files": [anchor],
                "score": 7.5,
                "category": "reliability",
            }
        )

    if not candidates:
        candidates.append(
            {
                "title": "Add repository health diagnostics and configuration validation",
                "rationale": (
                    f"Static analysis inspected {analysis.commit_sha[:12]} and found minimal modular entry points. "
                    "Adding a structured diagnostics helper and test suite establishes a verifiable baseline."
                ),
                "target_files": [n["path"] for n in nodes[:1]] or ["README.md"],
                "score": 6.0,
                "category": "foundation",
            }
        )

    candidates.sort(key=lambda c: c["score"], reverse=True)
    return candidates[:max_opportunities]
