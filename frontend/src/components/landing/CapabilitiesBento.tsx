import { Container, FileArchive, FileCode2, GitCommitHorizontal, ListChecks, Trophy } from "lucide-react";
import { Card } from "../ui";

export function CapabilitiesBento() {
  return (
    <section className="border-b border-border bg-canvas py-16 sm:py-20">
      <div className="mx-auto max-w-6xl px-4 sm:px-6">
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
                  01 / Immutable Git Pinning
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                Immutable Commit Snapshots
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Public HTTPS GitHub clones resolve to an exact 40-character SHA and lock permissions
                read-only. Agents mutate disposable temporary copies only, never the source baseline.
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
                <line x1="36" y1="46" x2="504" y2="46" stroke="currentColor" className="text-border-strong" strokeWidth="2" />
                <line x1="36" y1="46" x2="270" y2="46" stroke="#E8863A" strokeWidth="2.5" />

                <circle cx="52" cy="46" r="7" fill="#181D22" stroke="#8FA3B8" strokeWidth="2" />
                <text x="52" y="24" textAnchor="middle" fill="currentColor" className="text-ink-tertiary" fontSize="10" fontFamily="Geist Mono, monospace">
                  git clone
                </text>
                <text x="52" y="74" textAnchor="middle" fill="currentColor" className="text-ink-secondary" fontSize="10" fontFamily="Geist Mono, monospace">
                  https only
                </text>

                <circle cx="270" cy="46" r="10" fill="#E8863A" />
                <circle cx="270" cy="46" r="16" fill="none" stroke="#E8863A" strokeOpacity="0.35" strokeWidth="1.5" />
                <text x="270" y="22" textAnchor="middle" fill="#E8863A" fontSize="10.5" fontWeight="600" fontFamily="Geist Mono, monospace">
                  PIN SHA: 4f8a91c2e901
                </text>
                <text x="270" y="76" textAnchor="middle" fill="currentColor" className="text-ink-secondary" fontSize="10" fontFamily="Geist Mono, monospace">
                  chmod read-only
                </text>

                <rect x="442" y="30" width="66" height="32" rx="6" fill="rgba(79,184,154,0.12)" stroke="#4FB89A" strokeWidth="1.5" />
                <text x="475" y="50" textAnchor="middle" fill="#4FB89A" fontSize="10" fontWeight="600" fontFamily="Geist Mono, monospace">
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
                Extracts real module import edges, REST endpoints, and existing test targets without
                executing untrusted repository code.
              </p>
            </div>

            <div className="mt-6 rounded-[8px] border border-border bg-canvas/85 p-3.5">
              <svg
                viewBox="0 0 360 92"
                className="h-20 w-full"
                role="img"
                aria-label="AST module dependency graph illustration"
              >
                <line x1="72" y1="46" x2="180" y2="24" stroke="#8FA3B8" strokeOpacity="0.6" strokeWidth="1.5" />
                <line x1="72" y1="46" x2="180" y2="68" stroke="#8FA3B8" strokeOpacity="0.6" strokeWidth="1.5" />
                <line x1="180" y1="24" x2="292" y2="46" stroke="#E8863A" strokeWidth="1.8" />
                <line x1="180" y1="68" x2="292" y2="46" stroke="#4FB89A" strokeWidth="1.5" />

                <rect x="24" y="34" width="66" height="24" rx="5" fill="#181D22" stroke="#8FA3B8" strokeWidth="1.2" />
                <text x="57" y="50" textAnchor="middle" fill="#ECE6DA" fontSize="9.5" fontFamily="Geist Mono, monospace">routes.py</text>

                <rect x="145" y="12" width="72" height="24" rx="5" fill="#181D22" stroke="#E8863A" strokeWidth="1.4" />
                <text x="181" y="28" textAnchor="middle" fill="#ECE6DA" fontSize="9.5" fontFamily="Geist Mono, monospace">engine.py</text>

                <rect x="145" y="56" width="72" height="24" rx="5" fill="#181D22" stroke="#4FB89A" strokeWidth="1.2" />
                <text x="181" y="72" textAnchor="middle" fill="#ECE6DA" fontSize="9.5" fontFamily="Geist Mono, monospace">test_api.py</text>

                <rect x="268" y="34" width="68" height="24" rx="5" fill="rgba(232,134,58,0.14)" stroke="#E8863A" strokeWidth="1.5" />
                <text x="302" y="50" textAnchor="middle" fill="#E8863A" fontSize="9.5" fontFamily="Geist Mono, monospace">ast_graph</text>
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
                  04 / Container Truth
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                Fail-to-Pass Docker Validation
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Models never self-certify. Every candidate patch runs baseline tests, pre-patch
                feature failure check, patched feature verification, and full regression suite
                inside an isolated container.
              </p>
            </div>

            <div className="mt-6 grid grid-cols-2 gap-2.5 sm:grid-cols-4">
              {[
                { label: "Baseline", code: "exit 0", tone: "text-verified border-verified/35" },
                { label: "Pre-Patch", code: "fail->pass", tone: "text-ember-text border-ember/35" },
                { label: "Feature", code: "exit 0", tone: "text-verified border-verified/35" },
                { label: "Regression", code: "exit 0", tone: "text-verified border-verified/35" },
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
          </Card>

          {/* Tile 5: 6-col Gated ZIP Exports */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-6">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                  <FileArchive className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  05 / Adapter Export
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                SHA-256 Verified Export Bundles
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Incomplete packages or missing validation evidence are blocked with HTTP 422. Ready
                bundles scrub secrets and seal manifest, diffs, and logs into a downloadable ZIP.
              </p>
            </div>
            <div className="mt-5 flex flex-wrap gap-2 font-mono text-[11.5px] text-ink-secondary">
              {["manifest.json", "task_spec.md", "reference.patch", "validation_evidence.json"].map(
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

          {/* Tile 6: 6-col Agent Benchmarks */}
          <Card className="group flex flex-col justify-between p-6 hover:border-border-strong md:col-span-6">
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-3">
                <div className="inline-flex h-9 w-9 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ember-text">
                  <Trophy className="h-4 w-4" strokeWidth={1.5} />
                </div>
                <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                  06 / Evaluation Harness
                </span>
              </div>
              <h3 className="text-[18px] font-semibold tracking-[-0.015em] text-ink-primary">
                Reproducible Model Leaderboards
              </h3>
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Evaluate multiple models or manual patches against identical pinned commit baselines
                and inspect pass rates, failure categories, and raw container logs.
              </p>
            </div>
            <div className="mt-5 flex items-center justify-between rounded-[8px] border border-border bg-canvas/85 px-3.5 py-2.5 font-mono text-[11.5px] text-ink-secondary">
              <span>Pass Rate Formula</span>
              <span className="tabular-nums text-ink-primary">passed / executed_runs</span>
            </div>
          </Card>
        </div>
      </div>
    </section>
  );
}
