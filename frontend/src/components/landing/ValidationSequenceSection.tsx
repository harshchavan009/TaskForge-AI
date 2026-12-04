import { Lock, ShieldAlert, ShieldCheck, TerminalSquare } from "lucide-react";
import { Badge, Card } from "../ui";

const SANDBOX_CONTROLS = [
  {
    flag: "Three Starter Repos Only",
    title: "Strict upstream benchmark allowlist",
    detail: "Only pallets/click (pytest), colinhacks/zod (vitest), and open-source-parsers/jsoncpp (ctest) are permitted.",
  },
  {
    flag: "--network none",
    title: "Offline hermetic evaluation",
    detail: "Harbor environments isolate agent, solution, and verifier execution cleanly with network access disabled.",
  },
  {
    flag: "nop -> 0.0 / oracle -> 1.0",
    title: "Dual Harbor trial verification",
    detail: "Every task runs against untouched baseline (nop) and reference patch (oracle) inside Docker containers.",
  },
  {
    flag: "Null -> Environment crash",
    title: "Explicit crash vs fail distinction",
    detail: "Missing or non-finite verifier rewards never coerce to 0.0; they surface transparently as Environment crash.",
  },
  {
    flag: "Docker-Only Execution",
    title: "No host fallback on Docker outage",
    detail: "If the Docker daemon is unreachable, baseline and Harbor runs fail closed rather than executing on host.",
  },
  {
    flag: "Real fail_to_pass + pass_to_pass",
    title: "Zero fabricated test manifests",
    detail: "Test lists are extracted solely from real baseline and solution container runs with secret scrubbing prior to export.",
  },
];

export function ValidationSequenceSection() {
  return (
    <>
      <section className="border-b border-border bg-surface-1/35 py-16 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[12px] uppercase tracking-wider text-ember-text">
                How Harbor Validation Works
              </div>
              <h2 className="mt-1.5 text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
                Dual nop and oracle container passes before any task enters the set
              </h2>
            </div>
            <Badge tone="success">Harbor 0.25.x Verified</Badge>
          </div>

          <Card className="p-6">
            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                <div className="grid grid-cols-4 gap-4 border-b border-border pb-4">
                  {[
                    { name: "1. Pinned Starter", sub: "40-char base_commit", icon: TerminalSquare },
                    { name: "2. Harbor Package", sub: "instruction.md + patch + tests", icon: ShieldCheck },
                    { name: "3. Docker Sandbox", sub: "net:none + non-root", icon: Lock },
                    { name: "4. Reward Gate", sub: "nop=0.0 | oracle=1.0", icon: ShieldAlert },
                  ].map((actor) => {
                    const Icon = actor.icon;
                    return (
                      <div
                        key={actor.name}
                        className="rounded-[8px] border border-border-strong bg-surface-2 px-3.5 py-2.5"
                      >
                        <div className="flex items-center gap-2 text-[13px] font-semibold text-ink-primary">
                          <Icon className="h-3.5 w-3.5 text-ember-text" strokeWidth={1.5} />
                          <span>{actor.name}</span>
                        </div>
                        <div className="mt-0.5 font-mono text-[11px] text-ink-tertiary">
                          {actor.sub}
                        </div>
                      </div>
                    );
                  })}
                </div>

                <div className="mt-4 space-y-3 font-mono text-[12px]">
                  {[
                    {
                      step: "Phase 01",
                      title: "Baseline Verification on Clean Commit",
                      route: "Starter Repo -> Docker Build & Test",
                      expectation: "Expected: build + all existing tests pass cleanly",
                      tone: "border-verified/40 text-verified",
                    },
                    {
                      step: "Phase 02",
                      title: "Harbor Baseline Pass (nop Agent)",
                      route: "Untouched Container -> Tests",
                      expectation: "Expected reward: 0.0 (feature fails, regressions pass)",
                      tone: "border-ember/40 text-ember-text",
                    },
                    {
                      step: "Phase 03",
                      title: "Harbor Reference Pass (oracle Agent x2)",
                      route: "solve.sh -> Tests -> Verifier",
                      expectation: "Expected reward: 1.0 on both runs (no flakiness)",
                      tone: "border-verified/40 text-verified",
                    },
                    {
                      step: "Phase 04",
                      title: "Mutation Testing & Quality Gates",
                      route: "AST Mutants -> Docker Test Runner",
                      expectation: "Records real kill rate, alignment, and novelty status",
                      tone: "border-tungsten/40 text-tungsten",
                    },
                  ].map((row) => (
                    <div
                      key={row.step}
                      className="grid grid-cols-12 items-center gap-3 rounded-[8px] border border-border bg-canvas/85 px-4 py-3"
                    >
                      <div className="col-span-2">
                        <span
                          className={`inline-block rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${row.tone}`}
                        >
                          {row.step}
                        </span>
                      </div>
                      <div className="col-span-4 font-sans text-[13.5px] font-medium text-ink-primary">
                        {row.title}
                      </div>
                      <div className="col-span-3 text-[11.5px] text-ink-secondary">{row.route}</div>
                      <div className="col-span-3 text-right text-[11.5px] text-ink-primary">
                        {row.expectation}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        </div>
      </section>

      <section className="border-b border-border bg-canvas py-16 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="font-mono text-[12px] uppercase tracking-wider text-verified">
                Docker & Harbor Isolation
              </div>
              <h2 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
                Reproducible starter benchmarks verified inside containers
              </h2>
              <p className="text-[15px] leading-[24px] text-ink-secondary">
                TaskForge generates five substantively distinct feature or behavior-change tasks per starter repository and verifies every package with Harbor 0.25.x commands in isolated containers.
              </p>
              <div className="rounded-[8px] border border-border-strong bg-surface-1/78 p-4 font-mono text-[12px] leading-[20px] text-ink-secondary backdrop-blur-[20px]">
                <div className="text-[11px] uppercase tracking-wider text-ink-tertiary">
                  Standard Verification Invocation
                </div>
                <div className="mt-1.5 text-ink-primary">
                  harbor run -p ./out/task-01 -a nop -k 1 -o ./out/jobs --no-delete -y
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-7">
              {SANDBOX_CONTROLS.map((control) => (
                <Card key={control.flag} className="p-5">
                  <div className="font-mono text-[11.5px] font-semibold text-ember-text">
                    {control.flag}
                  </div>
                  <h3 className="mt-1.5 text-[15px] font-semibold text-ink-primary">
                    {control.title}
                  </h3>
                  <p className="mt-1 text-[13.5px] leading-[20px] text-ink-secondary">
                    {control.detail}
                  </p>
                </Card>
              ))}
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
