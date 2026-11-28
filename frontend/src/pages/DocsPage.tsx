import { useState } from "react";
import { Check, Copy } from "lucide-react";
import { PublicLayout } from "../components/layout/PublicLayout";
import { Card } from "../components/ui/Card";

const SECTIONS = [
  { id: "overview", label: "Overview" },
  { id: "quickstart", label: "Local Quickstart" },
  { id: "api", label: "API Reference" },
  { id: "sandbox", label: "Sandbox & Security" },
  { id: "adapter", label: "Export Adapter" },
];

function CodeSnippet({ code }: { code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = () => {
    navigator.clipboard.writeText(code);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="relative rounded-md border border-slate-800 bg-canvas">
      <button
        type="button"
        onClick={handleCopy}
        aria-label="Copy code snippet"
        className="absolute right-2.5 top-2.5 inline-flex items-center gap-1 rounded border border-slate-700 bg-surface px-2 py-1 font-mono text-[10px] text-slate-300 hover:border-slate-600"
      >
        {copied ? <Check className="h-3 w-3 text-emerald-400" /> : <Copy className="h-3 w-3" />}
        <span>{copied ? "Copied" : "Copy"}</span>
      </button>
      <pre className="overflow-x-auto p-4 pr-20 font-mono text-xs leading-relaxed text-slate-200">
        {code}
      </pre>
    </div>
  );
}

export function DocsPage() {
  return (
    <PublicLayout>
      <div className="mx-auto grid max-w-6xl grid-cols-1 gap-8 px-4 py-10 sm:px-6 lg:grid-cols-12">
        <aside className="lg:col-span-3">
          <div className="sticky top-6 space-y-1 rounded-lg border border-border bg-surface p-3">
            <div className="px-2 pb-2 font-mono text-[11px] uppercase tracking-wider text-slate-400">
              Documentation
            </div>
            {SECTIONS.map((sec) => (
              <a
                key={sec.id}
                href={`#${sec.id}`}
                className="block rounded px-2.5 py-1.5 text-xs text-slate-300 hover:bg-elevated hover:text-accent"
              >
                {sec.label}
              </a>
            ))}
          </div>
        </aside>

        <div className="space-y-8 lg:col-span-9">
          <section id="overview" className="space-y-3">
            <h1 className="text-2xl font-semibold text-slate-100">TaskForge AI Documentation</h1>
            <p className="text-sm leading-relaxed text-slate-300">
              TaskForge AI converts real Git repositories into validated, reproducible benchmark tasks. Every task is pinned to an immutable commit SHA, verified with fail-to-pass feature tests and full regression suites inside an isolated Docker sandbox, and packaged through a swappable export adapter.
            </p>
          </section>

          <section id="quickstart" className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-100">Local Quickstart</h2>
            <p className="text-xs text-slate-400">
              Configure backend environment variables and start PostgreSQL, Redis, FastAPI, the RQ worker, and Vite with Docker Compose:
            </p>
            <CodeSnippet
              code={`cp .env.example .env
# Set SECRET_KEY and any LLM provider keys (OPENAI_API_KEY, ANTHROPIC_API_KEY, GEMINI_API_KEY)
docker compose up --build`}
            />
          </section>

          <section id="api" className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-100">Core API Endpoints</h2>
            <Card className="p-4">
              <div className="space-y-2 font-mono text-xs text-slate-200">
                <div><span className="text-sky-400">POST</span> /api/v1/auth/register | /api/v1/auth/login</div>
                <div><span className="text-sky-400">POST</span> /api/v1/repositories (HTTPS GitHub URL + optional branch/commit)</div>
                <div><span className="text-sky-400">POST</span> /api/v1/repositories/:id/analyze (AST + Tree-sitter static analysis)</div>
                <div><span className="text-sky-400">POST</span> /api/v1/repositories/:id/opportunities/discover</div>
                <div><span className="text-sky-400">POST</span> /api/v1/tasks/generate &amp; /api/v1/tasks/:id/review</div>
                <div><span className="text-sky-400">POST</span> /api/v1/tasks/:id/implement &amp; /api/v1/tasks/:id/validate</div>
                <div><span className="text-sky-400">GET</span> /api/v1/workflows/:id/events (Server-Sent Events)</div>
                <div><span className="text-sky-400">POST</span> /api/v1/tasks/:id/export &amp; /api/v1/exports/:id/download</div>
                <div><span className="text-sky-400">POST</span> /api/v1/benchmarks/run &amp; <span className="text-emerald-400">GET</span> /api/v1/benchmarks/leaderboard</div>
              </div>
            </Card>
          </section>

          <section id="sandbox" className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-100">Sandbox &amp; Security Guarantees</h2>
            <ul className="list-disc space-y-1.5 pl-5 text-xs leading-relaxed text-slate-300">
              <li>Only public <code className="font-mono text-sky-300">https://github.com/&lt;owner&gt;/&lt;repo&gt;</code> URLs are accepted; SSH, file://, and credentialed URLs are rejected.</li>
              <li>Original clones are locked read-only; downstream edits and validation runs execute in disposable working copies.</li>
              <li>Docker runs execute as UID/GID <code className="font-mono text-sky-300">65534:65534</code> with <code className="font-mono text-sky-300">--network none</code>, <code className="font-mono text-sky-300">--read-only</code>, <code className="font-mono text-sky-300">--cap-drop ALL</code>, and bounded CPU/memory/PIDs. If Docker is unavailable, validation stops as <code className="font-mono text-amber-300">BLOCKED</code> instead of running untrusted code on the host.</li>
              <li>Backend API keys are scrubbed from all logs and export archives.</li>
            </ul>
          </section>

          <section id="adapter" className="space-y-3">
            <h2 className="text-lg font-semibold text-slate-100">Official Interface Adapter</h2>
            <p className="text-xs leading-relaxed text-slate-300">
              Task formatting is isolated behind <code className="font-mono text-sky-300">TaskExportAdapter</code> in <code className="font-mono text-sky-300">backend/app/services/export/adapter.py</code>. When the organizer schema is supplied, implement a new adapter subclass without altering repository ingestion, validation, or evidence storage.
            </p>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
