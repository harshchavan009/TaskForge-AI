# TaskForge AI — 6-Minute Track 1 Hackathon Walkthrough Script

**Target Duration:** 5 to 7 minutes (`6:00` pacing)  
**Environment:** Local macOS (Apple Silicon + OrbStack Docker Engine) or Linux VM with Docker socket mounted, `harbor==0.25.0`, and an active LLM backend (`OPENAI_API_KEY` / Ollama `qwen2.5-coder:7b`).

---

## 0:00 – 0:45 | Introduction & Track 1 Problem Fit (Landing Page `/`)
- **Action:** Show `/` in Dark Mode (`Graphite and Ember`) and point to the 9-stage pipeline rail (`01 Baseline` through `09 Export`).
- **Talk Track:**
  - TaskForge AI is an automated Coding Task Factory built specifically for **Innodata AI Hackathon Track 1**.
  - Instead of arbitrary repos or bug fixes, it starts strictly from one of the three official starter repositories (`pallets/click`, `colinhacks/zod`, `open-source-parsers/jsoncpp`), locks onto a stable release tag's 40-character commit SHA, verifies baseline builds and tests inside Docker, and emits Harbor `0.25.0` task packages.
  - Note clearly: the hosted cloud preview (`https://task-forge-ai-nine.vercel.app`) demonstrates the UI and Showcase evidence when Docker is absent on Render, while full Docker baseline, Harbor `nop`/`oracle` validation, and mutation testing run locally (or on a Docker-enabled host) cleanly.

---

## 0:45 – 1:45 | System Readiness & Starter Commit Baseline Verification (`/app` -> `/app/repositories`)
- **Action:** Open Workspace Overview (`/app`), highlight **System Readiness** (`Harbor CLI 0.25.0`, `Git`, `Docker Engine`, `LLM Provider`, `Repo Toolchain`), then navigate to **Repositories** (`/app/repositories`).
- **Talk Track:**
  - Show the three starter cards (`pallets/click`, `colinhacks/zod`, `open-source-parsers/jsoncpp`) — arbitrary URLs and non-allowlisted frameworks are rejected with `REPO_NOT_ALLOWLISTED`.
  - Select **`pallets/click`**, point to the default **latest stable release tag** (`8.5.1`) and copyable 40-character `base_commit` (`cf19179e8e2fd54c601378cec9e0d21bb12b6fb1`).
  - Click **Verify baseline** (or show the recorded Docker baseline log): builds the `python:3.12-slim` image at the pinned commit, executes upstream `pytest` inside Docker, and confirms zero failures before unlocking downstream task generation.

---

## 1:45 – 3:00 | Code Explorer & 5-Task Variation Matrix (`/app/explorer` -> `/app/task-sets`)
- **Action:** Briefly show **Code Explorer** (`/app/explorer` — Modules, Public API symbols, Test Inventory), then open **Task Sets** (`/app/task-sets`).
- **Talk Track:**
  - Click **Generate task set** (blocked until baseline passes). TaskForge plans **5 substantively different feature / behavior-change tasks** across five distinct axes (`option_delimiter_rule`, `strict_unknown_key_behavior`, `context_lifecycle_hook`, `diagnostic_formatting_contract`, `multi_stage_pipeline_composition`).
  - Show the **Variation Matrix** table (`x of 5 validated`), behavior changes, rules, interactions, target files, similarity/uniqueness scores, and **not-upstream** verification status.
  - Mention negative gates: surface rewording/duplicates and bug-fix framing are rejected automatically (`DUPLICATE_BEHAVIOR`, `BUG_FIX_OUT_OF_SCOPE`).
  - Click through a task's **7-tab Inspector** (`instruction.md` — noting it is the *only* file visible to evaluated agents — plus `Solution`, `Tests` with `fail_to_pass` / `pass_to_pass`, `Environment`, `task.toml`, `Validation`, `Evidence`).

---

