# TaskForge AI

> **From Real Codebases to Verified AI Engineering Benchmarks.**

TaskForge AI is an agentic software engineering task factory built for the **Innodata Frontier AI Hackathon 2026 (Coding Task Factory)**. Given a working public HTTPS GitHub repository, TaskForge AI captures an immutable snapshot at a pinned commit SHA, analyzes modules and APIs, discovers feature-development opportunities, synthesizes structured specifications, generates reference patches and feature tests in isolated working copies, executes real test validation inside an isolated Docker sandbox, and exports reproducible task packages through an isolated task-interface adapter.

## Architecture & Tech Stack

See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) for the full system diagram, database schema, and module breakdown.

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, TanStack Query, React Router, `react-diff-view`, Recharts, Lucide Icons
- **Backend:** Python, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, PostgreSQL, Redis + RQ, Server-Sent Events (SSE), `structlog`
- **Agents & Analysis:** LangGraph (`StateGraph`), provider-independent LLM adapter (`openai`, `anthropic`, `gemini` via `httpx`), GitPython, Python `ast`, `tree-sitter` (`python`, `javascript`, `typescript`)
- **Sandbox & Isolation:** Hardened Docker container runner (`--user 65534:65534`, `--network none`, `--read-only`, `--cap-drop ALL`, CPU/memory/PID limits, command allowlist)

## Agent Workflow

The LangGraph orchestrator (`backend/app/services/workflows/orchestrator.py`) runs an 8-stage stateful pipeline with bounded retries and real database-backed SSE streaming:

1. `analysis`: AST, Tree-sitter, and manifest inspection on the immutable snapshot.
2. `planning`: Discovers and scores grounded feature opportunities.
3. `generation`: Generates structured requirements, acceptance criteria, and duplicate/variation checks.
4. `implementation`: Produces reference implementation edits in an isolated temporary working copy.
5. `tests`: Authors feature tests targeting each acceptance criterion.
6. `review`: Runs Python AST syntax checks and static security pattern warnings.
7. `validation`: Executes baseline, pre-implementation fail-to-pass, feature, full regression, and optional AST mutation testing inside the isolated sandbox.
8. `export`: Validates package completeness through `TaskExportAdapter` and packages a SHA-256 verified ZIP archive.

## Setup & Environment Variables

1. Copy the template environment file:
   ```bash
   cp .env.example .env
   ```
2. Configure required variables in `.env`:
   - `SECRET_KEY`: Random hex secret (minimum 32 characters; must be changed when `APP_ENV=production`)
   - `DATABASE_URL`: PostgreSQL SQLAlchemy URL (`postgresql+psycopg://taskforge:taskforge@localhost:5432/taskforge`)
   - `REDIS_URL`: Redis connection URL (`redis://localhost:6379/0`)
   - `STORAGE_ROOT`: Directory for read-only `snapshots/`, temporary `workspaces/`, `logs/`, and `exports/`
   - `CORS_ORIGINS`: Comma-separated allowed frontend origins (e.g., `http://localhost:5173`)
   - `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`: Backend-only provider keys (never sent to frontend or exports)
   - `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`: Optional initial admin bootstrap on empty DB

## Running Backend & Frontend

### Docker Compose (Recommended)
```bash
docker compose up --build
```
Services exposed:
- Frontend: `http://localhost:5173`
- Backend API: `http://localhost:8000` (Health check: `GET /api/v1/health`)

### Local Development (Manual)
Backend:
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

Frontend:
```bash
cd frontend
npm install
npm run dev
```

## Task Generation, Validation, Benchmarking & Export

