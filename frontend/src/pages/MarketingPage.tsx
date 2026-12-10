import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  Activity,
  ArrowRight,
  FileArchive,
  Layers,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { PublicLayout } from "../components/layout/PublicLayout";
import { Badge, Button, Card } from "../components/ui";
import { AmbientBackground } from "../components/three/AmbientBackground";
import { Forge3DErrorBoundary } from "../components/three/Forge3DErrorBoundary";
import { ForgeLineFallback } from "../components/three/ForgeLineFallback";
import { CapabilitiesBento } from "../components/landing/CapabilitiesBento";
import { ValidationSequenceSection } from "../components/landing/ValidationSequenceSection";
import { useLiveHealth } from "../lib/health";
import { usePreferences } from "../lib/preferences";
import { useTheme } from "../lib/theme";
import { useWebGLCapability } from "../lib/webgl";

const ForgeLineCanvas = lazy(() => import("../components/three/ForgeLineCanvas"));

const PIPELINE_STEPS = [
  {
    id: "baseline",
    code: "01",
    shortLabel: "Baseline",
    label: "1. Snapshot & baseline verification",
    summary:
      "Connects an eligible starter repository (pallets/click, colinhacks/zod, or open-source-parsers/jsoncpp), pins a 40-character base_commit, and verifies build plus existing tests in Docker.",
    artifact: "Pinned base_commit + Docker build & baseline test pass logs",
    guardrail:
      "Rejects arbitrary or unsupported repos; refuses host execution when Docker is offline.",
  },
  {
    id: "analysis",
    code: "02",
    shortLabel: "Analysis",
    label: "2. Analysis",
    summary:
      "Indexes AST modules, manifests, dependencies, and the native test inventory using Tree-sitter without running untrusted code.",
    artifact: "Module graph, dependency list, and regression test inventory",
    guardrail: "Read-only static inspection over immutable commit snapshots.",
  },
  {
    id: "variation",
    code: "03",
    shortLabel: "Variation",
    label: "3. Variation planning",
    summary:
      "Plans 5 substantively distinct feature or behavior-change tasks per starter repository across orthogonal rules, interactions, and target files.",
    artifact: "Five-row variation matrix + upstream novelty check",
    guardrail: "Rejects surface rewording and out-of-scope bug-fix tasks.",
  },
  {
    id: "instruction",
    code: "04",
    shortLabel: "instruction.md",
    label: "4. Instruction (instruction.md)",
    summary:
      "Generates self-contained requirements and acceptance criteria formatted as instruction.md, the only file visible to the evaluated AI system.",
    artifact: "instruction.md (specification-only, zero code leak)",
    guardrail: "Verifies reference diffs and test bodies never leak into instruction.md.",
  },
  {
    id: "solution",
    code: "05",
    shortLabel: "Solution",
    label: "5. Solution and tests",
    summary:
      "Authors clean reference implementation diffs (solution/solve.sh) alongside hermetic feature tests matching pytest, vitest, or ctest.",
    artifact: "solution/patch.diff, solution/solve.sh, tests/feature.patch",
    guardrail: "Blocks outbound network requests and external credential usage in tests.",
  },
  {
    id: "package",
    code: "06",
    shortLabel: "Package Build",
    label: "6. Package build",
    summary:
      "Builds standard Harbor 0.25.x folders containing instruction.md, solution/, tests/, environment/Dockerfile, and task.toml with base_commit.",
    artifact: "task.toml, environment/Dockerfile, fail_to_pass.json, pass_to_pass.json",
    guardrail: "Derives fail_to_pass and pass_to_pass strictly from real container runs.",
  },
  {
    id: "harbor",
    code: "07",
    shortLabel: "Harbor Validation",
    label: "7. Harbor validation (nop, oracle)",
    summary:
      "Runs Harbor baseline (nop, expected reward 0.0) and reference (oracle, expected reward 1.0 twice) to verify fail-to-pass and determinism.",
    artifact: "Harbor job results, trial rewards, and execution logs",
    guardrail: "Flags null rewards as Environment crash; rejects nop > 0.0 or oracle != 1.0.",
  },
  {
    id: "gates",
    code: "08",
    shortLabel: "Quality Gates",
    label: "8. Quality gates (mutation, novelty, alignment)",
    summary:
      "Executes Docker AST mutation testing, instruction-test symbol alignment checks, and upstream default-branch novelty verification.",
    artifact: "Mutation kill rate, alignment report, and novelty evidence",
    guardrail: "Displays mutation metrics only when Docker mutation tests actually ran.",
  },
  {
    id: "export",
    code: "09",
    shortLabel: "Export",
    label: "9. Export",
    summary:
      "Packages verified Harbor task folders, per-task evidence, declarations, and Submission Kit deliverables for reproducible grading.",
    artifact: "Harbor task ZIP archives, manifest.json, TECHNICAL_EXPLANATION.md",
    guardrail: "Blocks export with an explicit checklist whenever any gate remains unmet.",
  },
];

