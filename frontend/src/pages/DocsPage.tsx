import { PublicLayout } from "../components/layout/PublicLayout";
import { Badge, Card, CopyButton } from "../components/ui";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "reproduce", label: "How to Reproduce" },
  { id: "quickstart", label: "Docker Compose Stack" },
  { id: "sandbox", label: "Sandbox & Security" },
  { id: "harbor", label: "Harbor 0.25.x Format" },
];

function CodeSnippet({ code, label = "Shell" }: { code: string; label?: string }) {
  return (
    <div className="min-w-0 max-w-full overflow-hidden rounded-[8px] border border-border-strong bg-canvas">
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-3.5 py-2">
        <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
          {label}
        </span>
        <CopyButton value={code} label="Copy" />
      </div>
      <pre className="max-w-full overflow-x-auto p-4 font-mono text-[13px] leading-[21px] text-ink-primary">
        {code}
      </pre>
    </div>
  );
}

export function DocsPage() {
  return (
    <PublicLayout>
      <div className="mx-auto grid w-full max-w-6xl grid-cols-1 gap-8 overflow-x-hidden px-4 py-10 sm:px-6 lg:grid-cols-12">
        <aside className="min-w-0 lg:col-span-3">
          <nav
            aria-label="Documentation sections"
            className="sticky top-20 space-y-1 rounded-[12px] border border-border bg-surface-1 p-3 shadow-card"
          >
            <div className="px-2.5 pb-2 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
              Documentation
            </div>
            {SECTIONS.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="block rounded-[8px] px-2.5 py-2 text-[14px] text-ink-secondary transition-colors hover:bg-surface-2 hover:text-ember-text"
              >
                {sec.label}
              </a>
            ))}
          </nav>
        </aside>

        <div className="min-w-0 space-y-10 lg:col-span-9">
          <section id="overview" className="space-y-3 border-b border-border pb-8">
            <Badge tone="ember">Technical Reference</Badge>
            <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
              TaskForge AI Documentation
            </h1>
            <p className="text-[15px] leading-[24px] text-ink-secondary">
              TaskForge AI converts allowlisted starter repositories (pallets/click, colinhacks/zod,
              open-source-parsers/jsoncpp) pinned at stable release commits into validated Harbor
              0.25.x task packages. Every task is verified inside non-network Docker containers with
              Harbor nop (0.0), dual oracle (1.0), and AST mutation testing.
            </p>
          </section>

          <section id="reproduce" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              How to Reproduce (Headless Pipeline &amp; Harbor Runs)
            </h2>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              Run the end-to-end Track 1 factory from the command line without the web UI, or verify
              any committed package under{" "}
              <code className="break-all rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                artifacts/click_release/
              </code>{" "}
              with Harbor 0.25.x:
            </p>
            <CodeSnippet
              label="Headless Factory + Harbor CLI"
              code={`cd backend
source .venv/bin/activate
alembic upgrade head

# Generate & validate 5 tasks for pallets/click @ release 8.5.1 inside Docker
python -m taskforge run --repo click --commit 8.5.1 --count 5 --out ../artifacts/click_release --strict-docker

# Reproduce nop (expected 0.0) & oracle (expected 1.0) on a task package
harbor run -p ../artifacts/click_release/configurable-option-delimiter-rule-c8988b37 -a nop -k 1 -o /tmp/nop_out --no-delete -y
harbor run -p ../artifacts/click_release/configurable-option-delimiter-rule-c8988b37 -a oracle -k 1 -o /tmp/oracle_out --no-delete -y`}
            />
          </section>

          <section id="quickstart" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              Full Stack Docker Compose Setup
            </h2>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              Clone the repository, configure environment variables (including an LLM provider key or
              local Ollama endpoint plus SECRET_KEY), and start PostgreSQL, Redis, FastAPI, worker,
              and frontend containers:
            </p>
            <CodeSnippet
              code={`git clone https://github.com/harshchavan009/TaskForge-AI.git
cd TaskForge-AI
cp .env.example .env
# Edit .env: set SECRET_KEY, BOOTSTRAP_ADMIN_PASSWORD, and OPENAI_API_KEY (or Ollama)
docker compose up --build -d
docker compose exec backend alembic upgrade head`}
            />
          </section>

          <section id="sandbox" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              Sandbox &amp; Security Guarantees
            </h2>
            <Card className="p-5">
              <ul className="list-disc space-y-2.5 pl-5 text-[14px] leading-[22px] text-ink-secondary">
                <li>
                  Only the three official starter repositories are accepted via{" "}
                  <code className="break-all rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                    https://github.com/&lt;owner&gt;/&lt;repo&gt;
                  </code>
                  ; non-allowlisted URLs return 422.
                </li>
                <li>
                  Original clones are locked read-only; downstream edits and validation runs execute
                  in disposable working copies.
                </li>
                <li>
                  Docker runs execute as UID/GID{" "}
                  <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                    65534:65534
                  </code>{" "}
                  with{" "}
                  <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                    --network none
                  </code>
                  ,{" "}
                  <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                    --read-only
                  </code>
                  ,{" "}
                  <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                    --cap-drop ALL
                  </code>
                  , and bounded CPU/memory/PIDs. If Docker is unavailable, execution fails closed as{" "}
                  <Badge tone="warning">BLOCKED</Badge> instead of running untrusted code on host.
                </li>
                <li>Secrets are scrubbed from logs, validation evidence, and exported archives.</li>
              </ul>
            </Card>
          </section>

          <section id="harbor" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              Harbor 0.25.x Task Package Layout
            </h2>
            <Card className="p-5">
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Each validated deliverable exports a standard Harbor 0.25.x package directory
                containing{" "}
                <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                  instruction.md
                </code>
                ,{" "}
                <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                  task.toml
                </code>{" "}
                (with 40-char <code className="font-mono text-[12.5px] text-tungsten">base_commit</code>),{" "}
                <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                  environment/Dockerfile
                </code>
                ,{" "}
                <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                  solution/
                </code>
                , and{" "}
                <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                  tests/
                </code>{" "}
                (<code className="font-mono text-[12.5px] text-tungsten">fail_to_pass.json</code> &amp;{" "}
                <code className="font-mono text-[12.5px] text-tungsten">pass_to_pass.json</code>).
              </p>
            </Card>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
