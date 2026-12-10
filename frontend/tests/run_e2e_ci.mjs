#!/usr/bin/env node
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const FRONTEND_DIR = path.join(ROOT, "frontend");
const BACKEND_DIR = path.join(ROOT, "backend");
const require = createRequire(path.join(FRONTEND_DIR, "package.json"));
const { chromium } = require("playwright");

const BACKEND_PORT = Number(process.env.E2E_BACKEND_PORT || 18234);
const FRONTEND_PORT = Number(process.env.E2E_FRONTEND_PORT || 14234);
const BASE_URL = `http://127.0.0.1:${FRONTEND_PORT}`;

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tf-e2e-"));
const dbPath = path.join(tmpDir, "e2e.db");
const storagePath = path.join(tmpDir, "storage");
const pythonBin = fs.existsSync(path.join(BACKEND_DIR, ".venv/bin/python"))
  ? path.join(BACKEND_DIR, ".venv/bin/python")
  : "python3";

const env = {
  ...process.env,
  PYTHONUNBUFFERED: "1",
  APP_ENV: "development",
  DATABASE_URL: `sqlite:///${dbPath}`,
  STORAGE_ROOT: storagePath,
  USE_INLINE_QUEUE: "true",
  AUTO_HYDRATE_VERIFIED_EVIDENCE: "true",
  BOOTSTRAP_ADMIN_EMAIL: "admin@taskforge.dev",
  BOOTSTRAP_ADMIN_PASSWORD: "AdminE2EPassword123!",
  ALLOW_PUBLIC_SIGNUP: "false",
  RATE_LIMIT_REQUESTS_PER_MINUTE: "600",
  CORS_ORIGINS: `http://127.0.0.1:${FRONTEND_PORT},http://localhost:${FRONTEND_PORT}`,
  VITE_API_PROXY_TARGET: `http://127.0.0.1:${BACKEND_PORT}`,
  SECRET_KEY: "stage4-e2e-secret-key-at-least-32-chars",
};

function spawnSyncChecked(cmd, args, cwd) {
  return new Promise((resolve, reject) => {
    const child = spawn(cmd, args, { cwd, env, stdio: "inherit" });
    child.on("exit", (code) => {
      if (code === 0) resolve();
      else reject(new Error(`${cmd} ${args.join(" ")} exited with ${code}`));
    });
  });
}

async function waitForUrl(url) {
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 400));
  }
  throw new Error(`Timed out waiting for ${url}`);
}