- **Generation & Review (`/app/tasks`):** Run opportunity discovery (`auto`, `llm`, or `static`), configure task constraints, edit requirements/acceptance criteria, check duplicates, and approve or reject tasks.
- **Reference Implementation (`/app/implementations`):** Run the Reference Implementation + Test Engineer agents (or apply isolated working-copy edits) and inspect unified/split diffs via `react-diff-view` alongside static review warnings.
- **Validation (`/app/validations`):** Executes 4 stages inside Docker (`PENDING`, `RUNNING`, `PASSED`, `FAILED`, `BLOCKED`, `INCOMPLETE`). Mutation testing is strictly optional (`POST /api/v1/validations/{id}/mutate`) and never displays a score unless real AST mutant runs completed.
- **Export (`/app/exports`):** Previews and validates completeness via `IsolatedOrganizerTaskAdapter`. Incomplete or unvalidated tasks are blocked with HTTP `422`. Valid packages stream as ZIP files with `X-Checksum-SHA256`.
- **Benchmarking (`/app/benchmarks`):** Evaluates candidate agents against validated tasks on unmodified starting commit SHAs and aggregates real leaderboard pass rates, durations, and failure categories.

## Running Tests & Generating a Sample Task Package

Run the full backend test suite (unit, integration, and negative tests):
```bash
cd backend
.venv/bin/pytest -v
```

Build and typecheck the frontend:
```bash
cd frontend
npm run build
```

Generate a sample verified task package (`samples/sample_task_package.zip` and `samples/sample_task_package/`):
```bash
backend/.venv/bin/python backend/scripts/generate_sample_package.py
```

Latest generated sample archive (`samples/sample_task_package.zip`):
- Task: `Add overdraft-protected apply_debit(balance, amount) to ledger.py`
- Starting commit SHA: `47cf846bd9270b15702cef96b693822c0b42fd58`
- Validation: `PASSED` (baseline 2 passed, pre-impl exit 2, feature 2 passed, regression 4 passed, AST mutation score `66.7%` with 2/3 killed)
- SHA-256: `bbad72ed36f3452358eaa4fa91f4951aa3efb6b85fbffe65e98dd738cce8e9aa`

## Security

See [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) for the complete security audit report (`pip-audit`, `npm audit`, static analysis, secret scanning, RBAC, path-traversal/zip-slip guards, and Docker sandbox hardening).

## Known Limitations

1. **Missing External Specification & Organizer Task Interface:** The external "TaskForge AI Complete Technical Product Specification" and the Innodata Frontier AI Hackathon 2026 official task interface schema were not supplied in the workspace. Export packaging uses an isolated, clearly marked placeholder adapter (`innodata-placeholder-adapter`, `UNVERIFIED_PLACEHOLDER_ORGANIZER_SCHEMA_NOT_SUPPLIED`) in [adapter.py](backend/app/services/export/adapter.py) rather than inventing an official schema.
2. **Local Host Tooling:** On the build machine used during development, `docker`, `psql`, and `redis-server` were not installed. Consequently:
   - Live Docker container execution returns `BLOCKED` on hosts without Docker (untrusted code is never run on the host in production routes).
   - Automated integration tests and `generate_sample_package.py` used SQLite + an explicit isolated-workspace subprocess test double (`_SimContainerRunner` / `IsolatedWorkspaceSubprocessRunner`) to verify validation, mutation, benchmark, and export logic. Live PostgreSQL, Redis, and Docker execution should be verified via `docker compose up --build` on a Docker-capable host.
3. **Language Scope of Static & Mutation Analyzers:** AST/Tree-sitter import and endpoint discovery targets Python, JavaScript, and TypeScript (`FastAPI`, `Flask`, `Express`, `Fastify`). AST mutation testing currently targets Python source files only.
4. **In-Memory Rate Limiter:** `RateLimitMiddleware` stores sliding-window counters per backend process; multi-worker deployments should back rate limiting with Redis.

## Contributors

See [CONTRIBUTORS.md](CONTRIBUTORS.md).

- **Harsh Chavan** ([@harshchavan009](https://github.com/harshchavan009))
- **Aayush Kumar** ([@aayush23206](https://github.com/aayush23206))
