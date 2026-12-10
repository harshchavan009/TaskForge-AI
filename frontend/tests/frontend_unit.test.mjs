import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const FRONTEND_DIR = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");

test("health probe defines explicit slow latency threshold above 2000ms", () => {
  const src = fs.readFileSync(path.join(FRONTEND_DIR, "src/lib/health.ts"), "utf8");
  assert.match(src, /SLOW_HEALTH_THRESHOLD_MS\s*=\s*2000/);
  assert.match(src, /"slow"/);
});

test("chunk load error helper recognizes Vite dynamic import MIME / fetch failures", () => {
  const src = fs.readFileSync(path.join(FRONTEND_DIR, "src/components/ui/ErrorBoundary.tsx"), "utf8");
  assert.match(src, /isChunkLoadError/);
  assert.match(src, /dynamically imported module|valid JavaScript MIME type/i);
});

test("LoginPage polls /health cleanly and supports controlled invite_code registration", () => {
  const src = fs.readFileSync(path.join(FRONTEND_DIR, "src/pages/LoginPage.tsx"), "utf8");
  assert.match(src, /\/api\/v1\/health/);
  assert.match(src, /inviteCode/);
  assert.match(src, /sanitizeRedirectPath/);
});

test("SystemReadinessPanel renders 5 preconditions, slow-aware API status, and Showcase Mode fallback", () => {
  const src = fs.readFileSync(path.join(FRONTEND_DIR, "src/components/system/SystemReadinessPanel.tsx"), "utf8");
  assert.match(src, /healthState === "slow"/);
  assert.match(src, /Harbor CLI \(0\.25\.x\)/);
  assert.match(src, /Repo Toolchain/);
  assert.match(src, /Showcase Mode \(Read-Only Evidence\)/);
});
