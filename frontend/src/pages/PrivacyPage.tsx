import { PublicLayout } from "../components/layout/PublicLayout";

export function PrivacyPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
        <div className="space-y-2 border-b border-border pb-4">
          <h1 className="text-2xl font-semibold text-slate-100">Privacy Policy</h1>
          <p className="font-mono text-xs text-slate-400">
            Effective Date: November 28, 2026 | Product: TaskForge AI
          </p>
        </div>

        <div className="space-y-4 text-xs leading-relaxed text-slate-300">
          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">1. Account and Authentication Data</h2>
            <p>
              TaskForge AI collects your email address, full name, and an Argon2id cryptographic hash of your password to authenticate workspace access and enforce role-based access control (admin, engineer, viewer). Plaintext passwords are never stored or logged.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">2. Repository Snapshots and Artifacts</h2>
            <p>
              When you submit a public HTTPS GitHub URL, TaskForge AI clones that repository into an isolated server-side snapshot and records static analysis outputs, task specifications, patches, validation transcripts, and export archives associated with your workspace account.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">3. LLM Provider Interactions and API Keys</h2>
            <p>
              LLM provider API keys are configured exclusively in backend environment variables and are never sent to browser clients, logs, or exported ZIP packages. When an LLM workflow stage runs, relevant source file excerpts and task specifications are transmitted only to the configured provider endpoint.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">4. Retention and Deletion</h2>
            <p>
              Users with engineer or admin permissions may delete connected repository records from the Repository Workspace, and administrators manage active user accounts. Structured access logs redact sensitive headers and tokens automatically.
            </p>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