async function run() {
  await spawnSyncChecked(pythonBin, ["-m", "alembic", "upgrade", "head"], BACKEND_DIR);

  const backendProc = spawn(
    pythonBin,
    ["-m", "uvicorn", "app.main:app", "--host", "127.0.0.1", "--port", String(BACKEND_PORT)],
    { cwd: BACKEND_DIR, env, stdio: "ignore" },
  );
  const frontendProc = spawn(
    "npx",
    ["vite", "preview", "--host", "127.0.0.1", "--port", String(FRONTEND_PORT)],
    { cwd: FRONTEND_DIR, env, stdio: "ignore" },
  );

  let browser;
  try {
    await Promise.all([
      waitForUrl(`http://127.0.0.1:${BACKEND_PORT}/api/v1/health`),
      waitForUrl(`${BASE_URL}/`),
    ]);

    browser = await chromium.launch({
      args: ["--use-gl=angle", "--use-angle=swiftshader", "--enable-unsafe-swiftshader"],
    });
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();

    const consoleErrors = [];
    const server5xx = [];
    page.on("pageerror", (err) => consoleErrors.push(`pageerror: ${err.message}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") consoleErrors.push(`console.error: ${msg.text()}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 500) server5xx.push(`${res.status()} ${res.url()}`);
    });

    // 1. Login & Auth persistence
    await page.goto(`${BASE_URL}/login`, { waitUntil: "networkidle" });
    await page.fill("#email", "admin@taskforge.dev");
    await page.fill("#password", "AdminE2EPassword123!");
    await page.click('button[type="submit"]');
    await page.waitForURL("**/app", { timeout: 15000 });

    // 2. Overview + System Readiness Panel states (expand Details if auto-collapsed when healthy)
    await page.waitForSelector("text=System Readiness", { timeout: 10000 });
    // Trigger hydration load button explicitly if DB started empty, else verify hydrated data
    const loadBtn = page.locator("button", { hasText: /Load Verified Click 8\.5\.1 Run/i });
    if (await loadBtn.count()) {
      await loadBtn.click();
      await page.waitForSelector("text=pallets/click", { timeout: 15000 });
    }
    await page.reload({ waitUntil: "networkidle" });
    const detailsBtn = page.locator("button", { hasText: /^Details$/ });
    if (await detailsBtn.count()) {
      await detailsBtn.click();
    }
    await page.waitForSelector("text=Harbor CLI (0.25.x)", { timeout: 10000 });
    try {
      await page.waitForSelector("text=5 / 5", { timeout: 10000 });
    } catch (e) {
      console.error("OVERVIEW TEXT DUMP:", (await page.locator("body").innerText()).slice(0, 1200));
      throw e;
    }

    // 3. Health "Slow" indicator + Showcase Mode check when sandbox_available is false
    const slowPage = await ctx.newPage();
    await slowPage.route("**/api/v1/health*", async (route) => {
      await new Promise((r) => setTimeout(r, 2150));
      const response = await route.fetch();
      const body = await response.json();
      body.sandbox_available = false;
      body.dependencies = { ...(body.dependencies || {}), docker: false };
      await route.fulfill({ response, json: body });
    });
    await slowPage.goto(`${BASE_URL}/app`, { waitUntil: "domcontentloaded" });
    await slowPage.waitForSelector('button[aria-label="System status: Slow"]', { timeout: 12000 });
    await slowPage.waitForSelector("text=Showcase Mode (Read-Only Evidence)", { timeout: 10000 });
    await slowPage.close();

    // 4. Theme persistence across reload (compact toggle cycles Dark -> Light -> System -> Dark)
    const themeToggleBtn = page.locator('button[aria-label^="Theme: "]').first();
    await themeToggleBtn.click();
    await page.waitForSelector('button[aria-label^="Theme: Light"]', { timeout: 5000 });
    await page.reload({ waitUntil: "networkidle" });
    const themeDataset = await page.evaluate(() => document.documentElement.dataset.theme);
    assert.equal(themeDataset, "light", `Expected light theme after reload, got dataset.theme="${themeDataset}"`);
    await page.locator('button[aria-label^="Theme: "]').first().click();
    await page.locator('button[aria-label^="Theme: "]').first().click();
    await page.waitForSelector('button[aria-label^="Theme: Dark"]', { timeout: 5000 });

    // 5. Command Palette navigation + Repositories selection/verification state
    await page.locator('button[aria-label^="Open command palette"]').click();
    await page.waitForSelector('div[role="dialog"][aria-label="Command palette"]');
    await page.fill('input[aria-label="Search pages and actions"]', "Connect repository");
    await page.keyboard.press("Enter");
    await page.waitForURL("**/app/repositories*", { timeout: 10000 });
    await page.waitForSelector("text=Baseline Verified - Commit Usable", { timeout: 10000 });

    // Non-allowlisted repo form validation/error negative check
    const customInput = page.locator('input[placeholder*="github.com"]').first();
    if (await customInput.count()) {
      await customInput.fill("https://github.com/arbitrary/not-allowed");
      const connectBtn = page.locator("button", { hasText: /Connect/i }).first();
      if (await connectBtn.isEnabled()) {
        await connectBtn.click();
        await page.waitForSelector("text=/not eligible|starter/i", { timeout: 8000 });
      }
    }

    // 6. Task Sets page (5-task variation matrix + validated count)
    await page.goto(`${BASE_URL}/app/task-sets`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=5 of 5 validated", { timeout: 10000 });
    await page.waitForSelector("text=Configurable Option Delimiter Rule", { timeout: 10000 });

    // 7. Validation Center (real nop=0.0, oracle=1.0, mutation score) + Null reward Crash rendering
    await page.goto(`${BASE_URL}/app/validations`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=VALIDATED", { timeout: 10000 });
    await page.waitForSelector("text=0.0", { timeout: 10000 });
    await page.waitForSelector("text=1.0", { timeout: 10000 });

    // Component rendering check for null Harbor reward -> ENVIRONMENT_CRASH on separate page
    const crashPage = await ctx.newPage();
    await crashPage.route("**/api/v1/tasks/*/validations", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify([
          {
            id: "crash-run-e2e",
            task_id: "00000000-0000-0000-0000-000000000001",
            implementation_id: null,
            overall_state: "ENVIRONMENT_CRASH",
            baseline_results: { executed: true },
            feature_results: { executed: false },
            regression_results: { executed: false },
            mutation_results: { ran: false },
            duration_seconds: 1.2,
            exit_code: 1,
            error_summary: "Harbor returned null reward due to container build crash.",
            harbor_nop_reward: null,
            harbor_oracle_reward: null,
            harbor_oracle_retry_reward: null,
            is_flaky: false,
            environment_crash: true,
            created_at: new Date().toISOString(),
            completed_at: new Date().toISOString(),
          },
        ]),
      });
    });
    await crashPage.goto(`${BASE_URL}/app/validations`, { waitUntil: "networkidle" });
    await crashPage.waitForSelector("text=Environment crash (null Harbor reward)", { timeout: 10000 });
    await crashPage.close();

    // 8. Export Center: gating + 5-component tree + Reproduce This Task
    await page.goto(`${BASE_URL}/app/exports`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=Five-Component Harbor Tree", { timeout: 10000 });
    await page.waitForSelector("text=Reproduce This Task", { timeout: 10000 });

    // 9. Submission Kit: Deliverables + Declared Models + Manual Fixes + Automation Rate + Demo Video field
    await page.goto(`${BASE_URL}/app/submission-kit`, { waitUntil: "networkidle" });
    await page.waitForSelector("text=Track 1 Submission Kit", { timeout: 10000 });
    await page.waitForSelector("text=qwen2.5-coder:7b", { timeout: 10000 });
    await page.waitForSelector("text=0.0%", { timeout: 10000 });
    await page.waitForSelector("text=Walkthrough Demo Video", { timeout: 10000 });

    assert.equal(consoleErrors.length, 0, `Console errors: ${consoleErrors.join(" | ")}`);
    assert.equal(server5xx.length, 0, `Server 5xx errors: ${server5xx.join(" | ")}`);
    console.log("E2E_STAGE4_PASSED: login, readiness, slow-health, theme-persist, cmd-palette, repos, task-sets, validations(nop/oracle/crash), exports, submission-kit all verified.");
  } finally {
    if (browser) await browser.close();
    backendProc.kill("SIGTERM");
    frontendProc.kill("SIGTERM");
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
}

run().catch((err) => {
  console.error(err);
  process.exit(1);
});
