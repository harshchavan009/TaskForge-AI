import { useState } from "react";
import { Link } from "react-router-dom";
import {
  ArrowRight,
  Container,
  FileArchive,
  FileCode2,
  GitCommitHorizontal,
  ShieldCheck,
  Terminal,
} from "lucide-react";
import { PublicLayout } from "../components/layout/PublicLayout";
import { Button } from "../components/ui/Button";
import { Badge } from "../components/ui/Badge";

const PIPELINE_STEPS = [
  {
    id: "ingest",
    label: "1. Immutable Snapshot",
    summary: "Clones public HTTPS GitHub repositories, pins the exact 40-character commit SHA, and locks snapshot permissions read-only.",
    artifact: "snapshot_key: <repo_id>/<commit_sha> (read-only)",
    guardrail: "Blocks non-HTTPS URLs, credentials in URLs, git option injection, and symlink escapes.",
  },
  {
    id: "analyze",
    label: "2. AST & Tree-sitter Analysis",
    summary: "Extracts language breakdowns, manifest dependencies, module import edges, HTTP endpoints, and test inventories.",
    artifact: "RepoAnalysis: module_graph, api_endpoints, test_inventory, detected_commands",
    guardrail: "Operates read-only against the immutable snapshot without executing untrusted repository code.",
  },
  {
    id: "synthesize",
    label: "3. Task Specification & Deduplication",
    summary: "Identifies grounded feature opportunities, generates requirements and acceptance criteria, and flags duplicate or overlapping tasks.",
    artifact: "Task: starting_commit_sha, requirements[], acceptance_criteria[], duplicate_check",
    guardrail: "Requires explicit human review (approve or reject) before downstream pipeline validation.",
  },
  {
    id: "implement",
    label: "4. Reference Patch & Feature Tests",
    summary: "Applies candidate implementation edits and newly authored feature tests inside an isolated temporary working copy.",
    artifact: "ReferenceImplementation: patch_diff, test_patch_diff, review_warnings[]",
    guardrail: "Scans generated code for syntax errors, eval/exec, shell=True, and hardcoded secrets.",
  },
  {
    id: "validate",
    label: "5. Docker Sandbox Validation",
    summary: "Verifies baseline pass, pre-implementation fail-to-pass behavior, post-implementation feature pass, and full regression pass inside Docker.",
    artifact: "ValidationRun: overall_state (PASSED | FAILED | BLOCKED | INCOMPLETE), raw_log",
    guardrail: "Non-root user (65534:65534), network disabled, read-only rootfs, CPU/memory/PID limits, strict command allowlist.",
  },
  {
    id: "export",
    label: "6. Adapter Validation & Export",
    summary: "Validates package completeness against the task interface adapter, scrubs backend secrets, and writes a SHA-256 verified ZIP archive.",
    artifact: "taskforge-export.zip: manifest.json, task_spec.md, patches, validation_evidence.json",
    guardrail: "Blocks export with HTTP 422 if any artifact or PASSED validation evidence is missing.",
  },
];