export function MarketingPage() {
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const [manualSelection, setManualSelection] = useState(false);
  const [mountLiveCanvas, setMountLiveCanvas] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const explorerRef = useRef<HTMLDivElement>(null);
  const { canRender3D, reason, reducedMotion, maxDpr } = useWebGLCapability();
  const { ambientEnabled } = usePreferences();
  const { resolvedTheme } = useTheme();
  const isLight = resolvedTheme === "light";
  const liveHealth = useLiveHealth(8000);

  useEffect(() => {
    if (!canRender3D || !ambientEnabled) {
      setMountLiveCanvas(false);
      return;
    }
    const timer = window.setTimeout(() => setMountLiveCanvas(true), 60);
    return () => window.clearTimeout(timer);
  }, [canRender3D, ambientEnabled]);

  const activeStep = PIPELINE_STEPS[selectedStepIndex] || PIPELINE_STEPS[0];

  // Restrained scroll synchronization between the hero section and the contract explorer
  useEffect(() => {
    if (reducedMotion || manualSelection) return;

    let rafId = 0;
    const updateFromScroll = () => {
      rafId = 0;
      const heroEl = heroRef.current;
      const explorerEl = explorerRef.current;
      if (!heroEl || !explorerEl) return;

      const scrollY = window.scrollY;
      const triggerSpan = Math.max(260, heroEl.offsetHeight * 0.65);
      const progress = Math.max(0, Math.min(0.999, scrollY / triggerSpan));
      const stageFromScroll = Math.min(
        PIPELINE_STEPS.length - 1,
        Math.floor(progress * PIPELINE_STEPS.length),
      );
      setSelectedStepIndex((prev) => (prev === stageFromScroll ? prev : stageFromScroll));
    };

    const handleScroll = () => {
      if (rafId) return;
      rafId = window.requestAnimationFrame(updateFromScroll);
    };

    window.addEventListener("scroll", handleScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", handleScroll);
      if (rafId) window.cancelAnimationFrame(rafId);
    };
  }, [reducedMotion, manualSelection]);

  function handleSelectStage(index: number) {
    setManualSelection(true);
    setSelectedStepIndex(index);
  }

  const showVideoUnderlay = !reducedMotion && ambientEnabled && reason !== "Save-Data enabled";
  const fallbackNode = (
    <ForgeLineFallback
      activeStageIndex={selectedStepIndex}
      reason={(!ambientEnabled ? "3D disabled by user" : reason) || undefined}
      transparentVideoBackdrop={showVideoUnderlay && !canRender3D}
      showCaption={false}
    />
  );

  return (
    <PublicLayout overlayHeader>
      {/* Full-viewport 100dvh full-bleed hero with centered headline and clear right-side 3D showcase */}
      <section
        ref={heroRef}
        className={`relative isolate flex min-h-[calc(100dvh-1rem)] w-full items-center overflow-hidden border-b border-border py-20 ${
          isLight ? "bg-[#F2ECE0]" : "bg-[#0B0D10]"
        }`}
      >
        {/* Full-bleed base video + live WebGL canvas layer */}
        <div className="absolute inset-0 z-0 overflow-hidden">
          <div className="absolute inset-0 z-0 opacity-95">
            <AmbientBackground variant="hero" enabled={ambientEnabled} />
          </div>
          {canRender3D && mountLiveCanvas && ambientEnabled ? (
            <div className="relative z-[1] h-full w-full">
              <Forge3DErrorBoundary fallback={fallbackNode}>
                <Suspense fallback={fallbackNode}>
                  <ForgeLineCanvas activeStageIndex={selectedStepIndex} maxDpr={maxDpr} />
                </Suspense>
              </Forge3DErrorBoundary>
            </div>
          ) : !showVideoUnderlay ? (
            <div className="relative z-[1] h-full w-full">{fallbackNode}</div>
          ) : null}
        </div>

        {/* Single scoped Hero illustration caption */}
        <div
          className={`pointer-events-none absolute bottom-4 right-4 z-20 inline-flex items-center gap-2 rounded-[8px] border px-3 py-1.5 font-mono text-[11px] backdrop-blur-md ${
            isLight
              ? "border-border-strong bg-surface-1/88 text-ink-primary"
              : "border-[rgba(240,226,200,0.18)] bg-[#0B0D10]/82 text-[#F1E9DA]"
          }`}
        >
          <ShieldCheck className="h-3.5 w-3.5 text-ember-text" />
          <span>Pipeline illustration | {activeStep.shortLabel}</span>
        </div>

        {/* Theme-matched directional vignette enforcing WCAG AA contrast over hero text */}
        <div
          className="pointer-events-none absolute inset-0 z-[2]"
          aria-hidden="true"
          style={{
            background: isLight
              ? "linear-gradient(90deg, rgba(242,236,224,0.95) 0%, rgba(242,236,224,0.88) 40%, rgba(242,236,224,0.34) 60%, rgba(242,236,224,0.02) 84%)"
              : "linear-gradient(90deg, rgba(11,13,16,0.94) 0%, rgba(11,13,16,0.84) 38%, rgba(11,13,16,0.34) 58%, rgba(11,13,16,0.04) 84%)",
          }}
        />

        {/* Foreground editorial column */}
        <div className="relative z-10 mx-auto w-full max-w-[1440px] px-5 sm:px-8">
          <div className="max-w-2xl space-y-5">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-[8px] border border-ember/40 bg-ember/12 px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-ember-text">
                <Layers className="h-3.5 w-3.5" />
                <span>Coding Task Factory</span>
              </span>
            </div>

            <h1 className="font-sans text-[34px] font-semibold leading-[1.08] tracking-[-0.02em] text-ink-primary sm:text-[46px] sm:leading-[52px]">
              From Starter Repositories to Harbor 0.25.x Coding Task Suites.
            </h1>

            <p className="max-w-xl text-[15px] leading-[24px] text-ink-secondary">
              TaskForge AI generates five distinct feature and behavior-change benchmark tasks from
              verified commits of pallets/click, colinhacks/zod, and open-source-parsers/jsoncpp,
              validates both nop (0.0) and oracle (1.0) Harbor trials inside Docker, and runs
              mutation quality gates before export.
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-1">
              <Link to="/app">
                <Button size="lg">
                  <span>Open Workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/docs">
                <Button size="lg" variant="secondary">
                  <span>Read Documentation</span>
                </Button>
              </Link>
            </div>

            {/* Non-truncated interactive stage rail switcher */}
            <div className="pt-4">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px] uppercase tracking-wider text-ink-secondary">
                <span>Stage Focus: {activeStep.label}</span>
                {manualSelection && !reducedMotion ? (
                  <button
                    type="button"
                    onClick={() => setManualSelection(false)}
                    className="text-ember-text underline-offset-2 hover:underline"
                  >
                    Resume scroll sync
                  </button>
                ) : null}
              </div>
              <div className="flex flex-wrap gap-2">
                {PIPELINE_STEPS.map((step, index) => {
                  const active = index === selectedStepIndex;
                  return (
                    <button
                      key={step.id}
                      type="button"
                      onClick={() => handleSelectStage(index)}
                      className={`inline-flex items-center gap-2 whitespace-nowrap rounded-[8px] border px-3 py-2 text-left font-mono text-[12px] backdrop-blur-md transition-colors duration-150 ${
                        active
                          ? "border-ember bg-ember/15 text-ink-primary"
                          : "border-border-strong bg-surface-1/78 text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
                      }`}
                    >
                      <span className="text-[11px] text-ember-text">{step.code}</span>
                      <span>{step.shortLabel}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Live /api/v1/health Telemetry Strip (Real Browser Probe Only) */}
      <section
        aria-label="Live backend telemetry"
        className="border-b border-border bg-surface-1/78 py-3 backdrop-blur-[20px]"
      >
        <div className="mx-auto flex max-w-[1440px] flex-wrap items-center justify-between gap-3 px-5 font-mono text-[12px] sm:px-8">
          <div className="flex flex-wrap items-center gap-3">
            <span className="inline-flex items-center gap-2 font-medium text-ink-primary">
              <span
                className={`h-2 w-2 rounded-[2px] ${
                  liveHealth.state === "online"
                    ? "bg-verified"
                    : liveHealth.state === "slow" || liveHealth.state === "degraded"
                      ? "bg-warning"
                      : liveHealth.state === "unreachable"
                        ? "bg-danger"
                        : "bg-ink-tertiary"
                }`}
                aria-hidden="true"
              />
              <span>
                API:{" "}
                {liveHealth.state === "online"
                  ? "Online"
                  : liveHealth.state === "slow"
                    ? "Slow"
                    : liveHealth.state === "degraded"
                      ? "Degraded"
                      : liveHealth.state === "unreachable"
                        ? "Backend unreachable"
                        : "Checking"}
              </span>
            </span>

            {liveHealth.health ? (
              <>
                <span className="text-border-strong">|</span>
                <span className="text-ink-secondary">
                  env: {liveHealth.health.environment}
                </span>
                <span className="text-border-strong">|</span>
                <span
                  className={liveHealth.health.database_ok ? "text-verified" : "text-danger"}
                >
                  db: {liveHealth.health.database_ok ? "ok" : "down"}
                </span>
                {liveHealth.health.version ? (
                  <>
                    <span className="text-border-strong">|</span>
                    <span className="text-ink-secondary">
                      v{liveHealth.health.version}
                    </span>
                  </>
                ) : null}
              </>
            ) : null}
          </div>

          <div className="flex items-center gap-3 text-ink-secondary">
            <Activity className="h-3.5 w-3.5 text-ember-text" strokeWidth={1.5} />
            <span className="tabular-nums">
              {liveHealth.latencyMs !== null
                ? `RTT ${liveHealth.latencyMs} ms`
                : "RTT --"}
            </span>
          </div>
        </div>
      </section>

      {/* Capabilities Asymmetric Bento Grid */}
      <CapabilitiesBento />

      {/* Interactive Pipeline Contract Explorer */}
      <section ref={explorerRef} className="border-b border-border bg-canvas py-16 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
          <div className="overflow-hidden rounded-[12px] border border-border-strong bg-surface-1/78 shadow-card backdrop-blur-[20px]">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2/85 px-5 py-3.5">
              <div className="flex items-center gap-2.5 font-mono text-[13px] font-medium text-ink-primary">
                <Terminal className="h-4 w-4 text-ember-text" />
                <span>Interactive Pipeline Contract Explorer</span>
              </div>
              <span className="font-mono text-[12px] text-ink-secondary">
                Select a stage to inspect its inputs, artifacts, and safety boundaries
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="border-b border-border p-3.5 lg:col-span-5 lg:border-b-0 lg:border-r">
                <div className="space-y-1.5" role="tablist" aria-label="Pipeline contract stages">
                  {PIPELINE_STEPS.map((step, index) => {
                    const active = index === selectedStepIndex;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        role="tab"
                        aria-selected={active}
                        onClick={() => handleSelectStage(index)}
                        className={`relative flex w-full items-center justify-between rounded-[8px] border px-3.5 py-2.5 text-left text-[14px] font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
                          active
                            ? "border-ember/60 bg-surface-3 text-ink-primary"
                            : "border-transparent text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
                        }`}
                      >
                        {active ? (
                          <span
                            className="absolute inset-y-2 left-0 w-[3px] rounded-r-[2px] bg-ember"
                            aria-hidden="true"
                          />
                        ) : null}
                        <span className="pl-1">{step.label}</span>
                        <span
                          className={`font-mono text-[11px] uppercase tracking-wider ${
                            active ? "text-ink-primary" : "text-ink-secondary"
                          }`}
                        >
                          {active ? "SELECTED" : "VIEW"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4 p-6 lg:col-span-7" role="tabpanel">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h2 className="text-[20px] font-semibold leading-[28px] tracking-[-0.015em] text-ink-primary">
                    {activeStep.label}
                  </h2>
                  <Badge tone="ember">STAGE {activeStep.code}</Badge>
                </div>

                <p className="text-[15px] leading-[24px] text-ink-secondary">
                  {activeStep.summary}
                </p>

                <div className="rounded-[8px] border border-border bg-canvas/85 p-4">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Persisted Output Artifact
                  </div>
                  <div className="mt-1.5 font-mono text-[13px] leading-[20px] text-tungsten">
                    {activeStep.artifact}
                  </div>
                </div>

                <div className="rounded-[8px] border border-border bg-canvas/85 p-4">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Enforced Security and Isolation Control
                  </div>
                  <div className="mt-1.5 text-[14px] leading-[22px] text-verified">
                    {activeStep.guardrail}
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* How Validation Works + Concrete Security & Isolation Controls */}
      <ValidationSequenceSection />

      {/* Bottom Workspace CTA */}
      <section className="bg-canvas py-14 sm:py-16">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
          <Card className="flex flex-wrap items-center justify-between gap-4 p-6 sm:p-8">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[17px] font-semibold text-ink-primary">
                <FileArchive className="h-4 w-4 text-ember-text" strokeWidth={1.5} />
                <span>Ready to inspect a real repository?</span>
              </div>
              <p className="text-[14.5px] text-ink-secondary">
                Sign in or create an engineer account to connect a public GitHub repository and run
                the pipeline.
              </p>
            </div>
            <Link to="/login">
              <Button size="md" variant="secondary">
                <span>Sign In to TaskForge</span>
                <ArrowRight className="h-4 w-4" />
              </Button>
            </Link>
          </Card>
        </div>
      </section>
    </PublicLayout>
  );
}
