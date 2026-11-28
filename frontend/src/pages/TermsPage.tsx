import { PublicLayout } from "../components/layout/PublicLayout";

export function TermsPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
        <div className="space-y-2 border-b border-border pb-4">
          <h1 className="text-2xl font-semibold text-slate-100">Terms and Conditions</h1>
          <p className="font-mono text-xs text-slate-400">
            Effective Date: November 28, 2026 | Product: TaskForge AI
          </p>
        </div>

        <div className="space-y-4 text-xs leading-relaxed text-slate-300">
          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">1. Permitted Use</h2>
            <p>
              TaskForge AI is a developer engineering tool designed to generate, validate, and export reproducible coding benchmark packages from public HTTPS GitHub repositories that you are authorized to inspect and test.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">2. Prohibited Actions</h2>
            <p>
              You must not use TaskForge AI to probe private networks, bypass repository access controls, inject malicious commands into sandbox runners, attempt container escapes, or submit repositories containing unlawful or unauthorized proprietary material.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">3. Validation Evidence and Export Adapters</h2>
            <p>
              TaskForge AI records real test execution outputs from isolated Docker sandboxes and flags incomplete or blocked validations. Where an external benchmark organizer schema is not supplied, exports use the clearly marked placeholder adapter and carry no guarantee of third-party schema acceptance until configured.
            </p>
          </section>

          <section className="space-y-1.5">
            <h2 className="text-sm font-semibold text-slate-100">4. Disclaimer of Warranty</h2>
            <p>
              The software is provided as-is for hackathon and engineering evaluation purposes. You remain responsible for reviewing generated specifications, patches, and benchmark packages before publishing or deploying them.
            </p>
          </section>
        </div>
      </div>
    </PublicLayout>
  );
}
