# TaskForge AI

> **From Real Codebases to Verified AI Engineering Benchmarks.**

**Live Application:** [https://task-forge-ai-nine.vercel.app](https://task-forge-ai-nine.vercel.app)  
**Backend API Health:** [https://taskforge-ai-y5qd.onrender.com/api/v1/health](https://taskforge-ai-y5qd.onrender.com/api/v1/health)

TaskForge AI is an agentic software engineering task factory built for the **Innodata Frontier AI Hackathon 2026 (Coding Task Factory)**. Given a public HTTPS GitHub repository, TaskForge AI clones an immutable snapshot pinned to an exact 40-character commit SHA, indexes modules and APIs with AST and Tree-sitter parsers, discovers grounded feature opportunities, synthesizes structured specifications and duplicate checks, applies reference patches and feature tests inside disposable working copies, executes four-phase validation inside an isolated Docker sandbox, and seals reproducible benchmark bundles through a swappable export adapter.

---

## Visual Showcase

### Interactive 3D Hero (`Foundry Deep` Dark & `Ivory and Bronze` Light)

| Dark Mode (`Foundry Deep`) | Light Mode (`Ivory and Bronze`) |
|---|---|
| ![TaskForge AI Landing Dark](docs/screenshots/landing-dark.png) | ![TaskForge AI Landing Light](docs/screenshots/landing-light.png) |

### Full-Height Workspace Authentication & Live System Readiness

| Split-Screen Auth & 3D Studio | Workspace Overview & System Readiness |
|---|---|
| ![TaskForge AI Login Split View](docs/screenshots/login-studio.png) | ![TaskForge AI Overview Dark](docs/screenshots/overview-dark.png) |

### Repository Intelligence, Task Studio & Pipeline Orchestration

| Code Explorer (AST & Language Breakdown) | Task Studio (Grounded Specs & Deduplication) |
|---|---|
| ![Code Explorer](docs/screenshots/code-explorer.png) | ![Task Studio](docs/screenshots/task-studio.png) |

| Workflow Studio (Stage Rail & Actionable Guidance) | Validation Center (Sandbox Availability Gating) |
|---|---|
| ![Workflow Studio](docs/screenshots/workflow-studio.png) | ![Validation Center](docs/screenshots/validation-gating.png) |

### Export Center & Light Workspace Mode

| Export Center (Artifact Readiness & SHA-256 Bundles) | Light Mode Workspace Overview |
|---|---|
| ![Export Center](docs/screenshots/export-center.png) | ![TaskForge AI Overview Light](docs/screenshots/overview-light.png) |

---

## System Architecture

TaskForge AI runs as a unified full-stack application served through a single domain (`https://task-forge-ai-nine.vercel.app`), rewriting `/api/*` requests to the containerized FastAPI backend while serving the static Vite/React bundle and SPA routes globally from Vercel Edge.

```mermaid
flowchart LR
  User["Engineer Browser"] -->|HTTPS / Same-Origin| Vercel["Vercel Frontend\ntask-forge-ai-nine.vercel.app\n(React 18 + Three.js + Recharts)"]
  Vercel -->|"/api/* Reverse Proxy\n(httpOnly cookies + SSE)"| Render["Render Web Service\ntaskforge-ai-y5qd.onrender.com\n(Nginx + Uvicorn FastAPI)"]

  subgraph Backend["FastAPI Core & Orchestration"]
    API["FastAPI API Layer\n(RBAC, Rate Limit, Security Headers)"]
    LG["LangGraph 8-Stage Orchestrator\n(analysis -> export)"]
    LLM["Provider Adapter\n(OpenAI / Anthropic / Gemini)"]
    AST["Static Indexer\n(Python AST + Tree-sitter)"]
  end

  subgraph Persistence["Storage & Isolation"]
    DB[("PostgreSQL / SQLite\n11 Alembic Tables")]
    Queue[("Redis + RQ\nAsync Workers / Inline")]
    Store["Storage Root\n(Read-Only Snapshots,\nTemp Workspaces, ZIPs)"]
    Docker["Hardened Docker Sandbox\n--user 65534:65534\n--network none, --read-only"]
  end

  Render --> API
  API --> LG
  API --> DB
  API --> Queue
  LG --> AST
  LG --> LLM
  LG --> Store
  LG --> Docker
```

For database table schemas, service boundaries, and module contracts, see [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

---

## 8-Stage Agentic Pipeline

The LangGraph orchestrator (`backend/app/services/workflows/orchestrator.py`) executes an 8-stage stateful workflow with bounded retries, token usage logging, and real-time Server-Sent Events (SSE) progress streaming:

1. **`analysis`** — Runs Python AST, Tree-sitter, and manifest analysis against the read-only commit snapshot without executing untrusted code.
2. **`planning`** — Discovers and scores grounded feature-development opportunities referencing verified repository modules and endpoints.
3. **`generation`** — Synthesizes problem statements, structured requirements, acceptance criteria, and cosine/file-overlap duplicate checks.
4. **`implementation`** — Generates reference implementation diffs inside an isolated temporary working copy (or accepts deterministic manual edits).
5. **`tests`** — Authors feature tests targeting each acceptance criterion.
6. **`review`** — Performs syntax validation and static security pattern scanning (`eval`/`exec`, `shell=True`, hardcoded secrets).
7. **`validation`** — Executes four container-isolated verification phases:
   - **Baseline:** Tests pass on the clean starting commit.
   - **Pre-Implementation:** Feature tests fail cleanly before the patch (`fail-to-pass` signal proof).
   - **Post-Implementation:** Feature tests pass after applying the reference patch.
   - **Regression & Optional AST Mutation:** Full suite pass + optional mutant kill scoring.
8. **`export`** — Validates completeness through `TaskExportAdapter`, scrubs sensitive patterns, and seals a downloadable ZIP archive with `X-Checksum-SHA256`.

---

## Tech Stack

| Layer | Technologies |
|---|---|
| **Frontend** | React 18, TypeScript, Vite 6, Tailwind CSS, TanStack Query, React Router, Three.js / React Three Fiber, Recharts, `react-diff-view`, Lucide Icons |
| **Backend** | Python 3.12, FastAPI, Pydantic v2, SQLAlchemy 2.0, Alembic, PostgreSQL / SQLite, Redis + RQ, Server-Sent Events (SSE), `structlog` |
| **Agents & Static Analysis** | LangGraph (`StateGraph`), `httpx` multi-provider LLM client (OpenAI, Anthropic, Gemini), GitPython, Python `ast`, `tree-sitter` (Python, JS, TS) |
| **Security & Sandbox** | Argon2id password hashing, `HS256` JWT + `httpOnly` `SameSite=Lax` refresh cookies, hardened Docker runner (`65534:65534`, `--network none`, `--read-only`, `--cap-drop ALL`, PID/CPU/memory limits) |
| **Deployment** | Multi-stage root [Dockerfile](Dockerfile) (`node:20-alpine` + `python:3.12-slim` + `nginx`), [render.yaml](render.yaml), and [frontend/vercel.json](frontend/vercel.json) |

---

## Deployment Architecture (Vercel + Render Single Link)

- **Unified Entry Point (`https://task-forge-ai-nine.vercel.app`)**:
  - [frontend/vercel.json](frontend/vercel.json) proxies `/api/(.*)` to `https://taskforge-ai-y5qd.onrender.com/api/$1` and rewrites application routes (`/(.*)`) to `/index.html`.
  - Every API request, `httpOnly` cookie refresh (`/api/v1/auth/refresh`), SSE log stream, and ZIP export stays same-origin on Vercel, keeping strict `connect-src 'self'` CSP intact with zero third-party cookie or CORS conflicts.
- **Containerized Backend (`https://taskforge-ai-y5qd.onrender.com`)**:
  - Built from the root multi-stage [Dockerfile](Dockerfile) + [deploy/nginx.conf.template](deploy/nginx.conf.template) + [deploy/start.sh](deploy/start.sh).
  - Automatically runs `alembic upgrade head`, persists a random JWT signing secret under `STORAGE_ROOT` if not supplied, defaults to SQLite + inline queue when external Postgres/Redis env vars are omitted, and launches Uvicorn behind Nginx on `$PORT`.

---

## Local Development Setup

### 1. Environment Variables

```bash
cp .env.example .env
```

Configure in `.env`:
- `SECRET_KEY`: Random 32+ character string (required in production)
- `DATABASE_URL`: PostgreSQL URL (`postgresql+psycopg://taskforge:taskforge@localhost:5432/taskforge`) or SQLite for local dev
- `REDIS_URL` / `USE_INLINE_QUEUE`: Redis URL or `USE_INLINE_QUEUE=true` for inline background execution
- `STORAGE_ROOT`: Workspace path for immutable `snapshots/`, disposable `workspaces/`, `logs/`, and `exports/`
- `CORS_ORIGINS`: Allowed origins (e.g. `http://localhost:5173`)
- `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, `GEMINI_API_KEY`: Optional server-side model keys for automated LLM generation
- `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`: Optional initial admin account seed on an empty database

### 2. Docker Compose (Full Stack + Postgres + Redis)

```bash
docker compose up --build
```

- Frontend: `http://localhost:5173`
- Backend API & OpenAPI: `http://localhost:8000` (`GET /api/v1/health`)

### 3. Manual Local Servers

**Backend:**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
uvicorn app.main:app --reload --port 8000
```

**Frontend:**
```bash
cd frontend
npm ci
VITE_API_PROXY_TARGET=http://127.0.0.1:8000 npm run dev
```

---

## Testing, Verification & Sample Package

### Backend Test Suite
```bash
cd backend
.venv/bin/pytest -v
```

### Frontend Build, Audit & QA
```bash
cd frontend
npm run build
npm audit --omit=dev
```
- **WCAG 2.1 AA Compliance**: `0` axe-core violations verified across Dark (`Foundry Deep`) and Light (`Ivory and Bronze`) views — full ratios in [docs/CONTRAST_REPORT.md](docs/CONTRAST_REPORT.md).
- **Web Vitals (Production Bundle)**: `LCP 2344 ms` (`< 2.5s`), `CLS 0.000383` (`< 0.05`), `0` console/page errors across `360px`–`1920px`.

### Generate a Verified Sample Task Package
```bash
backend/.venv/bin/python backend/scripts/generate_sample_package.py
```

Included sample artifact (`samples/sample_task_package.zip`):
- **Task:** `Add overdraft-protected apply_debit(balance, amount) to ledger.py`
- **Commit SHA:** `47cf846bd9270b15702cef96b693822c0b42fd58`
- **Validation:** `PASSED` (baseline 2 passed, pre-impl exit 2, feature 2 passed, regression 4 passed, AST mutation score `66.7%` with 2/3 killed)
- **SHA-256:** `bbad72ed36f3452358eaa4fa91f4951aa3efb6b85fbffe65e98dd738cce8e9aa`

---

## Documentation Index

| Document | Purpose |
|---|---|
| [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) | System diagram, 11-table database schema, and module layout |
| [docs/SECURITY_AUDIT.md](docs/SECURITY_AUDIT.md) | Threat model, RBAC, Docker hardening, zip-slip/URL guards, dependency audit |
| [docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) | Strict 1-to-1 mapping of every UI widget to live OpenAPI endpoints |
| [docs/FUNCTIONAL_AUDIT.md](docs/FUNCTIONAL_AUDIT.md) | Route, role-gate, keyboard shortcut, and readiness check matrix |
| [docs/CONTRAST_REPORT.md](docs/CONTRAST_REPORT.md) | Measured WCAG 2.1 AA contrast ratios for Dark and Light themes |
| [docs/BACKEND_REQUESTS.md](docs/BACKEND_REQUESTS.md) | Non-blocking backend schema enhancements (`GET /api/v1/providers`, etc.) |

---

## Known Limitations

1. **Placeholder Export Adapter:** Official organizer task interface schemas were not supplied; export packaging uses a swappable, clearly labeled adapter (`innodata-placeholder-adapter`, `UNVERIFIED_PLACEHOLDER_ORGANIZER_SCHEMA_NOT_SUPPLIED`) in [backend/app/services/export/adapter.py](backend/app/services/export/adapter.py).
2. **Docker Host Requirement for Live Sandbox Execution:** Untrusted candidate code never executes directly on the application host. Hosts without a running Docker daemon (such as Render's standard web container) automatically surface `Container Sandbox: Unavailable` in **System Readiness** and disable **Run Sandbox Validation** / **Execute Benchmark Run** cleanly with remediation instructions.
3. **LLM API Keys:** Automated task/patch generation requires `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY` on the backend host; when unconfigured, engineers can still author patches deterministically via **Manual Edit** in Implementation.
4. **Parser Language Coverage:** AST/Tree-sitter endpoint and graph extraction supports Python, JavaScript, and TypeScript (`FastAPI`, `Flask`, `Express`, `Fastify`); AST mutation testing targets Python source files.

---

## Contributors

See [CONTRIBUTORS.md](CONTRIBUTORS.md).

- **Harsh Chavan** — [@harshchavan009](https://github.com/harshchavan009)
- **Aayush Kumar** — [@aayush23206](https://github.com/aayush23206)
