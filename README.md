# TaskForge AI — Coding Task Factory (Track 1)

TaskForge AI is an isolated, reproducible benchmark engineering factory that converts allowlisted open-source repositories (`pallets/click`, `colinhacks/zod`, `open-source-parsers/jsoncpp`) at pinned release tags into validated **Harbor `0.25.x`** feature and behavior-change evaluation packages.

---

## Quick Verification & Prerequisites

Verified host/toolchain versions for local and Docker runs:

- **Docker Engine / OrbStack** with `docker buildx` (`>= 0.17`) and `docker compose` (`v2+` / `v5+`)
- **Harbor CLI**: `0.25.0` (`harbor --version`)
- **Git**: `>= 2.39` (`git --version`)
- **Python**: `3.12+` (backend virtualenv / container) and **Node.js**: `20+` (frontend)
- **LLM Provider**: OpenAI (`OPENAI_API_KEY`), Anthropic (`ANTHROPIC_API_KEY`), Gemini (`GEMINI_API_KEY`), **or** local OpenAI-compatible Ollama (`http://127.0.0.1:11434/v1` with `qwen2.5-coder:7b`)

> **Important Security & Execution Notice**: Untrusted code execution, baseline verification, Harbor validation, and mutation testing require Docker (`--network none`). Cloud web deployments without a Docker daemon (e.g., Render free tier) disable live sandbox execution and serve committed verified Harbor evidence (`artifacts/click_release/`) in showcase/inspection mode alongside static Tree-sitter analysis.

---

## Option 1: Clean-Clone Docker Compose Stack (Full System)

Follow these exact steps from a fresh clone:

```bash
git clone https://github.com/harshchavan009/TaskForge-AI.git
cd TaskForge-AI
cp .env.example .env
```

Edit `.env` to set:
- `SECRET_KEY` (at least 32 random characters; e.g., `openssl rand -hex 32`)
- At least one LLM provider key (`OPENAI_API_KEY`, `ANTHROPIC_API_KEY`, or `GEMINI_API_KEY`) — or for local Ollama set:
  ```dotenv
  LLM_DEFAULT_PROVIDER=openai
  LLM_DEFAULT_MODEL=qwen2.5-coder:7b
  OPENAI_API_KEY=ollama-local
  OPENAI_BASE_URL=http://host.docker.internal:11434/v1
  ```
- Optional signup control (disabled by default via `ALLOW_PUBLIC_SIGNUP=false`): set `BOOTSTRAP_ADMIN_EMAIL` and `BOOTSTRAP_ADMIN_PASSWORD` for initial admin provisioning, configure `SIGNUP_INVITE_CODE` / `SIGNUP_ALLOWLIST_EMAILS` for controlled registration, or create users as admin via `POST /api/v1/admin/users`.

Start PostgreSQL, Redis, FastAPI backend, RQ worker, and Vite/React frontend (`backend` runs `alembic upgrade head` automatically on startup):

```bash
docker compose up --build -d
```

Verify health and Docker/Harbor access inside the container:

```bash
curl -s http://localhost:8000/api/v1/health
docker compose exec backend harbor --version
docker compose exec backend docker version
```

Open **`http://localhost:5173`** in your browser.

---

## Option 2: Headless Pipeline (No Website Required)

Run the end-to-end Track 1 factory (release-tag clone -> baseline Docker check -> AST analysis -> 5-axis variation planning -> implementation + test authoring -> Harbor `nop`/`oracle` validation -> AST mutation testing -> Harbor bundle export) with a single CLI command inside Docker or locally:

### Inside Docker Compose

```bash
docker compose exec backend python -m taskforge run \
  --repo click \
  --commit 8.5.1 \
  --count 5 \
  --out /app/out/click_release \
  --strict-docker
```