export function MarketingPage() {
  const [selectedStepId, setSelectedStepId] = useState(PIPELINE_STEPS[0].id);
  const activeStep = PIPELINE_STEPS.find((s) => s.id === selectedStepId) || PIPELINE_STEPS[0];

  return (
    <PublicLayout>
      <section className="border-b border-border py-16 sm:py-20">
        <div className="mx-auto max-w-6xl px-4 sm:px-6">
          <div className="max-w-3xl space-y-5">
            <Badge tone="info">Coding Task Factory</Badge>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-100 sm:text-4xl">
              From Real Codebases to Verified AI Engineering Benchmarks.
            </h1>
            <p className="text-sm leading-relaxed text-slate-300 sm:text-base">
              TaskForge AI turns public GitHub repositories into reproducible software engineering benchmark tasks. Every task package pins a starting commit SHA, pairs requirements with a reference patch and feature tests, executes validation inside an isolated Docker sandbox, and exports through a swappable interface adapter.
            </p>
            <div className="flex flex-wrap items-center gap-3 pt-2">
              <Link to="/app">
                <Button size="md">
                  <span>Open Workspace</span>
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </Link>
              <Link to="/docs">
                <Button size="md" variant="secondary">
                  <span>Read Documentation</span>
                </Button>
              </Link>
            </div>
          </div>

          <div className="mt-12 rounded-lg border border-border bg-surface">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-3">
              <div className="flex items-center gap-2 font-mono text-xs text-slate-300">
                <Terminal className="h-4 w-4 text-accent" />
                <span>Interactive Pipeline Contract Explorer</span>
              </div>
              <span className="font-mono text-[11px] text-slate-400">
                Select a stage to inspect artifacts and security boundaries
              </span>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-12">
              <div className="border-b border-border p-3 lg:col-span-5 lg:border-b-0 lg:border-r">
                <div className="space-y-1.5">
                  {PIPELINE_STEPS.map((step) => {
                    const active = step.id === activeStep.id;
                    return (
                      <button
                        key={step.id}
                        type="button"
                        onClick={() => setSelectedStepId(step.id)}
                        className={`flex w-full items-center justify-between rounded-md border px-3 py-2 text-left text-xs font-medium transition-colors ${
                          active
                            ? "border-accent bg-elevated text-slate-100"
                            : "border-transparent text-slate-400 hover:bg-slate-800/50 hover:text-slate-200"
                        }`}
                      >
                        <span>{step.label}</span>
                        <span className="font-mono text-[10px] text-slate-500">
                          {active ? "SELECTED" : "VIEW"}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-4 p-5 lg:col-span-7">
                <div>
                  <h2 className="text-sm font-semibold text-slate-100">{activeStep.label}</h2>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-300">
                    {activeStep.summary}
                  </p>
                </div>
                <div className="rounded-md border border-slate-800 bg-canvas p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Persisted Output Artifact
                  </div>
                  <div className="mt-1 font-mono text-xs text-sky-300">{activeStep.artifact}</div>
                </div>
                <div className="rounded-md border border-slate-800 bg-canvas p-3">
                  <div className="font-mono text-[10px] uppercase tracking-wider text-slate-500">
                    Enforced Security & Isolation Control
                  </div>
                  <div className="mt-1 text-xs text-emerald-300">{activeStep.guardrail}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="py-14">
        <div className="mx-auto grid max-w-6xl grid-cols-1 gap-6 px-4 sm:grid-cols-2 sm:px-6 lg:grid-cols-4">
          <div className="rounded-lg border border-border bg-surface p-5">
            <GitCommitHorizontal className="h-5 w-5 text-accent" />
            <h3 className="mt-3 text-sm font-semibold text-slate-100">Immutable Snapshots</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Original clones remain read-only at a pinned 40-character SHA. Agents only touch disposable working copies.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-surface p-5">
            <FileCode2 className="h-5 w-5 text-accent" />
            <h3 className="mt-3 text-sm font-semibold text-slate-100">AST + Tree-sitter</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Builds real module dependency graphs, endpoint inventories, and test discovery across Python, JS, and TS.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-surface p-5">
            <Container className="h-5 w-5 text-accent" />
            <h3 className="mt-3 text-sm font-semibold text-slate-100">Docker Validation</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Models never certify their own patches. Pass or fail comes from non-root, network-disabled container runs.
            </p>
          </div>
          <div className="rounded-lg border border-border bg-surface p-5">
            <ShieldCheck className="h-5 w-5 text-accent" />
            <h3 className="mt-3 text-sm font-semibold text-slate-100">Gated Exports</h3>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-400">
              Incomplete tasks are blocked from export. Valid packages stream as SHA-256 verified ZIP bundles via adapter.
            </p>
          </div>
        </div>

        <div className="mx-auto mt-10 max-w-6xl px-4 sm:px-6">
          <div className="flex flex-wrap items-center justify-between gap-4 rounded-lg border border-border bg-surface p-6">
            <div className="space-y-1">
              <div className="flex items-center gap-2 text-sm font-semibold text-slate-100">
                <FileArchive className="h-4 w-4 text-accent" />
                <span>Ready to inspect a real repository?</span>
              </div>
              <p className="text-xs text-slate-400">
                Sign in or create an engineer account to connect a public GitHub repository and run the pipeline.
              </p>
            </div>
            <Link to="/login">
              <Button>Sign In to TaskForge</Button>
            </Link>
          </div>
        </div>
      </section>
    </PublicLayout>
  );
}
