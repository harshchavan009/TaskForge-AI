import { lazy, Suspense, useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Container,
  FileArchive,
  FileCode2,
  GitCommitHorizontal,
  Layers,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { PublicLayout } from "../components/layout/PublicLayout";
import { Badge, Button, Card } from "../components/ui";
import { AmbientBackground } from "../components/three/AmbientBackground";
import { Forge3DErrorBoundary } from "../components/three/Forge3DErrorBoundary";
import { ForgeLineFallback } from "../components/three/ForgeLineFallback";
import { useWebGLCapability } from "../lib/webgl";

const ForgeLineCanvas = lazy(() => import("../components/three/ForgeLineCanvas"));

const PIPELINE_STEPS = [
  {
    id: "ingest",
    code: "01",
    shortLabel: "Snapshot",
    label: "1. Immutable Snapshot",
    summary:
      "Clones public HTTPS GitHub repositories, pins the exact 40-character commit SHA, and locks snapshot permissions read-only.",
    artifact: "snapshot_key: <repo_id>/<commit_sha> (read-only)",
    guardrail:
      "Blocks non-HTTPS URLs, credentials in URLs, git option injection, and symlink escapes.",
  },
  {
    id: "analyze",
    code: "02",
    shortLabel: "AST Graph",
    label: "2. AST & Tree-sitter Analysis",
    summary:
      "Extracts language breakdowns, manifest dependencies, module import edges, HTTP endpoints, and test inventories.",
    artifact: "RepoAnalysis: module_graph, api_endpoints, test_inventory, detected_commands",
    guardrail:
      "Operates read-only against the immutable snapshot without executing untrusted repository code.",
  },
  {
    id: "synthesize",
    code: "03",
    shortLabel: "Task Spec",
    label: "3. Task Specification & Deduplication",
    summary:
      "Identifies grounded feature opportunities, generates requirements and acceptance criteria, and flags duplicate or overlapping tasks.",
    artifact: "Task: starting_commit_sha, requirements[], acceptance_criteria[], duplicate_check",
    guardrail:
      "Requires explicit human review (approve or reject) before downstream pipeline validation.",
  },
  {
    id: "implement",
    code: "04",
    shortLabel: "Patch",
    label: "4. Reference Patch & Feature Tests",
    summary:
      "Applies candidate implementation edits and newly authored feature tests inside an isolated temporary working copy.",
    artifact: "ReferenceImplementation: patch_diff, test_patch_diff, review_warnings[]",
    guardrail:
      "Scans generated code for syntax errors, eval/exec, shell=True, and hardcoded secrets.",
  },
  {
    id: "validate",
    code: "05",
    shortLabel: "Sandbox",
    label: "5. Docker Sandbox Validation",
    summary:
      "Verifies baseline pass, pre-implementation fail-to-pass behavior, post-implementation feature pass, and full regression pass inside Docker.",
    artifact: "ValidationRun: overall_state (PASSED | FAILED | BLOCKED | INCOMPLETE), raw_log",
    guardrail:
      "Non-root user (65534:65534), network disabled, read-only rootfs, CPU/memory/PID limits, strict command allowlist.",
  },
  {
    id: "export",
    code: "06",
    shortLabel: "Export",
    label: "6. Adapter Validation & Export",
    summary:
      "Validates package completeness against the task interface adapter, scrubs backend secrets, and writes a SHA-256 verified ZIP archive.",
    artifact:
      "taskforge-export.zip: manifest.json, task_spec.md, patches, validation_evidence.json",
    guardrail: "Blocks export with HTTP 422 if any artifact or PASSED validation evidence is missing.",
  },
];

const ARCHITECTURE_PILLARS = [
  {
    icon: GitCommitHorizontal,
    title: "Immutable Snapshots",
    description:
      "Original clones remain read-only at a pinned 40-character SHA. Agents only modify disposable working copies.",
  },
  {
    icon: FileCode2,
    title: "AST + Tree-sitter",
    description:
      "Builds real module dependency graphs, endpoint inventories, and test discovery across Python, JS, and TS.",
  },
  {
    icon: Container,
    title: "Docker Validation",
    description:
      "Models never certify their own patches. Pass or fail comes from non-root, network-disabled container runs.",
  },
  {
    icon: ShieldCheck,
    title: "Gated Exports",
    description:
      "Incomplete tasks are blocked from export. Valid packages stream as SHA-256 verified ZIP bundles via adapter.",
  },
];

export function MarketingPage() {
  const [selectedStepIndex, setSelectedStepIndex] = useState(0);
  const [manualSelection, setManualSelection] = useState(false);
  const [mountLiveCanvas, setMountLiveCanvas] = useState(false);
  const heroRef = useRef<HTMLElement>(null);
  const explorerRef = useRef<HTMLDivElement>(null);
  const { canRender3D, reason, reducedMotion, maxDpr } = useWebGLCapability();

  useEffect(() => {
    if (!canRender3D) {
      setMountLiveCanvas(false);
      return;
    }
    const timer = window.setTimeout(() => setMountLiveCanvas(true), 60);
    return () => window.clearTimeout(timer);
  }, [canRender3D]);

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

  const showVideoUnderlay = !reducedMotion && reason !== "Save-Data enabled";
  const fallbackNode = (
    <ForgeLineFallback
      activeStageIndex={selectedStepIndex}
      reason={reason || undefined}
      transparentVideoBackdrop={showVideoUnderlay && !canRender3D}
    />
  );

  return (
    <PublicLayout>
      {/* Hero section featuring full-bleed Foundry instrument viewport on desktop */}
      <section ref={heroRef} className="border-b border-border bg-canvas py-8 sm:py-12">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="relative overflow-hidden rounded-[12px] border border-border-strong bg-[#0B0D0F] shadow-card">
            {/* Full-bleed desktop 3D + ambient video layer */}
            <div className="lg:absolute lg:inset-0">
              <div className="relative h-[300px] w-full sm:h-[360px] lg:h-full">
                <div className="absolute inset-0 z-0 opacity-80">
                  <AmbientBackground variant="hero" />
                </div>
                <div className="relative z-[1] h-full w-full">
                  {canRender3D && mountLiveCanvas ? (
                    <Forge3DErrorBoundary fallback={fallbackNode}>
                      <Suspense fallback={fallbackNode}>
                        <ForgeLineCanvas activeStageIndex={selectedStepIndex} maxDpr={maxDpr} />
                      </Suspense>
                    </Forge3DErrorBoundary>
                  ) : (
                    fallbackNode
                  )}
                </div>
              </div>
            </div>

            {/* Protective contrast scrim so headline remains crisp over WebGL edge light */}
            <div
              className="pointer-events-none hidden lg:block lg:absolute lg:inset-0 lg:z-[2]"
              style={{
                background:
                  "linear-gradient(90deg, rgba(11,13,15,0.97) 0%, rgba(11,13,15,0.94) 44%, rgba(11,13,15,0.58) 60%, rgba(11,13,15,0.08) 78%)",
              }}
            />

            {/* Foreground editorial column */}
            <div className="relative z-10 max-w-xl space-y-5 p-6 sm:p-10 lg:min-h-[520px] lg:py-14">
              <div className="flex flex-wrap items-center gap-2">
                <span className="inline-flex items-center gap-1.5 rounded-[6px] border border-[rgba(232,134,58,0.4)] bg-[rgba(232,134,58,0.14)] px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-[#E8863A]">
                  <Layers className="h-3.5 w-3.5" />
                  <span>Coding Task Factory</span>
                </span>
                <span className="rounded-[6px] border border-[rgba(236,228,214,0.16)] bg-[#12161A]/80 px-2.5 py-1 font-mono text-[11px] text-[#A39E93]">
                  6-Stage Pipeline Illustration
                </span>
              </div>

              <h1 className="font-sans text-[32px] font-semibold leading-[1.1] tracking-[-0.02em] text-[#ECE6DA] sm:text-[40px] sm:leading-[44px]">
                From Real Codebases to Verified AI Engineering Benchmarks.
              </h1>

              <p className="text-[15px] leading-[24px] text-[#C8C2B6]">
                TaskForge AI turns public GitHub repositories into reproducible software engineering
                benchmark tasks. Every task package pins a starting commit SHA, pairs requirements
                with a reference patch and feature tests, executes validation inside an isolated
                Docker sandbox, and exports through a swappable interface adapter.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <Link to="/app">
                  <Button size="lg">
                    <span>Open Workspace</span>
                    <ArrowRight className="h-4 w-4" />
                  </Button>
                </Link>
                <Link to="/docs">
                  <Button
                    size="lg"
                    variant="secondary"
                    className="border-[rgba(236,228,214,0.2)] bg-[#181D22] text-[#ECE6DA] hover:bg-[#20262C]"
                  >
                    <span>Read Documentation</span>
                  </Button>
                </Link>
              </div>

              {/* Compact interactive stage rail switcher */}
              <div className="pt-4">
                <div className="mb-2 flex items-center justify-between font-mono text-[11px] uppercase tracking-wider text-[#A39E93]">
                  <span>Stage Focus: {activeStep.label}</span>
                  {manualSelection && !reducedMotion ? (
                    <button
                      type="button"
                      onClick={() => setManualSelection(false)}
                      className="text-[#E8863A] underline-offset-2 hover:underline"
                    >
                      Resume scroll sync
                    </button>
                  ) : null}
                </div>
                <div className="grid grid-cols-3 gap-1.5 sm:grid-cols-6">
                  {PIPELINE_STEPS.map((step, index) => {
                    const active = index === selectedStepIndex;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => handleSelectStage(index)}
                        className={`rounded-[6px] border px-2 py-1.5 text-left font-mono text-[11px] transition-colors duration-150 ${
                          active
                            ? "border-[#E8863A] bg-[rgba(232,134,58,0.16)] text-[#ECE6DA]"
                            : "border-[rgba(236,228,214,0.14)] bg-[#12161A]/85 text-[#A39E93] hover:border-[rgba(236,228,214,0.28)] hover:text-[#ECE6DA]"
                        }`}
                      >
                        <span className="block text-[10px] text-[#E8863A]">{step.code}</span>
                        <span className="block truncate">{step.shortLabel}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Pipeline Contract Explorer */}
      <section ref={explorerRef} className="border-b border-border py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="overflow-hidden rounded-[12px] border border-border-strong bg-surface-1 shadow-card">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border bg-surface-2 px-5 py-3.5">
              <div className="flex items-center gap-2.5 font-mono text-[13px] font-medium text-ink-primary">
                <Terminal className="h-4 w-4 text-ember-text" />
                <span>Interactive Pipeline Contract Explorer</span>
              </div>
              <span className="font-mono text-[12px] text-ink-secondary">
                Select a stage to inspect artifacts, security boundaries, and camera target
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

                <div className="rounded-[8px] border border-border bg-canvas p-4">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Persisted Output Artifact
                  </div>
                  <div className="mt-1.5 font-mono text-[13px] leading-[20px] text-tungsten">
                    {activeStep.artifact}
                  </div>
                </div>

                <div className="rounded-[8px] border border-border bg-canvas p-4">
                  <div className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    Enforced Security & Isolation Control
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

      {/* Architectural Pillars */}
      <section className="py-12 sm:py-16">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[12px] uppercase tracking-wider text-ember-text">
                Architecture Boundaries
              </div>
              <h2 className="mt-1 text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
                Engineered for deterministic benchmark truth
              </h2>
            </div>
            <span className="font-mono text-[12px] text-ink-secondary">
              Zero synthetic pass states. Every verdict comes from sandbox execution.
            </span>
          </div>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {ARCHITECTURE_PILLARS.map((pillar) => {
              const Icon = pillar.icon;
              return (
                <Card key={pillar.title} className="flex flex-col justify-between p-5">
                  <div>
                    <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                      <Icon className="h-4 w-4" strokeWidth={1.5} />
                    </div>
                    <h3 className="mt-4 text-[16px] font-semibold text-ink-primary">
                      {pillar.title}
                    </h3>
                    <p className="mt-2 text-[14px] leading-[22px] text-ink-secondary">
                      {pillar.description}
                    </p>
                  </div>
                </Card>
              );
            })}
          </div>

          <Card className="mt-8 flex flex-wrap items-center justify-between gap-4 p-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-[16px] font-semibold text-ink-primary">
                <FileArchive className="h-4 w-4 text-ember-text" strokeWidth={1.5} />
                <span>Ready to inspect a real repository?</span>
              </div>
              <p className="text-[14px] text-ink-secondary">
                Sign in or create an engineer account to connect a public GitHub repository and run
                the pipeline.
              </p>
            </div>
            <Link to="/login">
              <Button size="md">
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
