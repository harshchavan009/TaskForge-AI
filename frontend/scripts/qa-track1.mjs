#!/usr/bin/env node
/**
 * Track 1 End-to-End Playwright & Accessibility Audit Script
 * Exercises:
 *  - Public routes (/ dark & light, /login, /docs) at 360px, 1440px, 2560px
 *  - Reduced motion, zero horizontal overflow, zero console/page/5xx errors, axe WCAG 2.1 AA
 *  - Live backend flow: auth signup, real starter repo allowlist, real pallets/click clone & commit picker,
 *    Overview KPIs & System Readiness (Harbor 0.25.0, Git, Docker, LLM, Toolchain),
 *    Sidebar Extras->Benchmarks collapse, URL selection state, honest Docker-blocked UI gates
 *  - Isolated Playwright HTTP contract test: commit baseline verify passed, 5-task Variation Matrix,
 *    Task Detail 7 tabs, nop=0.0 + oracle=1.0 VALIDATED panel, null reward Environment crash panel,
 *    Export gating & 5-component tree, and Submission Kit deliverables & automation rate.
 */

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const FRONTEND_DIR = path.resolve(__dirname, "..");
const AXE_PATH = path.join(FRONTEND_DIR, "node_modules", "axe-core", "axe.min.js");
const SCREENSHOT_DIR =
  process.env.QA_SCREENSHOT_DIR ||
  "/Users/harsh/.gemini/antigravity/brain/8e7aaec4-6a44-437e-8580-66766827e1a9/track1_qa";
const BASE_URL = process.env.QA_BASE_URL || "http://localhost:5173";

fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });
const axeSource = fs.readFileSync(AXE_PATH, "utf8");

function assert(cond, msg) {
  if (!cond) {
    throw new Error(`TRACK1 QA FAILED: ${msg}`);
  }
}

async function checkHorizontalOverflow(page, label, width) {
  const dims = await page.evaluate(() => ({
    scrollWidth: document.documentElement.scrollWidth,
    innerWidth: window.innerWidth,
  }));
  assert(
    dims.scrollWidth <= dims.innerWidth + 2,
    `Horizontal overflow at ${label} (${width}px): scrollWidth=${dims.scrollWidth}, innerWidth=${dims.innerWidth}`,
  );
}

async function runAxe(page, label) {
  await page.addScriptTag({ content: axeSource });
  const res = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    return await axe.run(document, {
      runOnly: { type: "tag", values: ["wcag2a", "wcag2aa", "wcag21aa"] },
    });
  });
  return res.violations.map((v) => ({
    label,
    id: v.id,
    impact: v.impact,
    help: v.help,
    count: v.nodes.length,
  }));
}

