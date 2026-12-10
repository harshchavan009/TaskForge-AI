import { Container, FileArchive, FileCode2, GitCommitHorizontal, ListChecks, Trophy } from "lucide-react";
import { Card } from "../ui";

export function CapabilitiesBento() {
  return (
    <section className="border-b border-border bg-canvas py-16 sm:py-20">
      <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
        <div className="mb-10 flex flex-wrap items-end justify-between gap-4">
          <div>
            <div className="font-mono text-[12px] uppercase tracking-wider text-ember-text">
              Capabilities Architecture
            </div>
            <h2 className="mt-1.5 text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary sm:text-[32px] sm:leading-[38px]">
              Engineered for deterministic benchmark truth
            </h2>
          </div>
          <span className="font-mono text-[12px] text-ink-secondary">
            Zero synthetic pass states. Every verdict comes from sandbox execution.
          </span>
        </div>

        <div className="grid grid-cols-1 gap-4 md:grid-cols-12">
          {/* Tile 1: Large 7-col Immutable Snapshots */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-7">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                  <GitCommitHorizontal className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  01 / Starter Repositories
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                Three Starter Codebases at Verified Commits
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Clones only pallets/click (pytest), colinhacks/zod (vitest), or open-source-parsers/jsoncpp (ctest), pins a 40-character base_commit, and verifies build plus tests in Docker.
              </p>
            </div>

            {/* Technical Commit Pinning SVG Diagram */}
            <div className="mt-6 rounded-[8px] border border-border bg-canvas/85 p-3.5">
              <svg
                viewBox="0 0 540 92"
                className="h-20 w-full"
                role="img"
                aria-label="Immutable commit pinning flow diagram"
              >
                <line x1="58" y1="46" x2="254" y2="46" stroke="var(--accent-ember)" strokeWidth="2.5" />
                <line x1="286" y1="46" x2="438" y2="46" stroke="var(--border-strong)" strokeWidth="2" />

                <circle cx="52" cy="46" r="7" fill="var(--surface-2)" stroke="var(--accent-tungsten)" strokeWidth="2" />
                <text x="52" y="24" textAnchor="middle" fill="var(--text-tertiary)" fontSize="10" fontFamily="Geist Mono, monospace">
                  git clone
                </text>
                <text x="52" y="74" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontFamily="Geist Mono, monospace">
                  https only
                </text>

                <circle cx="270" cy="46" r="10" fill="var(--accent-ember)" />
                <circle cx="270" cy="46" r="16" fill="none" stroke="var(--accent-ember)" strokeOpacity="0.4" strokeWidth="1.5" />
                <text x="270" y="22" textAnchor="middle" fill="var(--accent-ember-text)" fontSize="10.5" fontWeight="600" fontFamily="Geist Mono, monospace">
                  PIN SHA: 4f8a91c2e901
                </text>
                <text x="270" y="76" textAnchor="middle" fill="var(--text-secondary)" fontSize="10" fontFamily="Geist Mono, monospace">
                  chmod read-only
                </text>

                <rect x="438" y="30" width="76" height="32" rx="6" fill="var(--surface-2)" stroke="var(--accent-verified)" strokeWidth="1.5" />
                <text x="476" y="50" textAnchor="middle" fill="var(--accent-verified)" fontSize="10" fontWeight="600" fontFamily="Geist Mono, monospace">
                  TMP COPY
                </text>
              </svg>
            </div>
          </Card>

          {/* Tile 2: 5-col AST & Tree-sitter */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                  <FileCode2 className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  02 / Static Graph
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                AST and Tree-sitter Indexing
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Extracts real module import edges, public API symbols, and existing test targets without
                executing untrusted repository code.
              </p>
            </div>

            <div className="mt-6 rounded-[8px] border border-border bg-canvas/85 p-3.5">
              <svg
                viewBox="0 0 360 96"
                className="h-24 w-full"
                role="img"
                aria-label="AST module dependency graph illustration"
              >
                <line x1="88" y1="48" x2="140" y2="24" stroke="var(--border-strong)" strokeWidth="1.5" />
                <line x1="88" y1="48" x2="140" y2="72" stroke="var(--border-strong)" strokeWidth="1.5" />
                <line x1="216" y1="24" x2="268" y2="48" stroke="var(--accent-ember)" strokeWidth="1.8" />
                <line x1="216" y1="72" x2="268" y2="48" stroke="var(--accent-verified)" strokeWidth="1.5" />

                <rect x="18" y="36" width="70" height="24" rx="5" fill="var(--surface-2)" stroke="var(--accent-tungsten)" strokeWidth="1.2" />
                <text x="53" y="52" textAnchor="middle" fill="var(--text-primary)" fontSize="9.5" fontFamily="Geist Mono, monospace">routes.py</text>

                <rect x="140" y="12" width="76" height="24" rx="5" fill="var(--surface-2)" stroke="var(--accent-ember)" strokeWidth="1.4" />
                <text x="178" y="28" textAnchor="middle" fill="var(--text-primary)" fontSize="9.5" fontFamily="Geist Mono, monospace">engine.py</text>

                <rect x="140" y="60" width="76" height="24" rx="5" fill="var(--surface-2)" stroke="var(--accent-verified)" strokeWidth="1.2" />
                <text x="178" y="76" textAnchor="middle" fill="var(--text-primary)" fontSize="9.5" fontFamily="Geist Mono, monospace">test_api.py</text>

                <rect x="268" y="36" width="74" height="24" rx="5" fill="var(--surface-2)" stroke="var(--accent-ember)" strokeWidth="1.5" />
                <text x="305" y="52" textAnchor="middle" fill="var(--accent-ember-text)" fontSize="9.5" fontWeight="600" fontFamily="Geist Mono, monospace">ast_graph</text>
              </svg>
            </div>
          </Card>

          {/* Tile 3: 5-col Human-Gated Task Specification */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-5">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                  <ListChecks className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  03 / Review Gate
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                Grounded Specs and Deduplication
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Pairs candidate opportunities with explicit requirements, acceptance criteria, and
                similarity screening before reviewer approval.
              </p>
            </div>

            <div className="mt-6 flex items-center justify-between rounded-[8px] border border-border bg-canvas/85 px-4 py-3 font-mono text-[11.5px]">
              <div className="space-y-1">
                <div className="text-ink-tertiary">review_status</div>
                <div className="text-verified">approved -&gt; validated</div>
              </div>
              <div className="rounded-[6px] border border-border-strong bg-surface-2 px-2.5 py-1 text-ink-secondary">
                dup_check: cosine
              </div>
            </div>
          </Card>

          {/* Tile 4: 7-col Docker Sandbox Validation */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-7">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-verified">
                  <Container className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  04 / Harbor Dual Trials
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                nop (0.0) &amp; oracle (1.0) Harbor Validation
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Models never self-certify. Every task runs untouched nop (expected 0.0) and reference oracle twice (expected 1.0), exposing null rewards honestly as Environment crash.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: "Baseline nop", code: "reward 0.0", tone: "text-ember-text border-ember/35" },
                { label: "Oracle x2", code: "reward 1.0", tone: "text-verified border-verified/35" },
                { label: "Null Reward", code: "Env crash", tone: "text-danger border-danger/35" },
                { label: "Mutation Gate (Illustration)", code: "Docker kill%", tone: "text-verified border-verified/35" },
              ].map((cell) => (
                <div
                  key={cell.label}
                  className={`rounded-[8px] border bg-canvas/85 px-3 py-2.5 font-mono ${cell.tone}`}
                >
                  <div className="text-[10.5px] uppercase tracking-wider text-ink-tertiary">
                    {cell.label}
                  </div>
                  <div className="mt-1 text-[12px] font-semibold">{cell.code}</div>
                </div>
              ))}
            </div>
            <p className="mt-3 font-mono text-[11px] text-ink-tertiary">
              Illustration of validation states — live nop/oracle rewards and AST mutation kill rates are measured per run inside Docker.
            </p>
          </Card>

          {/* Tile 5: 6-col Gated ZIP Exports */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-6">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                  <FileArchive className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  05 / Harbor 0.25.x Package
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                Five-Component Harbor Bundles
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Incomplete tasks or unmet gates block export automatically. Validated packages ship with scrubbed secrets and real container-derived test lists.
              </p>
            </div>
            <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11.5px] text-ink-secondary">
              {["instruction.md", "solution/solve.sh", "tests/fail_to_pass.json", "environment/Dockerfile", "task.toml"].map(
                (file) => (
                  <span
                    key={file}
                    className="rounded-[6px] border border-border bg-canvas/85 px-2.5 py-1 text-tungsten"
                  >
                    {file}
                  </span>
                ),
              )}
            </div>
          </Card>

          {/* Tile 6: 6-col Variation Matrix & Mutation */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-6">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                  <Trophy className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  06 / Variation &amp; Quality Gates
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                Five Distinct Tasks + Quality Gates
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Plans five orthogonal feature and behavior-change tasks per repository, rejects bug fixes and surface rewording, and tracks automation rate plus manual fixes.
              </p>
            </div>
            <div className="mt-5 flex items-center justify-between rounded-[8px] border border-border bg-canvas/85 px-3.5 py-2.5 font-mono text-[11.5px] text-ink-secondary">
              <span>Reward Formula</span>
              <span className="tabular-nums text-ink-primary">regress fail: 0.0 | all pass: 1.0</span>
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}
