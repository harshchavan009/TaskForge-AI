# TaskForge AI Security Audit Report

**Audit Date:** 2026-11-28  
**Scope:** Backend (`backend/app`, `backend/requirements.txt`, `backend/scripts`), Frontend (`frontend/src`, `frontend/package.json`), Infrastructure (`docker-compose.yml`, `.env.example`, `.gitignore`), Generated Sample Package (`samples/sample_task_package/`).

## 1. Dependency Vulnerability Scan

### Python (`pip-audit`)
- **Initial scan (`pip-audit -r backend/requirements.txt`):**
  - Found **2 advisories in 1 package**: `pytest 8.4.2` (`PYSEC-2026-1845`, fixed in `9.0.3`).
- **Remediation:**
  - Updated `backend/requirements.txt` to `pytest>=9.0.3,<10.0.0` and upgraded virtualenv to `pytest 9.2.0`.
- **Re-scan result:**
  - `No known vulnerabilities found` across all installed Python dependencies.

### Node.js (`npm audit`)
- **Scan (`cd frontend && npm audit`):**
  - Scanned 235 packages (60 prod, 176 dev, 53 optional).
  - Result: **`found 0 vulnerabilities`** (0 info, 0 low, 0 moderate, 0 high, 0 critical).

## 2. Static Unused Code & Hygiene Scan

- **Backend (`ruff check --select F401,F841,F811,E711,E712 app tests`):**
  - Initial scan flagged 2 unused imports (`pathlib.Path` in `app/services/validation/mutation.py` and `WorkflowStartRequest` in `tests/integration/test_workflows_api.py`).
  - Both removed; re-scan output: **`All checks passed!`**.
- **Frontend (`tsc` with `strict: true`, `noUnusedLocals: true`, `noUnusedParameters: true`):**
  - Build passed with **0 TypeScript errors**.

## 3. Secrets & Exposed Files Check

- Verified workspace root files: `.env` does not exist in workspace; only `.env.example` with empty placeholder keys is present.
- `.gitignore` excludes `.env`, `.env.*`, `*.pem`, `*.key`, `.venv/`, `node_modules/`, `data/`, `storage/`, `workspaces/`, `snapshots/`, `exports/`, and `*.db` / `*.sqlite*`.
- Grep scan for credential patterns (`sk-*`, `sk-ant-*`, `ghp_*`, `AIza*`) across `backend/app/` and `frontend/src/`: **`NO_SECRETS_FOUND`**.
- **Sample artifact path hygiene finding:**
  - During generation of `samples/sample_task_package/`, `pytest` loaded `langsmith` from `.venv` and emitted a deprecation warning containing a local host `.venv` path into `validation_evidence.json` and `logs/validation.log`.
  - Fixed by setting `PYTEST_DISABLE_PLUGIN_AUTOLOAD=1` in the sample harness runner (`backend/scripts/generate_sample_package.py`) and verified zero host user paths remain in `samples/sample_task_package/`.
- Note: No `.git` repository is initialized in `/Users/harsh/Desktop/Google Hack`, so no Git commit history exists to scan.

## 4. Application & Database Access Controls Verified

| Control Area | Verification Evidence |
| --- | --- |
| Password hashing | Argon2id (`argon2.PasswordHasher`) in `backend/app/core/security.py`; verified in `tests/unit/test_security.py`. |
| Auth & RBAC | All non-public endpoints require `get_current_user` (Bearer JWT); mutating endpoints enforce `require_roles(ADMIN, ENGINEER)`; `/api/v1/admin/*` enforces `ADMIN`; resource routes enforce `_authorize_repo_access(repo, current_user)` (owner or admin). Verified in `tests/integration/test_health_and_auth.py`. |
| HTTP security headers & CORS | `SecurityHeadersMiddleware` sets `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, `Content-Security-Policy`, and `Strict-Transport-Security` (in production). Strict `CORS_ORIGINS` allowlist. Verified in `test_health_and_auth.py`. |
| Rate limiting | Sliding-window rate limiting enabled in `RateLimitMiddleware` (`120/min` API, `20/min` auth). |
| Repo URL & Git ref validation | Strict `https://github.com/<owner>/<repo>` regex without `@`, `?`, `#`, spaces, or non-HTTPS schemes; rejects `-` flag injection and `..` in refs; `GIT_TERMINAL_PROMPT=0` blocks hanging credential prompts. Verified in `tests/unit/test_repo_validation.py`. |
| Path traversal & Zip-slip | `safe_resolve_under` and `validate_archive_member_path` block `..`, leading `/`, symlink modification, `.git/` writes, and depth overflow. Verified in `test_repo_validation.py`, `test_patch_utils.py`, and `test_export_adapter.py`. |
| Sandbox isolation | `validate_sandbox_command` restricts test commands to allowlisted runners without shell chaining; `DockerSandboxRunner` uses `--user 65534:65534`, `--network none`, `--read-only`, `--cap-drop ALL`, `--security-opt no-new-privileges:true`, CPU/memory/PID limits, and timeouts. When Docker is unavailable, validation stops as `BLOCKED` and never runs untrusted repository code on the host. Verified in `tests/unit/test_sandbox_command.py` and `tests/integration/test_validation_engine.py`. |
| Secret redaction | `structlog` processor redacts sensitive keys; `scrub_secrets_from_text` redacts API keys and tokens before writing export ZIPs. Verified in `tests/unit/test_export_adapter.py`. |
| Production debug hardening | `Settings.disallow_debug_in_production` and `validate_secret_key_in_production` reject `DEBUG=true` or default `SECRET_KEY` when `APP_ENV=production`; OpenAPI `/docs` and `/redoc` are disabled in production. |

## 5. Residual Risks & Operational Recommendations

1. **In-Memory Rate Limiter Scope:** `RateLimitMiddleware` currently tracks buckets per worker process; for multi-replica production deployments, move rate-limit counters to Redis.
2. **PostgreSQL Row-Level / Credential Least Privilege:** Ensure the production PostgreSQL role configured in `DATABASE_URL` has privileges scoped strictly to the `taskforge` database (non-superuser).
3. **Host Sandbox Requirement:** Production deployments must run with a hardened Docker daemon (or rootless Docker/gVisor runtime) so validation and benchmarking runs execute inside containers rather than returning `BLOCKED`.