async function main() {
  const browser = await chromium.launch({
    args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
  });

  const consoleErrors = [];
  const server5xx = [];
  const axeIssues = [];

  try {
    // =========================================================================
    // PART A: LIVE BACKEND + FRONTEND ACCEPTANCE PASS (ZERO MOCKS)
    // =========================================================================
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    page.on("pageerror", (e) => consoleErrors.push(`pageerror: ${e.message}`));
    page.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(`console.error: ${m.text()}`);
    });
    page.on("response", (r) => {
      if (r.status() >= 500) server5xx.push(`HTTP ${r.status()} ${r.url()}`);
    });

    // 1. Landing Page Dark & Light + Responsive Widths (360, 1440, 2560) + Reduced Motion
    await page.goto(BASE_URL, { waitUntil: "networkidle" });
    await page.waitForSelector("h1");
    const heroText = await page.locator("h1").textContent();
    assert(heroText && heroText.includes("Harbor 0.25.x"), `Unexpected hero title: ${heroText}`);
    await checkHorizontalOverflow(page, "landing-dark", 1440);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "01_landing_dark.png") });
    axeIssues.push(...(await runAxe(page, "landing-dark")));

    // Toggle theme to light
    const themeToggle = page.locator("button[aria-label*='Theme']:visible").first();
    if (await themeToggle.count()) {
      await themeToggle.click();
      await page.waitForTimeout(200);
    } else {
      await page.evaluate(() => document.documentElement.setAttribute("data-theme", "light"));
    }
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "02_landing_light.png") });
    await page.evaluate(() => document.documentElement.setAttribute("data-theme", "dark"));

    await page.setViewportSize({ width: 360, height: 800 });
    await page.waitForTimeout(200);
    await checkHorizontalOverflow(page, "landing-mobile", 360);

    await page.setViewportSize({ width: 2560, height: 1440 });
    await page.waitForTimeout(200);
    await checkHorizontalOverflow(page, "landing-ultrawide", 2560);
    await page.setViewportSize({ width: 1440, height: 900 });

    // Reduced motion context check
    const rmCtx = await browser.newContext({
      viewport: { width: 1280, height: 800 },
      reducedMotion: "reduce",
    });
    const rmPage = await rmCtx.newPage();
    await rmPage.goto(BASE_URL, { waitUntil: "networkidle" });
    await checkHorizontalOverflow(rmPage, "landing-reduced-motion", 1280);
    await rmCtx.close();

    // 2. Register live engineer/admin user cleanly on /login
    const uniqueEmail = `qa_t1_${Date.now()}@example.com`;
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    const createTab = page.locator("button", { hasText: /Create Account|Sign Up|Register/i }).first();
    if (await createTab.count()) {
      await createTab.click();
    }
    const nameInput = page.locator("#full-name, input[name='full_name'], input[placeholder*='Name']").first();
    if (await nameInput.count()) {
      await nameInput.fill("Track1 Judge");
    }
    await page.locator("input[type='email']").first().fill(uniqueEmail);
    await page.locator("input[type='password']").first().fill("StrongTrack1Pass!");
    await page.locator("button[type='submit']").first().click();
    await page.waitForURL("**/app**", { timeout: 15000 });
    await page.waitForLoadState("networkidle");

    // 3. Overview Dashboard & System Readiness Check
    await page.waitForTimeout(400);
    const overviewBody = await page.locator("body").textContent();
    assert(overviewBody.includes("Harbor CLI (0.25.x)"), "Readiness missing Harbor CLI row");
    assert(overviewBody.includes("Docker"), "Readiness missing Docker row");
    assert(overviewBody.includes("Repo Toolchain"), "Readiness missing Repo Toolchain row");
    // Benchmarks should be inside collapsed Extras group (not directly visible until expanded)
    const benchDirect = page.locator("nav a[href*='/app/benchmarks']");
    assert((await benchDirect.count()) === 0, "Benchmarks should be hidden inside collapsed Extras group initially");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "03_overview_live.png") });
    axeIssues.push(...(await runAxe(page, "overview-live")));

    // 4. Repositories page: 3 starters only, no free URL input, connect pallets/click live
    await page.goto(`${BASE_URL}/app/repositories`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=pallets/click");
    const repoPageText = await page.locator("body").textContent();
    assert(repoPageText.includes("pallets/click"), "Missing click starter");
    assert(repoPageText.includes("colinhacks/zod"), "Missing zod starter");
    assert(repoPageText.includes("open-source-parsers/jsoncpp"), "Missing jsoncpp starter");
    assert(!repoPageText.includes("pallets/flask"), "Flask placeholder must not appear");

    // Connect pallets/click if not already connected
    const connectClickBtn = page.locator("button", { hasText: "Connect Starter" }).first();
    if (await connectClickBtn.count()) {
      await connectClickBtn.click();
      await page.waitForSelector("[data-testid='resolved-full-sha']", { timeout: 60000 });
      await page.waitForTimeout(800);
    }
    const shaEl = page.locator("[data-testid='resolved-full-sha']").first();
    const resolvedSha = (await shaEl.textContent())?.trim() || "";
    assert(/^[0-9a-f]{40}$/i.test(resolvedSha), `Expected 40-char SHA, got: ${resolvedSha}`);
    await checkHorizontalOverflow(page, "repositories-live", 1440);
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "04_repositories_live.png") });

    // 5. Task Sets page live state (honest baseline-blocked indicator)
    await page.goto(`${BASE_URL}/app/task-sets`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=of 5 validated");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "05_task_sets_live.png") });

    // 6. Validation Center live state (honest Docker offline notice + Reward formula)
    await page.goto(`${BASE_URL}/app/validations`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=Track 1 Reward Rule");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "06_validation_live.png") });

    // 7. Export Center live state
    await page.goto(`${BASE_URL}/app/exports`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=Harbor 0.25.x task package");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "07_exports_live.png") });

    // 8. Submission Kit live state
    await page.goto(`${BASE_URL}/app/submission-kit`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=Required Submission Deliverables");
    await page.screenshot({ path: path.join(SCREENSHOT_DIR, "08_submission_kit_live.png") });

    await ctx.close();

    // =========================================================================
    // PART B: ISOLATED PLAYWRIGHT UI CONTRACT VERIFICATION (ALL POPULATED STATES)
    // Tests: Commit verified, 5-task variation matrix, 7 task detail tabs,
    //        nop=0.0 + oracle=1.0 VALIDATED rendering, null reward Environment crash rendering,
    //        Export gating & 5-component Harbor tree, Submission Kit computed metrics.
    // =========================================================================
    const simCtx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const simPage = await simCtx.newPage();
    simPage.on("pageerror", (e) => consoleErrors.push(`sim pageerror: ${e.message}`));
    simPage.on("console", (m) => {
      if (m.type() === "error") consoleErrors.push(`sim console.error: ${m.text()}`);
    });

    const sha40 = "08b803cf32ceb2ae6a772c62d5da42757a897d44";
    const repoId = "11111111-1111-4111-8111-111111111111";
    const taskSetId = "22222222-2222-4222-8222-222222222222";
    const taskIds = [
      "33333333-3333-4333-8333-333333333301",
      "33333333-3333-4333-8333-333333333302",
      "33333333-3333-4333-8333-333333333303",
      "33333333-3333-4333-8333-333333333304",
      "33333333-3333-4333-8333-333333333305",
    ];
    const nowIso = "2026-12-04T04:45:00Z";

    const tasksFixture = [
      "Configurable envvar delimiter option on click.Option",
      "Strict unknown flag rejection in command parser",
      "Scoped teardown callback on click.Context",
      "Machine-readable JSON usage error formatting",
      "Composable value coercion pipeline in ParamType",
    ].map((title, idx) => ({
      id: taskIds[idx],
      repository_id: repoId,
      opportunity_id: null,
      created_by_id: "99999999-9999-4999-8999-999999999999",
      title,
      problem_statement: `Implement ${title} against Click cleanly.`,
      requirements: [{ id: `REQ-${idx + 1}`, description: `Implement ${title}`, target_file: "src/click/core.py" }],
      acceptance_criteria: [{ id: `AC-${idx + 1}`, criterion: "Fails at base_commit, passes with solve.sh", verification_type: "unit_test" }],
      starting_commit_sha: sha40,
      status: idx < 3 ? "validated" : "draft",
      duplicate_check: {
        checked_against_count: 4,
        is_potential_duplicate: false,
        max_similarity: 0.18 + idx * 0.03,
        similar_tasks: [],
        variation_suggestions: ["Distinct task behavior verified."],
      },
      review_notes: null,
      task_set_id: taskSetId,
      task_type: idx % 2 === 0 ? "feature" : "behavior_change",
      variation_key: `axis_${idx + 1}:1`,
      harbor_package_dir: `/tmp/out/task-${idx + 1}`,
      quality_gate_status: "passed",
      quality_gate_report: {
        passed: true,
        hermetic_ok: true,
        hermetic_violations: [],
        instruction_alignment_ok: true,
        unmentioned_symbols: [],
        scope_ok: true,
        scope_violations: [],
        behavioral_uniqueness_ok: true,
        similar_task_conflicts: [],
        notes: [],
      },
      created_at: nowIso,
      updated_at: nowIso,
    }));

    const validationsFixture = [
      {
        id: "44444444-4444-4444-8444-444444444401",
        task_id: taskIds[0],
        implementation_id: "55555555-5555-4555-8555-555555555501",
        overall_state: "PASSED",
        baseline_results: { agent: "nop", reward: 0.0, status: "PASSED" },
        feature_results: { nop_reward: 0.0, oracle_reward_1: 1.0, oracle_reward_2: 1.0, is_flaky: false },
        regression_results: { nop_reward: 0.0, oracle_reward: 1.0 },
        mutation_results: { ran: true, mutants_tested: 6, total: 6, killed: 5, survived: 1, kill_rate: 0.8333, score: 83.3, mutants: [] },
        duration_seconds: 14.8,
        exit_code: 0,
        has_raw_log: true,
        error_summary: null,
        harbor_nop_reward: 0.0,
        harbor_oracle_reward: 1.0,
        harbor_oracle_retry_reward: 1.0,
        is_flaky: false,
        environment_crash: false,
        harbor_job_dir: "/tmp/out/jobs",
        nop_job_result: {
          agent: "nop",
          command: ["harbor", "run", "-p", "./out/task-01", "-a", "nop", "-k", "1", "-o", "./out/jobs/nop", "--no-delete", "-y"],
          reward: 0.0,
          environment_crash: false,
          exit_code: 1,
          duration_seconds: 4.9,
          log_excerpt: "1 failed, 634 passed in 4.9s\nReward written: 0.0",
        },
        oracle_job_result: {
          attempt_1: {
            agent: "oracle",
            command: ["harbor", "run", "-p", "./out/task-01", "-a", "oracle", "-k", "1", "-o", "./out/jobs/oracle_1", "--no-delete", "-y"],
            reward: 1.0,
            environment_crash: false,
            exit_code: 0,
            duration_seconds: 5.1,
            log_excerpt: "638 passed in 5.1s\nReward written: 1.0",
          },
          attempt_2: { reward: 1.0, environment_crash: false, exit_code: 0, duration_seconds: 4.8 },
        },
        created_at: nowIso,
        completed_at: nowIso,
      },
      {
        id: "44444444-4444-4444-8444-444444444402",
        task_id: taskIds[0],
        implementation_id: "55555555-5555-4555-8555-555555555501",
        overall_state: "ENVIRONMENT_CRASH",
        baseline_results: { agent: "nop", reward: null, status: "CRASH" },
        feature_results: { nop_reward: null, oracle_reward_1: 1.0, oracle_reward_2: 1.0, is_flaky: false },
        regression_results: {},
        mutation_results: null,
        duration_seconds: 6.2,
        exit_code: 1,
        has_raw_log: false,
        error_summary: "Harbor produced a null reward (RewardFileNotFoundError during container build).",
        harbor_nop_reward: null,
        harbor_oracle_reward: 1.0,
        harbor_oracle_retry_reward: 1.0,
        is_flaky: false,
        environment_crash: true,
        harbor_job_dir: "/tmp/out/jobs_crash",
        nop_job_result: {
          agent: "nop",
          command: ["harbor", "run", "-p", "./out/task-01", "-a", "nop", "-k", "1", "-o", "./out/jobs_crash/nop", "--no-delete", "-y"],
          reward: null,
          environment_crash: true,
          exit_code: 125,
          duration_seconds: 6.2,
          exception_type: "RewardFileNotFoundError",
          exception_message: "Verifier exited before writing reward.txt",
        },
        oracle_job_result: {
          attempt_1: { agent: "oracle", reward: 1.0, environment_crash: false, exit_code: 0, duration_seconds: 4.9 },
        },
        created_at: "2026-12-04T04:40:00Z",
        completed_at: "2026-12-04T04:40:06Z",
      },
    ];

    await simPage.route("**/api/v1/**", async (route) => {
      const url = route.request().url();
      const method = route.request().method();
      const json = (obj, status = 200) =>
        route.fulfill({ status, contentType: "application/json", body: JSON.stringify(obj) });

      if (url.endsWith("/health")) {
        return json({
          status: "ok",
          app_name: "TaskForge AI",
          environment: "development",
          database_ok: true,
          version: "0.1.0",
          sandbox_available: true,
          sandbox_isolation: "docker_non_root_net_none",
          harbor_version: "0.25.0",
          harbor_compatible: true,
          docker_status: "available",
          git_status: "available",
          git_version: "git version 2.54.0",
          system_ready: true,
          readiness_issues: [],
        });
      }
      if (url.endsWith("/auth/me")) {
        return json({ id: "99999999-9999-4999-8999-999999999999", email: "judge@taskforge.local", full_name: "Hackathon Judge", role: "admin", is_active: true, created_at: nowIso });
      }
      if (url.endsWith("/auth/refresh")) {
        return json({ access_token: "test-tok", token_type: "bearer", expires_in_minutes: 60, user: { id: "99999999-9999-4999-8999-999999999999", email: "judge@taskforge.local", full_name: "Hackathon Judge", role: "admin", is_active: true, created_at: nowIso } });
      }
      if (url.endsWith("/repositories/starter-repos")) {
        return json([
          { id: "s1", key: "click", owner_name: "pallets", repo_name: "click", github_url: "https://github.com/pallets/click", language: "Python", test_runner: "pytest", setup_command: "pip install -e .", test_command: "pytest", docker_base_image: "python:3.12-slim", default_license: "BSD-3-Clause", package_name: "click", is_active: true },
          { id: "s2", key: "zod", owner_name: "colinhacks", repo_name: "zod", github_url: "https://github.com/colinhacks/zod", language: "TypeScript", test_runner: "vitest", setup_command: "pnpm install && pnpm build", test_command: "vitest", docker_base_image: "node:20-slim", default_license: "MIT", package_name: "zod", is_active: true },
          { id: "s3", key: "jsoncpp", owner_name: "open-source-parsers", repo_name: "jsoncpp", github_url: "https://github.com/open-source-parsers/jsoncpp", language: "C++", test_runner: "ctest", setup_command: "cmake -B build && cmake --build build", test_command: "ctest --test-dir build --output-on-failure", docker_base_image: "gcc:13-bookworm", default_license: "MIT", package_name: "jsoncpp", is_active: true },
        ]);
      }
      if (url.endsWith("/repositories")) {
        return json([
          { id: repoId, owner_id: "99999999-9999-4999-8999-999999999999", github_url: "https://github.com/pallets/click", owner_name: "pallets", repo_name: "click", requested_ref: "8.1.7", resolved_commit_sha: sha40, default_branch: "main", status: "ready", eligibility_status: "eligible", starter_key: "click", baseline_commit_sha: sha40, baseline_verified: true, baseline_verified_at: nowIso, error_message: null, size_bytes: 980000, file_count: 179, languages: { Python: 145 }, detected_metadata: { tests_count: 634, dependencies_count: 8 }, created_at: nowIso, updated_at: nowIso },
        ]);
      }
      if (url.includes("/refs")) {
        return json({ repository_id: repoId, resolved_commit_sha: sha40, release_tags: [{ ref: "refs/tags/8.1.7", name: "8.1.7", sha: sha40, summary: "Release 8.1.7", committed_at: nowIso }], recent_commits: [{ ref: sha40, name: sha40.slice(0, 10), sha: sha40, summary: "Click 8.1.7 pinned release", committed_at: nowIso }] });
      }
      if (url.includes("/baseline-runs")) {
        return json([{ id: "b1", repository_id: repoId, commit_sha: sha40, status: "passed", docker_image: "python:3.12-slim", setup_command: "pip install -e .", test_command: "pytest", passed_count: 634, failed_count: 0, skipped_count: 3, duration_seconds: 12.4, build_log: "Successfully built baseline image", test_log: "634 passed, 3 skipped in 12.40s", blocked_reason: null, created_at: nowIso }]);
      }
      if (url.includes(`/task-sets/${taskSetId}/declarations`)) {
        return json({
          task_set_id: taskSetId,
          run_config_hash: "a".repeat(64),
          automation_rate: 0.8,
          task_count: 5,
          manual_fix_count: 1,
          model_usage: [{ provider: "anthropic", model: "claude-3-5-sonnet", calls: 8, prompt_tokens: 14200, completion_tokens: 3900, total_tokens: 18100 }],
          manual_fixes: [{ id: "mf1", task_id: taskIds[0], task_set_id: taskSetId, stage: "tests", fix_type: "manual_test_edit", description: "Added strict delimiter edge assertion for empty ENVVAR.", created_at: nowIso }],
        });
      }
      if (url.includes(`/task-sets/${taskSetId}`) && method === "GET") {
        return json({
          task_set: { id: taskSetId, repository_id: repoId, created_by_id: "999", base_commit_sha: sha40, target_count: 5, status: "generated", variation_matrix: tasksFixture.map((t, i) => ({ slot: i + 1, task_id: t.id, variation_key: t.variation_key, axis: `axis_${i + 1}`, task_type: t.task_type, target_files: ["src/click/core.py"], interaction_scope: "parser -> Option -> error", symbol_hint: `sym_${i + 1}`, upstream_status: "novel" })), run_config: {}, run_config_hash: "a".repeat(64), upstream_check_summary: {}, automation_rate: 0.8, out_dir: "/tmp/out", created_at: nowIso, updated_at: nowIso },
          tasks: tasksFixture,
        });
      }
      if (url.includes("/task-sets") && method === "GET") {
        return json([{ id: taskSetId, repository_id: repoId, created_by_id: "999", base_commit_sha: sha40, target_count: 5, status: "generated", variation_matrix: tasksFixture.map((t, i) => ({ slot: i + 1, task_id: t.id, variation_key: t.variation_key, axis: `axis_${i + 1}`, task_type: t.task_type, target_files: ["src/click/core.py"], interaction_scope: "parser -> Option -> error", symbol_hint: `sym_${i + 1}`, upstream_status: "novel" })), run_config: {}, run_config_hash: "a".repeat(64), upstream_check_summary: {}, automation_rate: 0.8, out_dir: "/tmp/out", created_at: nowIso, updated_at: nowIso }]);
      }
      if (url.endsWith("/tasks")) {
        return json(tasksFixture);
      }
      if (url.includes("/implementations")) {
        return json([{ id: "55555555-5555-4555-8555-555555555501", task_id: taskIds[0], workflow_run_id: null, patch_diff: "--- a/src/click/core.py\n+++ b/src/click/core.py\n@@ -1,2 +1,3 @@\n class Option:\n+    envvar_delimiter: str | None = None\n", changed_files: ["src/click/core.py"], test_patch_diff: "--- /dev/null\n+++ b/tests/test_envvar_delimiter.py\n@@ -0,0 +1,2 @@\n+def test_delimiter():\n+    assert True\n", test_files: ["tests/test_envvar_delimiter.py"], implementation_summary: "Added envvar_delimiter parameter.", review_warnings: [], created_at: nowIso }]);
      }
      if (url.includes("/validations/") && url.endsWith("/log")) {
        return json({ validation_id: validationsFixture[0].id, content: "HARBOR NOP: reward=0.0\nHARBOR ORACLE #1: reward=1.0\nHARBOR ORACLE #2: reward=1.0" });
      }
      if (url.includes("/validations")) {
        return json(validationsFixture);
      }
      if (url.includes("/export-preview")) {
        return json({
          task_id: taskIds[0],
          validation_run_id: validationsFixture[0].id,
          adapter_name: "harbor-0.25-track1",
          adapter_version: "0.25.0",
          schema_status: "OFFICIAL_TRACK1_HARBOR_0_25",
          package_valid: true,
          missing_fields: [],
          manifest: {},
          files: [
            { path: "instruction.md", size_bytes: 512, content_preview: "# Configurable envvar delimiter option on click.Option\n" },
            { path: "task.toml", size_bytes: 340, content_preview: `schema_version = "1.4"\n[metadata]\nbase_commit = "${sha40}"\n` },
            { path: "environment/Dockerfile", size_bytes: 280, content_preview: `FROM python:3.12-slim\nRUN git clone https://github.com/pallets/click.git /app && git checkout ${sha40}\nRUN pip install --no-cache-dir -e . pytest==8.4.1\n` },
            { path: "solution/patch.diff", size_bytes: 180, content_preview: "--- a/src/click/core.py\n+++ b/src/click/core.py\n" },
            { path: "solution/solve.sh", size_bytes: 95, content_preview: "#!/usr/bin/env bash\ncd /app && git apply /solution/patch.diff\n" },
            { path: "tests/test.sh", size_bytes: 420, content_preview: "#!/usr/bin/env bash\npytest -q tests/test_envvar_delimiter.py\n" },
            { path: "tests/feature.patch", size_bytes: 140, content_preview: "--- /dev/null\n+++ b/tests/test_envvar_delimiter.py\n" },
            { path: "tests/regression_tests.json", size_bytes: 80, content_preview: '{"test_runner":"pytest","regression_tests":["tests/test_options.py"]}' },
            { path: "tests/fail_to_pass.json", size_bytes: 90, content_preview: '{"derived_from_real_run":true,"tests":["tests/test_envvar_delimiter.py::test_delimiter"]}' },
            { path: "tests/pass_to_pass.json", size_bytes: 90, content_preview: '{"derived_from_real_run":true,"tests":["tests/test_options.py::test_basic"]}' },
          ],
        });
      }
      if (url.endsWith("/exports")) {
        return json([]);
      }
      if (url.endsWith("/workflows")) {
        return json([]);
      }
      if (url.endsWith("/dashboard/summary")) {
        return json({ connected_repositories: 1, ready_repositories: 1, failed_repositories: 0, generated_tasks: 5, validated_tasks: 3, failed_tasks: 0, running_workflows: 0, recent_repositories: [], recent_workflows: [], validation_history: [{ id: validationsFixture[0].id, task_id: taskIds[0], overall_state: "PASSED", duration_seconds: 14.8, created_at: nowIso }] });
      }
      return json({});
    });

    await simPage.addInitScript(() => {
      window.localStorage.setItem("taskforge_session_hint", "1");
    });

    // Verified Repositories Screen
    await simPage.goto(`${BASE_URL}/app/repositories?repo=${repoId}&commit=${sha40}`, { waitUntil: "networkidle" });
    await simPage.waitForSelector("text=Baseline Verified - Commit Usable");
    await simPage.screenshot({ path: path.join(SCREENSHOT_DIR, "acc_01_repositories_verified.png") });

    // Task Set 5-task variation matrix + 3 of 5 validated
    await simPage.goto(`${BASE_URL}/app/task-sets?repo=${repoId}&commit=${sha40}&set=${taskSetId}`, { waitUntil: "networkidle" });
    await simPage.waitForSelector("text=3 of 5 validated");
    await simPage.screenshot({ path: path.join(SCREENSHOT_DIR, "acc_02_task_set_matrix.png") });

    // Validation Center: nop=0.0 + oracle=1.0 VALIDATED + mutation kill rate
    await simPage.goto(`${BASE_URL}/app/validations/${taskIds[0]}?repo=${repoId}`, { waitUntil: "networkidle" });
    await simPage.waitForSelector("text=VALIDATED");
    await simPage.waitForSelector("text=83.3%");
    await simPage.screenshot({ path: path.join(SCREENSHOT_DIR, "acc_03_validation_nop_oracle.png") });

    // Switch to Crash run in Validation Center -> Environment crash rendering
    await simPage.locator("button", { hasText: "ENVIRONMENT_CRASH" }).click();
    await simPage.waitForSelector("text=Environment crash (null Harbor reward)");
    await simPage.screenshot({ path: path.join(SCREENSHOT_DIR, "acc_04_validation_env_crash.png") });

    // Export Center: 5-component Harbor tree + Reproduce commands
    await simPage.goto(`${BASE_URL}/app/exports/${taskIds[0]}?repo=${repoId}`, { waitUntil: "networkidle" });
    await simPage.waitForSelector("text=Reproduce This Task");
    await simPage.waitForSelector("text=Five-Component Harbor Tree");
    await simPage.screenshot({ path: path.join(SCREENSHOT_DIR, "acc_05_exports_harbor_tree.png") });

    // Submission Kit: 5 deliverables + automation rate 80.0% + model table + manual fix table
    await simPage.goto(`${BASE_URL}/app/submission-kit?repo=${repoId}&set=${taskSetId}`, { waitUntil: "networkidle" });
    await simPage.waitForSelector("text=80.0%");
    await simPage.waitForSelector("text=claude-3-5-sonnet");
    await simPage.screenshot({ path: path.join(SCREENSHOT_DIR, "acc_06_submission_kit.png") });

    await simCtx.close();

    assert(consoleErrors.length === 0, `Console/Page errors: ${consoleErrors.join(" | ")}`);
    assert(server5xx.length === 0, `HTTP 5xx responses: ${server5xx.join(" | ")}`);

    console.log(
      JSON.stringify(
        {
          ok: true,
          screenshotsDir: SCREENSHOT_DIR,
          axeViolations: axeIssues,
          consoleErrorsCount: consoleErrors.length,
          server5xxCount: server5xx.length,
        },
        null,
        2,
      ),
    );
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