## 3:00 – 4:15 | Harbor 0.25.0 Dual Validation & Mutation Testing (`/app/validations`)
- **Action:** Open **Validation Center** (`/app/validations`).
- **Talk Track:**
  - Explain the strict Track 1 reward rule shown at the top: any failing regression test forces reward `0.0`; all feature tests passing gives `1.0`; partial feature pass yields `passed / total`; a `null` reward is surfaced explicitly as an **Environment crash** (never silently coerced to `0.0`).
  - Show **Pass 1: Baseline (`nop`)** with the exact copyable command (`harbor run -p <task_dir> -a nop -k 1 -o <out_dir> --no-delete -y`) returning reward `0.0`.
  - Show **Pass 2: Reference (`oracle`)** (`harbor run -p <task_dir> -a oracle -k 1 -o <out_dir> --no-delete -y`) returning reward `1.0` across repeated runs for flakiness detection (`DETERMINISTIC ORACLE`).
  - Show the **Docker Mutation Panel**: AST/operator mutants generated on changed files and executed inside `--network none` containers (`mutants`, `killed`, `survived`, `kill rate`).

---

## 4:15 – 5:15 | Harbor Package Export, Headless CLI & Submission Kit (`/app/exports` -> `/app/submission-kit`)
- **Action:** Open **Export Center** (`/app/exports`), inspect the 5-component Harbor tree, then open **Submission Kit** (`/app/submission-kit`).
- **Talk Track:**
  - Every validated task emits a Harbor `0.25.0` directory (`instruction.md`, `task.toml` with 40-char `base_commit`, `environment/Dockerfile`, `solution/`, `tests/` with `fail_to_pass.json` & `pass_to_pass.json`), linted with `harbor lint`. Unmet gates block export cleanly.
  - Show the **Reproduce This Task** panel with copyable `nop` and `oracle` commands.
  - On **Submission Kit**, highlight the honest checklist of all 5 hackathon deliverables, the **Model Usage Declarations** table (real token telemetry per provider/model/purpose), **Manual Fixes** table + computed **Automation Rate**, and the downloadable `TECHNICAL_EXPLANATION.md`.

---

## 5:15 – 6:00 | Headless Docker Reproducibility (Terminal Demo)
- **Action:** Switch briefly to Terminal showing clean-clone repeatability without needing the UI:
  ```bash
  docker compose up --build -d
  docker compose exec backend python -m taskforge run --repo click --count 5 --out /var/lib/taskforge/exports/click_demo --strict-docker
  ```
- **Talk Track:**
  - Confirm that the web UI is completely optional: judges can reproduce the entire workflow from a clean clone via `docker compose` or the single headless CLI command `python -m taskforge run`, producing committed Harbor packages, `nop`/`oracle` logs, and mutation evidence under `artifacts/`.

---

## Local Video Recording Runbook (Docker Desktop / OrbStack)

1. Start local Docker Engine (OrbStack or Docker Desktop) and Ollama (`ollama serve`, model `qwen2.5-coder:7b`) or export `OPENAI_API_KEY` / `ANTHROPIC_API_KEY` in `.env`.
2. Bring up the full stack from repo root:
   ```bash
   cp .env.example .env
   # Set SECRET_KEY (>=32 chars), BOOTSTRAP_ADMIN_PASSWORD, and LLM provider settings
   docker compose up --build -d
   docker compose exec backend alembic upgrade head
   ```
3. Verify `/api/v1/health` shows `sandbox_available: true`, `harbor_version: "0.25.0"`, and `system_ready: true`.
4. Open `http://localhost:5173` in a clean browser window at `1440x900`, sign in with `BOOTSTRAP_ADMIN_EMAIL` / `BOOTSTRAP_ADMIN_PASSWORD`, and walk through Overview -> Repositories (`8.5.1`) -> Code Explorer (`Public API` & `Test Inventory`) -> Task Sets -> Validation Center -> Export Center -> Submission Kit.
5. Switch to terminal for the last 45 seconds to run `docker compose exec backend python -m taskforge run --repo click --commit 8.5.1 --count 5 --out /app/out/demo_run --strict-docker`.
