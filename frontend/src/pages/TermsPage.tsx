import { PublicLayout } from "../components/layout/PublicLayout";
import { Card } from "../components/ui";

export function TermsPage() {
  return (
    <PublicLayout>
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-12 sm:px-6">
        <div className="space-y-2 border-b border-border pb-4">
          <h1 className="text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
            Terms and Conditions
          </h1>
          <p className="font-mono text-[12.5px] text-ink-secondary">
            Effective Date: November 28, 2026 | Product: TaskForge AI
          </p>
        </div>

        <Card className="space-y-6 p-6">
          <section className="space-y-2">
            <h2 className="text-[16px] font-semibold text-ink-primary">1. Permitted Use</h2>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              TaskForge AI is a developer engineering tool designed to generate, validate, and
              export reproducible coding benchmark packages from public HTTPS GitHub repositories
              that you are authorized to inspect and test.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[16px] font-semibold text-ink-primary">2. Prohibited Actions</h2>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              You must not use TaskForge AI to probe private networks, bypass repository access
              controls, inject malicious commands into sandbox runners, attempt container escapes,
              or submit repositories containing unlawful or unauthorized proprietary material.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[16px] font-semibold text-ink-primary">
              3. Validation Evidence and Export Adapters
            </h2>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              TaskForge AI records real test execution outputs from isolated Docker sandboxes and
              flags incomplete or blocked validations. Where an external benchmark organizer schema
              is not supplied, exports use the clearly marked placeholder adapter and carry no
              guarantee of third-party schema acceptance until configured.
            </p>
          </section>

          <section className="space-y-2">
            <h2 className="text-[16px] font-semibold text-ink-primary">
              4. Disclaimer of Warranty
            </h2>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              The software is provided as-is for hackathon and engineering evaluation purposes. You
              remain responsible for reviewing generated specifications, patches, and benchmark
              packages before publishing or deploying them.
            </p>
          </section>
        </Card>
      </div>
    </PublicLayout>
  );
}
