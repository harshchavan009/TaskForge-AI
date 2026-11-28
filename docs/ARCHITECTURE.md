# TaskForge AI Architecture

## 1. System Overview

TaskForge AI is an agentic software engineering task factory that transforms public HTTPS GitHub repositories into verified, reproducible feature-development benchmark packages.

```
[React + TypeScript SPA]
        |  HTTPS / JSON + SSE
        v
[FastAPI Application (RBAC, Rate Limit, Security Headers)]
   |            |                    |
   v            v                    v
[PostgreSQL] [Redis + RQ]     [Storage Root]
(11 tables)  (async jobs)     (snapshots/, workspaces/, logs/, exports/)
                                     |
                                     v
                        [Isolated Docker Sandbox]
                 (non-root, --network none, read-only rootfs)
```

## 2. Modular Directory Layout

- `backend/app/core/`: Settings (`config.py`), structured JSON logging with secret redaction (`logging.py`), Argon2id + JWT + RBAC (`security.py`), HTTP security headers + rate limiting (`middleware.py`), sanitized domain exception handlers (`exceptions.py`).
- `backend/app/db/`: SQLAlchemy 2.0 base/session (`base.py`, `session.py`), normalized models (`models/user.py`, `models/repository.py`, `models/analysis.py`, `models/task.py`), and Alembic migrations (`backend/alembic/`).
- `backend/app/services/repo_service.py`: Strict `https://github.com/<owner>/<repo>` URL validation, GitPython clone with `GIT_TERMINAL_PROMPT=0`, 40-char commit SHA capture, read-only immutable snapshot storage (`snapshots/`), and disposable working copy management (`workspaces/`).
- `backend/app/services/analysis/`: Manifest inspection (`manifest_detector.py`), Python `ast` + Tree-sitter parsing for module import graphs, API endpoints, and test inventories (`code_inspector.py`), and orchestration (`analyzer.py`).
- `backend/app/services/llm/`: Provider-independent LLM adapter (`adapter.py`, `providers.py`) supporting OpenAI, Anthropic, and Gemini via `httpx` with structured Pydantic JSON schema enforcement, configurable timeouts, bounded retries (`<= 5`), and `llm_usage_logs` persistence.
- `backend/app/services/tasks/`: Grounded opportunity discovery (`opportunity_service.py`), task specification synthesis and approval workflow (`task_service.py`), and semantic/file-overlap duplicate detection (`duplicate_detector.py`).
- `backend/app/services/implementation/`: Isolated working-copy patch application and unified diff generation (`patch_utils.py`), Reference Implementation Agent (`implementer.py`), and Test Engineer Agent (`test_engineer.py`).
- `backend/app/services/validation/`: Command allowlist validator and hardened Docker runner (`sandbox.py`), 4-stage fail-to-pass + regression validation engine (`engine.py`), and Python AST mutation testing (`mutation.py`).
- `backend/app/services/workflows/`: 8-stage LangGraph stateful orchestrator (`orchestrator.py`) backing SSE live status and log streaming (`api/routes/workflows.py`).
- `backend/app/services/export/`: Swappable `TaskExportAdapter` interface with clearly marked placeholder adapter (`adapter.py`) and zip-slip-safe, secret-scrubbed ZIP packager (`packager.py`).
- `backend/app/services/benchmark/`: Isolated candidate-agent evaluation runner and leaderboard aggregation (`runner.py`).
- `frontend/src/`: React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router, `react-diff-view`, Recharts, Lucide Icons.

## 3. Data Model Summary

1. `users`: accounts, Argon2id password hashes, roles (`admin`, `engineer`, `viewer`).
2. `repositories`: canonical GitHub URL, requested ref, pinned `resolved_commit_sha`, internal `snapshot_key`, language counts, detected metadata.
3. `repo_analyses`: file tree, dependencies, frameworks, detected commands, module dependency graph, API endpoints, test inventory, architecture summary.
4. `task_opportunities`: scored candidate feature opportunities referencing real analyzed file paths.
5. `tasks`: problem statement, structured requirements, acceptance criteria, `starting_commit_sha`, review status, `duplicate_check`.
6. `workflow_runs`: LangGraph stage states, timestamps, retry counts, structured logs, aggregated `token_usage`.
7. `reference_implementations`: unified `patch_diff`, `test_patch_diff`, changed/test file lists, summary, static review warnings.
8. `validation_runs`: `overall_state` (`PENDING`, `RUNNING`, `PASSED`, `FAILED`, `BLOCKED`, `INCOMPLETE`), baseline/feature/regression stage results, optional `mutation_results`, exit code, duration, `raw_log_key`.
9. `task_exports`: adapter metadata, validation gate result, `missing_fields`, SHA-256 checksum, manifest, `archive_key`.
10. `benchmark_runs`: external agent/model evaluation outcome, pass/fail, duration, `failure_category`, execution log reference.
11. `llm_usage_logs`: per-invocation provider, model, prompt/completion/total tokens, latency, success, error code.

## 4. LangGraph Pipeline Stages

1. `analysis`: runs AST + Tree-sitter + manifest analysis on immutable snapshot.
2. `planning`: selects or discovers scored feature opportunities.
3. `generation`: synthesizes structured requirements, acceptance criteria, and duplicate checks.
4. `implementation`: generates reference implementation patch in an isolated working copy.
5. `tests`: authors/verifies feature tests targeting acceptance criteria.
6. `review`: runs static Python AST syntax and security pattern scans.
7. `validation`: executes baseline, pre-impl fail-to-pass, feature, regression, and optional AST mutation runs inside the sandbox.
8. `export`: validates package completeness via `TaskExportAdapter` and writes a SHA-256 verified ZIP archive.
