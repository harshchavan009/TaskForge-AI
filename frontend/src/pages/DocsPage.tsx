import { PublicLayout } from "../components/layout/PublicLayout";
import { Badge, Card, CopyButton } from "../components/ui";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "quickstart", label: "Local Quickstart" },
  { id: "api", label: "API Reference" },
  { id: "sandbox", label: "Sandbox & Security" },
  { id: "adapter", label: "Export Adapter" },
];

const API_ROUTES = [
  { method: "POST", path: "/api/v1/auth/register | /api/v1/auth/login" },
  { method: "POST", path: "/api/v1/repositories (HTTPS GitHub URL + optional branch/commit)" },
  { method: "POST", path: "/api/v1/repositories/:id/analyze (AST + Tree-sitter static analysis)" },
  { method: "POST", path: "/api/v1/repositories/:id/opportunities/discover" },
  { method: "POST", path: "/api/v1/tasks/generate & /api/v1/tasks/:id/review" },
  { method: "POST", path: "/api/v1/tasks/:id/implement & /api/v1/tasks/:id/validate" },
  { method: "GET", path: "/api/v1/workflows/:id/events (Server-Sent Events)" },
  { method: "POST", path: "/api/v1/tasks/:id/export & /api/v1/exports/:id/download" },
  { method: "POST", path: "/api/v1/benchmarks/run & GET /api/v1/benchmarks/leaderboard" },
];

function CodeSnippet({ code }: { code: string }) {
  return (
    <div className="relative overflow-hidden rounded-[8px] border border-border-strong bg-canvas">
      <div className="flex items-center justify-between border-b border-border bg-surface-2 px-3.5 py-2">
        <span className="font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
          Shell
        </span>
        <CopyButton value={code} label="Copy" />
      </div>
      <pre className="overflow-x-auto p-4 font-mono text-[13px] leading-[21px] text-ink-primary">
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
              TaskForge AI converts real Git repositories into validated, reproducible benchmark
              tasks. Every task is pinned to an immutable commit SHA, verified with fail-to-pass
              feature tests and full regression suites inside an isolated Docker sandbox, and
              packaged through a swappable export adapter.
            </p>
          </section>

          <section id="quickstart" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              Local Quickstart
            </h2>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              Configure backend environment variables and start PostgreSQL, Redis, FastAPI, the RQ
              worker, and Vite with Docker Compose:
            </p>
            <CodeSnippet
              code={`cp .env.example .env
# Set SECRET_KEY and any LLM provider keys (OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY)
docker compose up --build`}
            />
          </section>

          <section id="api" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              Core API Endpoints
            </h2>
            <Card className="divide-y divide-border p-0">
              {API_ROUTES.map((route) => (
                <div
                  key={route.path}
                  className="flex flex-wrap items-center gap-3 px-4 py-2.5 font-mono text-[13px]"
                >
                  <Badge tone={route.method === "GET" ? "success" : "info"}>{route.method}</Badge>
                  <span className="min-w-0 break-all text-ink-primary">{route.path}</span>
                </div>
              ))}
            </Card>
          </section>

          <section id="sandbox" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              Sandbox & Security Guarantees
            </h2>
            <Card className="p-5">
              <ul className="list-disc space-y-2.5 pl-5 text-[14px] leading-[22px] text-ink-secondary">
                <li>
                  Only public{" "}
                  <code className="break-all rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                    https://github.com/&lt;owner&gt;/&lt;repo&gt;
                  </code>{" "}
                  URLs are accepted; SSH, file://, and credentialed URLs are rejected.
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
                  , and bounded CPU/memory/PIDs. If Docker is unavailable, validation stops as{" "}
                  <Badge tone="warning">BLOCKED</Badge> instead of running untrusted code on the
                  host.
                </li>
                <li>Backend API keys are scrubbed from all logs and export archives.</li>
              </ul>
            </Card>
          </section>

          <section id="adapter" className="space-y-3">
            <h2 className="text-[20px] font-semibold leading-[28px] text-ink-primary">
              Official Interface Adapter
            </h2>
            <Card className="p-5">
              <p className="text-[14px] leading-[22px] text-ink-secondary">
                Task formatting is isolated behind{" "}
                <code className="rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                  TaskExportAdapter
                </code>{" "}
                in{" "}
                <code className="break-all rounded-[4px] bg-surface-2 px-1.5 py-0.5 font-mono text-[12.5px] text-tungsten">
                  backend/app/services/export/adapter.py
                </code>
                . When the organizer schema is supplied, implement a new adapter subclass without
                altering repository ingestion, validation, or evidence storage.
              </p>
            </Card>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
