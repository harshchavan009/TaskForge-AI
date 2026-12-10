# TaskForge AI Security Audit & Threat Model

Generated from verified scans and automated security tests on branch `main`.

## 1. Dependency Vulnerability Scans

| Ecosystem | Command | Result |
| --- | --- | --- |
| Python backend | `cd backend && .venv/bin/pip-audit` | `No known vulnerabilities found` |
| Node.js frontend | `cd frontend && npm audit --audit-level=moderate` | `found 0 vulnerabilities` across dependencies |

## 2. Secrets & Repository Hygiene Scan

- **Tracked files (`git ls-files`)**: Verified zero `.env`, `.env.local`, `.pem`, or `.key` files are tracked; `.gitignore` ignores `.env`, `.env.*`, `*.pem`, `*.key`, `data/`, `storage/`, `workspaces/`, `snapshots/`, `exports/`, and SQLite files.
- **Built frontend bundle (`frontend/dist/`)**: Scanned built JS/CSS assets (`grep -rnE`) — **`DIST_CLEAN_NO_SECRETS`**.
- **Full Git commit history (`git log -p --all`)**: Scanned full diff history for OpenAI (`sk-`), Google (`AIza`), GitHub (`ghp_`), AWS (`AKIA`), and PEM private-key patterns. Only `backend/tests/unit/test_export_adapter.py` (commit `07a0cb4a77`) matched synthetic test fixture strings used to verify `scrub_secrets_from_text()` redaction; zero real secrets exist in history or working tree.

## 3. Authentication, Sessions, Signup & Access Control

- **Password hashing**: Argon2id (`argon2.PasswordHasher(time_cost=2, memory_cost=65536, parallelism=2)`).
- **Cookies & Safari compatibility**: Refresh cookie `tf_refresh` sets `httpOnly=True`, `SameSite=lax`, `Secure=(APP_ENV=="production")`, `path="/api/v1/auth"`. Production Vercel rewrites (`/api/(.*)` -> Render backend) and local Vite/Nginx proxies keep frontend and API same-origin so Safari preserves `httpOnly` `SameSite=lax` cookies without cross-site tracking blocks.
- **CSRF & token revocation**: Cookie-authenticated `/api/v1/auth/refresh` and `/api/v1/auth/logout` validate `Origin`/`Referer` against `CORS_ORIGINS` and request host (`403 csrf_origin_blocked` on cross-site origins). Both `/auth/logout` and refresh rotation call `revoke_token_jti(jti, exp)` to block replay of logged-out access or refresh tokens (`401`).
- **Controlled signup**: `ALLOW_PUBLIC_SIGNUP` defaults to `false` across `Settings`, `.env.example`, and `render.yaml`. Public registration requires either a valid constant-time `SIGNUP_INVITE_CODE` or inclusion in `SIGNUP_ALLOWLIST_EMAILS` (`403 signup_disabled` otherwise). Admins provision accounts via `POST /api/v1/admin/users`.
- **RBAC & IDOR**: All workspace/pipeline endpoints require `get_current_user`; mutations require `require_roles(ADMIN, ENGINEER)`; admin routes enforce `require_roles(ADMIN)` (`403` for non-admin); per-resource routes enforce `_authorize_repo_access(repo, current_user)` (`403` across users).
- **Rate limits & per-user quotas**: `RateLimitMiddleware` isolates `auth`, `expensive` (clones, generation, workflows, benchmarks, validation), and general `api` buckets, backed by 24h `enforce_user_quota()` caps (`DAILY_PIPELINE_RUN_QUOTA`, `DAILY_LLM_TOKEN_QUOTA`).

## 4. Input Validation, Execution Isolation & Prompt Injection

- **Input & archive safety**: Strict Pydantic validation; server-side `StarterRepoSpec` GitHub allowlist (`REPO_NOT_ALLOWLISTED` `422`); argument-list `subprocess` calls (zero `shell=True`); `safe_resolve_under()` and `validate_archive_member_path()` blocking path traversal and zip-slip (`400`); untrusted LLM outputs schema-validated before disk/DB use.
- **HTTP security headers**: `SecurityHeadersMiddleware` sets strict CSP (`frame-ancestors 'none'`), `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, and `Strict-Transport-Security` in `production`; OpenAPI docs are disabled and unhandled exceptions return generic `500` JSON without tracebacks in production.
- **Prompt injection guard**: `sanitize_untrusted_text()` strips spoofed code/diff boundaries and neutralizes override directives inside repository source/README/comments across `VariationMatrixPlanner`, `ImplementerAgent`, `TestEngineerAgent`, and `BenchmarkService`.
- **Container sandbox isolation**: `DockerSandboxRunner` executes untrusted code inside Docker with `--network none`, `--cap-drop ALL`, `--security-opt no-new-privileges:true`, `--cpus`, `--memory`, `--pids-limit 128`, `--user 65534:65534` (host bind-mount mode), read-only rootfs + `/tmp` `noexec,nosuid` tmpfs, and strict command timeouts; Harbor containers run with `network_mode = "no-network"`.

## 5. Threat Model & Explicit Residual Risks (What Is NOT Protected)

1. **Orchestrator Docker socket trust boundary**: In local Docker Compose deployments (`docker-compose.yml`), `backend` and `worker` mount `/var/run/docker.sock` to spawn sibling sandbox and Harbor containers. While sandboxed code itself never receives the Docker socket inside its container, an attacker who compromises the orchestrator backend process itself inherits Docker host privileges. Production multi-tenant hosting should delegate builds to an isolated rootless Docker daemon or ephemeral remote VM runner (or disable execution as Render does cleanly with `BLOCKED`).
2. **Container-internal UID inside `docker cp` mode**: When orchestrating from inside the Compose container, `_run_via_docker_cp` runs `docker create` without `--read-only`/`65534:65534` during the `docker cp` archive extraction phase; sandbox capability drops (`--cap-drop ALL`), `--no-new-privileges`, CPU/memory/PID limits, and `--network none` remain enforced.
3. **In-memory rate limiter & JTI revocation scope**: `RateLimitMiddleware` buckets and `_REVOKED_JTIS` live in single-process memory; multi-worker horizontal deployments should share Redis state for global rate limits and JWT revocation.
4. **Statistical nature of LLM prompt defenses**: `sanitize_untrusted_text()` removes explicit boundary-spoofing and known injection directives, and prompts segregate untrusted code blocks, but heuristic regex filtering cannot guarantee 100% immunity against novel obfuscated indirect prompt injections — therefore all LLM-emitted edits remain gated by path allowlists, static AST checks, and isolated non-network Docker tests.
