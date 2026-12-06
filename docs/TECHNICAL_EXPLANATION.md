# TaskForge AI — Technical Explanation (Innodata AI Hackathon, Track 1: Coding Task Factory)

## 1. Executive Summary & Design Goals

TaskForge AI is an automated, reproducible **Harbor `0.25.0` coding benchmark factory** targeting Track 1 starter libraries (`pallets/click`, `colinhacks/zod`, `open-source-parsers/jsoncpp`). Its core design requirement is **verifiable honesty**:

1. Every task set is pinned to an **immutable 40-character commit SHA** (defaulting to the repository's **latest stable release tag**, never floating branch `HEAD`).
2. Untrusted starter repositories, reference implementations, feature tests, and AST mutants are **never executed directly on the host**; all builds, tests, Harbor trials (`network_mode = "no-network"`), and mutation runs execute inside isolated Docker containers.
3. Baseline `nop` (`reward == 0.0`), reference `oracle` (`reward == 1.0` across 2 consecutive attempts for flakiness rejection), `fail_to_pass.json`, `pass_to_pass.json`, `model_usage`, and `manual_fix` records are recorded directly from container execution logs rather than estimated or mocked.

---

## 2. System Architecture & Reused Components

| Layer | Implementation & Reused Components | Purpose |
| --- | --- | --- |
| **Snapshot & Commit Pinning** | `GitPython` (`RepoIngestionService`) | Shallow/tag-aware Git clone from allowlisted GitHub starter repos (`pallets/click`, `colinhacks/zod`, `open-source-parsers/jsoncpp`), resolving the latest non-prerelease tag by default and creating immutable SHA snapshots (`data/snapshots/`). |
| **Static Analysis & Inventory** | `tree-sitter` + Python `ast` (`RepoAnalysisService`) | Parses module dependency graphs, language breakdown, build/test manifests, and native test files without running untrusted repository code on the host. |
| **Baseline Docker Verification** | Docker (`DockerSandboxRunner`, `BaselineVerificationService`) | Builds a starter container at the exact pinned `base_commit` and runs the native suite (`pip install -e . && pytest` for Click, `pnpm test` for Zod, `cmake && ctest` for jsoncpp). Task generation is blocked when strict Docker baseline verification fails. |
| **5-Axis Task Planning & Novelty** | `VariationMatrixPlanner`, `UpstreamExistenceChecker`, `QualityGateService` | Generates 5 substantively distinct feature and behavior-change tasks across 5 variation axes (`option_delimiter_rule`, `strict_unknown_key_behavior`, `context_lifecycle_hook`, `diagnostic_formatting_contract`, `multi_stage_pipeline_composition`) while rejecting surface rewording, duplicates, bug-fix framing, network/credential dependencies, and already-upstream identifiers. |
| **LLM Abstraction & Accounting** | `ProviderIndependentLLMAdapter`, `OpenAITransport`, `AnthropicTransport`, `GeminiTransport` | Provider-agnostic structured JSON client supporting OpenAI, Anthropic, Gemini, and local OpenAI-compatible servers (`Ollama`). Logs every call (`provider`, `model`, `purpose`, `prompt_tokens`, `completion_tokens`, `total_tokens`, `latency_ms`, `success`, `error_code`) to `llm_usage_logs`. |
| **Implementation & Test Authoring** | `ReferenceImplementationAgent`, `TestEngineerAgent`, `patch_utils.py` | Generates isolated patch diffs (`search_replace`, `append`, `create_or_overwrite`) and feature tests in fresh working copies, enforced by AST syntax checks, Ruff `F821` undefined-symbol detection, and Click `test_light_imports` / circular-import static guards. |
| **Harbor `0.25.0` Packaging & Validation** | `HarborPackageBuilder`, `HarborValidationRunner` (`harbor==0.25.0`) | Materializes Harbor packages (`instruction.md`, `task.toml`, `environment/Dockerfile`, `solution/`, `tests/`), validates with `harbor.lint.task.lint_task`, runs `harbor run -p ... -a nop -k 1 --no-delete -y` and two `harbor run -p ... -a oracle` trials, and treats missing/null rewards explicitly as `ENVIRONMENT_CRASH`. |
| **AST Mutation Testing** | `MutationTestingService` | Generates single-site AST mutants (`BinOp`, `Compare` (`==`, `!=`, `<`, `>`, `in`, `not in`, `is`, `is not`), `Bool`, and `If` branch negation) targeted specifically at lines introduced in `solution/patch.diff`, executing each mutant in `--network none` Docker. |
| **Persistence, Queue & UI** | FastAPI, SQLAlchemy 2.x, Alembic, Postgres/SQLite, Redis/RQ (optional inline fallback), React 18, Vite, TanStack Query | Multi-stage workspace UI and headless CLI (`python -m taskforge run`), with Argon2id auth + httpOnly `SameSite=Lax` refresh cookies. |

---

## 3. Verified Run Record: `pallets/click` Tag `8.5.1`

All Stage 1 deliverable packages under [artifacts/click_release/](file:///Users/harsh/Desktop/Google%20Hack/artifacts/click_release) were generated and validated from commit:

- **Starter Repository**: `pallets/click` (Python / `pytest`)
- **Resolved Release Tag & Pinned SHA**: `8.5.1` -> `cf19179e8e2fd54c601378cec9e0d21bb12b6fb1`
- **Upstream Novelty Check Target**: `origin/HEAD` (`08b803cf32ceb2ae6a772c62d5da42757a897d44`) — all 5 slots checked as `novel`
- **Baseline Verification in Docker**: `passed` — **`2,434 passed`**, `0 failed`, `24 skipped`, `1 xfailed` (`duration_seconds = 29.582s`)
- **Model Used**: Local Ollama `qwen2.5-coder:7b` (`openai`-compatible transport at `http://127.0.0.1:11434/v1`)
  - `variation_planning`: 5 calls (`12,764` tokens)
  - `implementation`: 15 calls (`61,496` tokens)
  - `tests`: 13 calls (`38,095` tokens)
  - **Total Logged Calls**: `33` calls (`112,355` total tokens)

### Task Variation Matrix & Observed Container Results

| Slot | Task ID | Title & Task Type | Variation Axis | Harbor `nop` | Harbor `oracle` | Mutation Kill Rate | Lint Findings |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 1 | `c8988b37` | Configurable Option Delimiter Rule (`feature`) | `option_delimiter_rule:1` | `0.0` | `1.0` | `8 / 8` (`100.0%`) | `0` |
| 2 | `0ea281f1` | Strict Unknown Key Behavior (`behavior_change`) | `strict_unknown_key_behavior:2` | `0.0` | `1.0` | `7 / 8` (`87.5%`) | `0` |
| 3 | `1500e676` | Scoped Execution Hook for Click Commands (`feature`) | `context_lifecycle_hook:3` | `0.0` | `1.0` | `5 / 5` (`100.0%`) | `0` |
| 4 | `137474eb` | Diagnostic Formatting Contract (`behavior_change`) | `diagnostic_formatting_contract:4` | `0.0` | `1.0` | `5 / 6` (`83.3%`) | `0` |
| 5 | `1526f759` | Composable Transform/Coercion Pipeline (`feature`) | `multi_stage_pipeline_composition:5` | `0.0` | `1.0` | `4 / 7` (`57.1%`) | `0` |

**Aggregate Validation Totals**:
- **5 / 5** packages passed Harbor `0.25.0` `nop == 0.0` and deterministic `oracle == 1.0` (`is_flaky = false`).
- **29 / 34** AST mutants killed inside `--network none` Docker containers (**`85.3%`** overall kill rate).
- **7 documented `manual_fix` records** recorded in [manifest.json](file:///Users/harsh/Desktop/Google%20Hack/artifacts/click_release/manifest.json) (`automation_rate: 0.0`) after the local 7B model (`qwen2.5-coder:7b`) struggled with Click `8.5.1`'s `tests/test_imports.py` top-level stdlib import allowlist, circular imports between `click.utils` and `click.exceptions`, and `Command.invoke` wrapper signatures.

---

## 4. Key Engineering Decisions, Assumptions & Limitations

### Key Design Decisions
- **Docker CLI inside Compose vs. Rootless Cloud Hosts**: Local Docker Compose mounts `/var/run/docker.sock` (`backend` and `worker` containers) so Harbor `0.25.0` and `DockerSandboxRunner` build and run starter containers directly. On hosted container platforms without a Docker socket (e.g., Render), untrusted execution refuses to fall back to the host and clearly reports Docker unavailable while allowing read-only inspection and download of verified committed evidence bundles (`showcase_service.py`).
- **Prompt Injection Defense**: Untrusted repository files, `README`s, diffs, and source comments are strictly delimited (`<<<CODE_START>>>` / `<<<DIFF_START>>>`) and labeled as untrusted data; generated patches are checked against dangerous dynamic execution patterns (`eval`, `exec`, `shell=True`, `os.system`, hardcoded secret literals) and Ruff `F821` before container execution.
- **No Null-Reward Coercion**: Any Harbor trial missing `reward.json` / `reward.txt` or yielding `reward: null` is marked `ENVIRONMENT_CRASH` (`environment_crash = true`), never coerced to `0.0`.

### Honest Limitations
1. **Local 7B Model Patch Reliability**: While `qwen2.5-coder:7b` planned all 5 distinct variation tasks and produced syntactically structured candidates, stronger frontier models (e.g., `gpt-4o`, `claude-3-5-sonnet`, or `gemini-2.5-pro`) achieve higher zero-intervention completion rates on strict repositories like Click (`test_light_imports`, `filterwarnings = ["error"]`). All manual repairs for the 7B run are transparently logged in `manual_fixes`.
2. **Docker-in-Docker Prerequisite for Live Validation**: Live baseline verification, Harbor `nop`/`oracle`, and mutation runs require a running Docker daemon (`docker`, `docker buildx`, `docker compose`).
3. **Ephemeral vs. Persistent Hosted DB**: Cloud deployments without an external `DATABASE_URL` reset local container SQLite state on redeploy; configuring a managed PostgreSQL `DATABASE_URL` preserves user workspaces across deploys.
