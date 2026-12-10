import { Link } from "react-router-dom";
import { ArrowLeft, Compass } from "lucide-react";
import { Button, Card } from "../components/ui";
import { ForgeLogo } from "../components/layout/ForgeLogo";

export function NotFoundPage() {
  return (
    <div className="flex min-h-screen flex-col items-center justify-center bg-canvas px-4 py-12 text-ink-primary">
      <div className="mb-6">
        <ForgeLogo />
      </div>
      <Card className="w-full max-w-md space-y-5 p-8 text-center">
        <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-[10px] border border-border-strong bg-surface-2 text-ember-text">
          <Compass className="h-5 w-5" strokeWidth={1.5} />
        </div>
        <div className="space-y-1.5">
          <p className="font-mono text-[12px] uppercase tracking-wider text-ember-text">
            404 / Route Not Found
          </p>
          <h1 className="text-[24px] font-semibold leading-[30px] text-ink-primary">
            This workspace view does not exist
          </h1>
          <p className="text-[14px] leading-[22px] text-ink-secondary">
            Check the URL path or return to the TaskForge AI dashboard or home page.
          </p>
        </div>
        <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
          <Link to="/app">
            <Button size="md">
              <ArrowLeft className="h-4 w-4" strokeWidth={1.5} />
              <span>Go to Dashboard</span>
            </Button>
          </Link>
          <Link to="/">
            <Button variant="secondary" size="md">
              <span>Home Page</span>
            </Button>
          </Link>
        </div>
      </Card>
    </div>
  );
}
