import { Lock, ShieldAlert, ShieldCheck, TerminalSquare } from "lucide-react";
import { Badge, Card } from "../ui";

const SANDBOX_CONTROLS = [
  {
    flag: "--user 65534:65534",
    title: "Unprivileged UID/GID execution",
    detail: "Every sandbox container runs as nobody (65534:65534) with no host user mapping.",
  },
  {
    flag: "--network none",
    title: "Network egress disabled",
    detail: "Container networking is disabled by default so candidate code cannot phone home.",
  },
  {
    flag: "--read-only + tmpfs noexec",
    title: "Read-only root filesystem",
    detail: "Rootfs is read-only with bounded /tmp (rw,noexec,nosuid,size=256m) and writable /workspace only.",
  },
  {
    flag: "--cap-drop ALL + no-new-privileges",
    title: "Capabilities stripped & PID-capped",
    detail: "Linux capabilities are dropped (--cap-drop ALL), --pids-limit 128, and CPU/memory caps enforced.",
  },
  {
    flag: "Fail-Closed Daemon Check",
    title: "No host fallback on Docker outage",
    detail: "If the Docker daemon is unreachable, validation returns BLOCKED rather than running untrusted code on host.",
  },
  {
    flag: "Secret Scrubbing + HTTPS Allowlist",
    title: "Clean export & safe repository clones",
    detail: "Blocks credentials in Git URLs and git option injection, and scrubs sensitive patterns prior to export.",
  },
];

export function ValidationSequenceSection() {
  return (
    <>
      {/* How Validation Works: Sequence Diagram */}
      <section className="border-b border-border bg-surface-1/35 py-16 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
          <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
            <div>
              <div className="font-mono text-[12px] uppercase tracking-wider text-ember-text">
                How Validation Works
              </div>
              <h2 className="mt-1.5 text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
                Four-step sandbox sequence before any task can export
              </h2>
            </div>
            <Badge tone="success">Fail-Closed Verification</Badge>
          </div>

          <Card className="p-6">
            <div className="overflow-x-auto">
              <div className="min-w-[680px]">
                {/* Sequence Actor Headers */}
                <div className="grid grid-cols-4 gap-4 border-b border-border pb-4">
                  {[
                    { name: "1. Pinned Snapshot", sub: "sha:<40-char>", icon: TerminalSquare },
                    { name: "2. Orchestrator", sub: "Pre-flight + Diffs", icon: ShieldCheck },
                    { name: "3. Docker Sandbox", sub: "65534:65534 | net:none", icon: Lock },
                    { name: "4. Verdict Store", sub: "ValidationRun + Log", icon: ShieldAlert },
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

                {/* Sequence Steps */}
                <div className="mt-4 space-y-3 font-mono text-[12px]">
                  {[
                    {
                      step: "Phase 01",
                      title: "Baseline Suite on Clean Snapshot",
                      route: "Snapshot -> Orchestrator -> Docker Sandbox",
                      expectation: "Expected: exit_code == 0 (healthy starting commit)",
                      tone: "border-verified/40 text-verified",
                    },
                    {
                      step: "Phase 02",
                      title: "Feature Tests Before Implementation Patch",
                      route: "Test Patch -> Docker Sandbox",
                      expectation: "Expected: exit_code != 0 (fail-to-pass signal proof)",
                      tone: "border-ember/40 text-ember-text",
                    },
                    {
                      step: "Phase 03",
                      title: "Reference Implementation + Feature Tests Applied",
                      route: "Code Patch + Test Patch -> Docker Sandbox",
                      expectation: "Expected: exit_code == 0 inside isolated runtime",
                      tone: "border-verified/40 text-verified",
                    },
                    {
                      step: "Phase 04",
                      title: "Full Regression Suite & Log Capture",
                      route: "Docker Sandbox -> Verdict Store",
                      expectation: "Persists PASSED | FAILED | BLOCKED | INCOMPLETE + raw log",
                      tone: "border-tungsten/40 text-tungsten",
                    },
                  ].map((row) => (
                    <div
                      key={row.step}
                      className="grid grid-cols-12 items-center gap-3 rounded-[8px] border border-border bg-canvas/85 px-4 py-3"
                    >
                      <div className="col-span-2">
                        <span className={`inline-block rounded-[6px] border px-2 py-0.5 text-[11px] font-semibold ${row.tone}`}>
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

      {/* Security & Isolation Concrete Controls */}
      <section className="border-b border-border bg-canvas py-16 sm:py-20">
        <div className="mx-auto max-w-[1440px] px-5 sm:px-8">
          <div className="grid grid-cols-1 gap-8 lg:grid-cols-12">
            <div className="space-y-4 lg:col-span-5">
              <div className="font-mono text-[12px] uppercase tracking-wider text-verified">
                Security and Isolation
              </div>
              <h2 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
                Sandboxed container flags, never marketing hand-waving
              </h2>
              <p className="text-[15px] leading-[24px] text-ink-secondary">
                Evaluating generated patches means running arbitrary code from public repositories.
                TaskForge enforces concrete Docker runtime flags on every execution and blocks
                evaluation cleanly when the container daemon is absent.
              </p>
              <div className="rounded-[8px] border border-border-strong bg-surface-1/78 p-4 font-mono text-[12px] leading-[20px] text-ink-secondary backdrop-blur-[20px]">
                <div className="text-[11px] uppercase tracking-wider text-ink-tertiary">
                  Command Built by sandbox.py
                </div>
                <div className="mt-1.5 text-ink-primary">
                  docker run --rm --user 65534:65534 --pids-limit 128 --cap-drop ALL --security-opt
                  no-new-privileges:true --read-only --network none
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:col-span-7">
              {SANDBOX_CONTROLS.map((control) => (
                <Card key={control.flag} className="p-4.5 p-5">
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