### Local Backend Virtualenv

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
alembic upgrade head
python -m taskforge run --repo click --commit 8.5.1 --count 5 --out ../artifacts/click_release --strict-docker
```

Optional flags:
- `--no-mutation`: skip Docker AST mutation testing (enabled by default on final runs)
- `--plan-only`: plan and verify baseline + variation matrix without invoking implementation/Harbor
- `--source-override <path>`: use a local mirror for offline verification

---

## Real Verified Evidence Bundle (`artifacts/click_release/`)

Committed Harbor `0.25.0` artifacts and real container validation logs for **`pallets/click` release `8.5.1`** (`cf19179e8e2fd54c601378cec9e0d21bb12b6fb1`):

- **Baseline verification in Docker**: `2,434 passed, 0 failed, 24 skipped`
- **Harbor Validation (`harbor run -a nop` & `harbor run -a oracle`)**: **5 / 5 tasks** validated (`nop = 0.0`, `oracle = 1.0`, `0` lint findings, non-flaky across 2 oracle runs)
- **AST Mutation Testing (`--network none` Docker)**: **29 / 34 mutants killed (`85.3%`)** across all 5 packages (`100%`, `87.5%`, `100%`, `83.3%`, `57.1%`)
- **Declarations**: `33` `qwen2.5-coder:7b` calls (`112,355` tokens) and `7` documented `manual_fix` records (`automation_rate: 0.0`) inside [manifest.json](artifacts/click_release/manifest.json)

Every package under [artifacts/click_release/](artifacts/click_release) includes `instruction.md`, `task.toml`, `environment/Dockerfile`, `solution/patch.diff`, `solution/solve.sh`, `tests/feature.patch`, `tests/fail_to_pass.json`, `tests/pass_to_pass.json`, `evidence/harbor_nop.log`, `evidence/harbor_oracle.log`, `evidence/mutation.json`, and `evidence/upstream_check.json`.

---

## Controlled Registration & Execution Security Model

- **Hosted Cloud vs. Local Execution Architecture**:
  - **Vercel Static UI (`frontend/`)** serves the React SPA and proxies `/api/*` same-origin to the backend API so Safari/Chrome `SameSite=lax` `httpOnly` cookies remain first-party.
  - **Render Hosted Backend (`Dockerfile`)** runs FastAPI + Alembic migrations on ephemeral storage; because Render web services lack a Docker daemon, live Docker validation returns `BLOCKED` and the UI clearly displays **Showcase Mode (Read-Only Evidence)** hydrated from committed `artifacts/click_release/` data (never mocks).
  - **Local / Docker Compose Stack (`docker-compose.yml`)** runs PostgreSQL, Redis, FastAPI, RQ worker, and Vite with `/var/run/docker.sock` mounted for real isolated container builds, baseline tests, Harbor `0.25.0` `nop`/`oracle` validation, and AST mutation testing.
- **Closed-by-default public signup (`ALLOW_PUBLIC_SIGNUP=false`)**: Unauthenticated `POST /api/v1/auth/register` rejects open signups with `403 signup_disabled` unless a constant-time `SIGNUP_INVITE_CODE` is supplied or the email appears in `SIGNUP_ALLOWLIST_EMAILS`. Workspaces provision initial access via `BOOTSTRAP_ADMIN_EMAIL` + `BOOTSTRAP_ADMIN_PASSWORD` and `POST /api/v1/admin/users` (admin-only).
- **Sessions, CSRF, and Safari compatibility**: Passwords use **Argon2id**. Refresh tokens (`tf_refresh`) are `httpOnly`, `SameSite=lax`, and `Secure` (production) cookies proxied same-origin via Vite/Nginx/Vercel (`/api/(.*)`), single-use rotated, validated against allowed `Origin`/`Referer`, and revoked by `jti` on `/auth/logout` and `/auth/refresh`.
- **Rate limits & per-user quotas**: Separate sliding-window tiers limit auth endpoints (`AUTH_RATE_LIMIT_PER_MINUTE`), expensive generation/clone/Docker endpoints (`EXPENSIVE_RATE_LIMIT_PER_MINUTE`), and general API reads, alongside 24-hour per-user run (`DAILY_PIPELINE_RUN_QUOTA`) and token (`DAILY_LLM_TOKEN_QUOTA`) caps.

---

## Documentation

- [Technical Explanation & Architecture](docs/TECHNICAL_EXPLANATION.md)
- [5–7 Minute Demo Walkthrough Script](docs/DEMO_SCRIPT.md)
- [Harbor 0.25.x Notes](docs/HARBOR_NOTES.md)
- [Architecture Overview](docs/ARCHITECTURE.md)
- [Security Audit & Threat Model](docs/SECURITY_AUDIT.md)
