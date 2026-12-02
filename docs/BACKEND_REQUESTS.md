# Requested Backend Enhancements (Non-Blocking UI Degradations Active)

Per strict frontend-only scope, no backend files were modified during the frontend upgrade pass.
Below are backend API additions observed during OpenAPI inspection (`GET /openapi.json`) where the frontend currently degrades gracefully.

---

## 1. Session Refresh & `httpOnly` Cookie Auth (`POST /api/v1/auth/refresh`, `POST /api/v1/auth/logout`)

### Why Needed
- Currently `/api/v1/auth/login` and `/api/v1/auth/register` return a short-lived `HS256` bearer `access_token` (`HTTPBearer`) without a refresh endpoint or `httpOnly` cookie.
- Keeping access tokens strictly in JavaScript memory (rather than `localStorage`) protects against XSS token theft, but means browser page reloads require re-signing in until an `httpOnly` refresh cookie is supported.
- Additionally, ensure `SECRET_KEY` is persisted in `.env` across backend restarts so active tokens are not invalidated when Uvicorn restarts.

### Requested Contract
- `POST /api/v1/auth/login` & `POST /api/v1/auth/register`:
  - Set `Set-Cookie: tf_refresh=<opaque_token>; HttpOnly; SameSite=Lax; Path=/api/v1/auth` (plus `Secure` in production).
- `POST /api/v1/auth/refresh`:
  - Request: reads `tf_refresh` `httpOnly` cookie (empty JSON body).
  - Response `200 OK`: `AuthTokenResponse` (`{ access_token, token_type: "bearer", expires_in_minutes, user }`).
  - Response `401 Unauthorized`: `{ detail: "Session expired" }`.
- `POST /api/v1/auth/logout`:
  - Clears the `tf_refresh` cookie (`204 No Content`).

---

## 2. Extended Health Telemetry (`GET /api/v1/health`)

### Why Needed
- Currently `GET /api/v1/health` returns `{ status, app_name, environment, database_ok }`.
- Landing strip and workspace top bar avoid guessing `version` or sandbox/snapshot isolation state until confirmed by `/health`.

### Requested Response Schema Extension
```json
{
  "status": "ok",
  "app_name": "TaskForge AI",
  "environment": "development",
  "database_ok": true,
  "version": "0.1.0",
  "sandbox_isolation": "docker_non_root_net_none",
  "snapshot_mode_verified": true
}
```

---

## 3. Global Activity Feed & Multi-Resource SSE Stream (`GET /api/v1/events/activity`)

### Why Needed
- Currently SSE streaming exists per workflow (`GET /api/v1/workflows/{workflow_id}/events`).
- Overview Dashboard currently aggregates real timestamps from `/dashboard/summary`, `/repositories`, `/tasks`, `/workflows`, and `/exports`.

### Requested Contract
- `GET /api/v1/events/activity?limit=25` (plus optional `Accept: text/event-stream`):
  - Response `200 OK`:
```json
[
  {
    "id": "uuid",
    "type": "repository.cloned | analysis.completed | task.generated | validation.passed | validation.failed | export.created",
    "resource_id": "uuid",
    "title": "Human-readable event title",
    "status": "ready | PASSED | FAILED | validated",
    "timestamp": "2026-12-03T00:00:00Z"
  }
]
```
