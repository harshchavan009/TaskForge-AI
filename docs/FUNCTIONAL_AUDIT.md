# TaskForge AI — Stage 7 Functional Completeness Audit

Comprehensive audit of every interactive route, workflow state, role guard, keyboard accessibility, and backend degradation path in the production frontend build.

---

## Route & Flow Verification Matrix

| Route | View | Auth / Role Gate | Interactive States & Safeguards |
|---|---|---|---|
| `/` | `MarketingPage` | Public | Vertically centered Hero CTA (`Open Workspace`), live `/api/v1/health` telemetry strip, 6-stage interactive Forge Line rail switcher synced with 3D WebGL (`ForgeLineCanvas`) / fallback schematic, accessible AST & Commit SVG diagrams, single primary CTA. |
| `/docs` | `DocsPage` | Public | Complete technical reference & architecture overview aligned with 42 OpenAPI endpoints. |
| `/privacy` | `PrivacyPage` | Public | Product privacy statement (`Effective Date: November 28, 2026`). |
| `/terms` | `TermsPage` | Public | Product terms & usage constraints. |
| `/login` | `LoginPage` | Public (redirects to `/app` if authenticated) | Tabbed Sign In / Create Account (`register` requires >= 10 char password), password visibility toggle (`aria-pressed`), full-height right architectural 3D showcase panel (`min-h-[600px]`), inline validation & error handling. |
| `/app` | `OverviewPage` | Authenticated | Global repository selector (`?repo=`), 4 real KPI metrics (sparklines only when `>= 2` data points), 6-step pipeline progress stepper, collapsible `SystemReadinessPanel`, consecutive-identical event grouping in `LiveActivityFeed`, validation duration bar chart, recent exports, single primary CTA. |
| `/app/repositories` | `RepositoriesPage` | Authenticated (`admin` / `engineer` mutate) | Public HTTPS GitHub clone form with inline URL format validation, SHA copy, language/framework chips (deduplicated case-insensitively), delete confirmation dialog (`ConfirmDialog`) naming the target repository. |
| `/app/explorer` / `/app/explorer/:id` | `ExplorerPage` | Authenticated | Re-run static analysis, sorted horizontal multi-color `Language Breakdown` bar chart + accessible data table, deduplicated frameworks, `test` command row (`"No test command detected"` when absent), interactive file tree + syntax viewer, interactive 3D module graph, searchable/sortable API endpoint & test inventories. |
| `/app/tasks` | `TaskStudioPage` | Authenticated (`admin` / `engineer` mutate) | Opportunity discovery, constraint configuration, duplicate draft title detection with confirmation dialog (`ConfirmDialog`), auto-growing multi-line textareas (`AutoResizeTextarea`) for problem statement, requirements, and acceptance criteria, similarity check, approve/reject audit flow, single primary CTA. |
| `/app/workflows` | `WorkflowStudioPage` | Authenticated (`admin` / `engineer` mutate) | Launch `auto`/`llm`/`static` pipeline runs, 8-stage progress rail (`4-col` even grid, single-line labels, top progress strip), structured error guidance card (`StructuredErrorCard`) with collapsible technical detail and `Manual Edit` link, live SSE streaming execution logs with pause/search/copy/download. |
| `/app/implementations` | `ImplementationPage` | Authenticated (`admin` / `engineer` mutate) | Automated implementation agent trigger OR deterministic `Manual Edit` authoring form, unified diff viewer with security scan warning cards (`review_warnings[]`). |
| `/app/validations` | `ValidationPage` | Authenticated (`admin` / `engineer` mutate) | Automated Docker sandbox gating (disables `"Run Sandbox Validation"` when `/health` reports `sandbox_available === false` with `"How to fix"` disclosure + `Recheck`), stage execution cards, mutation test trigger, duration chart, raw execution log viewer. |
| `/app/exports` | `ExportPage` | Authenticated (`admin` / `engineer` mutate) | Calm export schema adapter disclosure (`UNVERIFIED_PLACEHOLDER_ORGANIZER_SCHEMA_NOT_SUPPLIED`), artifact preview distinguishing `"Not generated yet"` (`size_bytes === 0`) from populated files, SHA-256 checksum copy, authenticated ZIP archive download. |
| `/app/benchmarks` | `BenchmarkPage` | Authenticated (`admin` / `engineer` mutate) | Sandbox availability gating on `"Execute Benchmark Run"`, LLM or manual candidate patch evaluation, real pass-rate chart & leaderboard table, raw execution log inspection. |
| `/app/settings` | `SettingsPage` | Authenticated (Admin panel requires `role === "admin"`) | Authenticated profile, Dark/Light/System theme toggle, Ambient 3D toggle, full `SystemReadinessPanel`, and admin-only team role management (`admin` / `engineer` / `viewer`). |
| `*` | `NotFoundPage` | Any | Clean 404 fallback with navigation back to Overview and Landing page. |

---

## Global Chrome & Keyboard Accessibility

- **Global Command Palette (`Cmd+K` / `Ctrl+K`)**: Jump to any route, switch workspace repository (`?repo=`), cycle theme (`Dark` / `Light` / `System`), toggle ambient backdrop, or trigger refresh with full `↑ / ↓ / Enter / Esc` navigation.
- **Keyboard Shortcuts Help (`?`)**: Pressing `?` anywhere outside text inputs or clicking the `?` header icon opens `KeyboardShortcutsModal` listing all workspace shortcuts.
- **Sticky Navigation**: `100vh` left sidebar scrolls nav internally while keeping account switcher and Sign out pinned cleanly at bottom across all viewports.
- **Timezone Consistency**: All timestamps use a single shared formatter displaying browser local time + short zone (`e.g. "3 Dec, 12:27 IST"`) with relative ticking updates and UTC ISO tooltip on hover.
- **Network Offline Banner**: Automatically surfaces an alert banner in the workspace chrome when `navigator.onLine` drops to `false`.
