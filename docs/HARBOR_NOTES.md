# Harbor 0.25.x Integration Notes

Verified against installed `harbor==0.25.0` in `backend/.venv`.

## 1. Discovery Commands Run

```bash
backend/.venv/bin/pip install "harbor==0.25.*"
backend/.venv/bin/harbor --version
backend/.venv/bin/harbor --help
backend/.venv/bin/harbor run --help
backend/.venv/bin/harbor lint --help
backend/.venv/bin/harbor task --help
backend/.venv/bin/harbor task init --help
backend/.venv/bin/harbor task init taskforge/sample-task -p /tmp/harbor_probe --description "Sample probe task" --author "TaskForge AI"
backend/.venv/bin/harbor lint /tmp/harbor_probe/sample-task --json
```

In addition, the installed Python package internals under `harbor/models/task/config.py`, `harbor/models/task/paths.py`, `harbor/agents/oracle.py`, `harbor/verifier/verifier.py`, `harbor/models/trial/result.py`, `harbor/models/job/result.py`, and `harbor/lint/task.py` were inspected directly.

## 2. Exact Harbor Task Folder Layout

A Harbor `0.25.0` task directory (`<task_dir>`) uses:

- `instruction.md` — Complete requirement prompt shown to the agent (must be non-empty).
- `task.toml` — Harbor `TaskConfig` TOML manifest (`schema_version = "1.4"`).
- `environment/Dockerfile` — Container build definition pinning the target repository and `base_commit` (or `environment.docker_image` in `task.toml`).
- `solution/solve.sh` — Reference solution script executed as root inside the container by `--agent oracle`.
- `tests/test.sh` — Verification entrypoint script copied to `/tests/` inside the container after the agent finishes.
- Supporting files in `tests/` (such as feature tests, regression list, `fail_to_pass.json`, `pass_to_pass.json`) and `solution/` (such as `solution/patch.diff`) are copied alongside `solve.sh` / `test.sh`.

## 3. Exact `task.toml` Schema (`TaskConfig`, `schema_version = "1.4"`)

Derived from `harbor.models.task.config.TaskConfig` and `harbor task init`:

- Root fields:
  - `schema_version = "1.4"`
  - `source = "<repo_url>"` (optional string)
  - `artifacts = []`
- `[task]` (`PackageInfo`):
  - `name` (`<org>/<slug>`)
  - `version` (e.g. `"1.0.0"`)
  - `description`
  - `keywords` (array of strings)
  - `[[task.authors]]` with `name`
- `[metadata]`:
  - Free-form TOML dictionary; TaskForge stores `repository`, `repository_url`, `base_commit` (40-character SHA), `license`, `language`, `test_runner`, and `task_type` (`feature` or `behavior_change`).
- `[verifier]` (`VerifierConfig`):
  - `network_mode` (`"no-network"`, `"public"`, or `"allowlist"`)
  - `timeout_sec` (float, e.g. `600.0`)
  - `environment_mode` (`"shared"` or `"separate"`)
  - `collect` (list)
  - `[verifier.env]`
- `[agent]` (`AgentConfig`):
  - `network_mode` (`"no-network"`, `"public"`, or `"allowlist"`)
  - `timeout_sec` (float)
  - `user` (optional non-root user string for strict `root-agent` lint compliance)
- `[environment]` (`EnvironmentConfig`):
  - `network_mode` (`"no-network"`, `"public"`, or `"allowlist"`)
  - `build_timeout_sec` (float)
  - `docker_image` (optional pinned image)
  - `os = "linux"`
  - `cpus`, `memory_mb`, `storage_mb`
  - `workdir` (optional)
  - `mcp_servers = []`
  - `[environment.env]`
- `[solution.env]` (`SolutionConfig`):
  - Optional environment overrides injected into `/solution/solve.sh`.

Note: `harbor lint` validates unknown keys (`unknown-config-field`), TOML syntax/Pydantic schema (`invalid-task-config`), empty or missing `instruction.md` / `tests/test.sh` / `environment/` (`invalid-task-files`), `shared-verifier`, `root-agent`, `unpinned-image`, `unpinned-python-dependency`, `verifier-runtime-install`, `verifier-network-download`, `agent-image-test-leak`, etc.

## 4. Oracle Agent Contract (`harbor run -a oracle`)

`OracleAgent` (`harbor/agents/oracle.py`):
1. Uploads `solution/` into container `/solution/`.
2. Runs `chmod +x /solution/solve.sh` as `root`.
3. Executes `/solution/solve.sh > /logs/agent/oracle.txt` inside the running task container with `[solution.env]`.
4. Non-zero exit codes raise an execution failure recorded in `TrialResult.exception_info`.

## 5. Verifier & Reward Contract (`tests/test.sh`)

`Verifier` (`harbor/verifier/verifier.py`):
1. Clears prior `/logs/verifier/reward.txt` and `/logs/verifier/reward.json`.
2. Uploads `tests/` into container `/tests/`.
3. Executes `/tests/test.sh` and captures stdout to `/logs/verifier/test-stdout.txt`.
4. Parses `/logs/verifier/reward.json` (flat JSON dict of finite `int`/`float`, e.g. `{"reward": 1.0}`) OR `/logs/verifier/reward.txt` (plain scalar float, e.g. `0.0`, `0.5`, `1.0`).
5. Missing, empty, or non-finite reward files raise `RewardFileNotFoundError` / `RewardFileEmptyError` / `VerifierOutputParseError`, leaving `TrialResult.verifier_result.rewards` as `None` (`null` reward / environmental crash).

## 6. Validation CLI Commands & `JobResult` / `TrialResult`

Baseline (untouched repo, expected reward `0.0`):
```bash
harbor run -p <task_dir> -a nop -k 1 -o <out_dir> --no-delete -y
```

Oracle (reference solution applied, expected reward `1.0`):
```bash
harbor run -p <task_dir> -a oracle -k 1 -o <out_dir> --no-delete -y
```

Flag mappings confirmed via `harbor run --help`:
- `-p, --path`: local task directory path
- `-a, --agent`: `nop` or `oracle`
- `-k, --n-attempts`: number of attempts (`1`)
- `-o, --jobs-dir`: output directory for job artifacts (`result.json` with `JobResult` and `trial_results[].verifier_result.rewards` / `trial_results[].exception_info`)
- `--no-delete`: preserve environment after trial
- `-y, --yes`: auto-confirm prompts

In `JobResult`:
- `trial_results[i].verifier_result.rewards["reward"]` holds the scalar reward (`0.0..1.0`), or `None` when crashed.
- `trial_results[i].exception_info` contains `exception_type`, `exception_message`, and `exception_traceback` when a trial fails or crashes before producing rewards.
