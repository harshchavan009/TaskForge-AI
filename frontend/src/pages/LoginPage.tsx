import React, { useMemo, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import { AlertCircle, ArrowLeft, ShieldCheck } from "lucide-react";
import { useAuth } from "../lib/auth";
import { ApiError } from "../lib/api";
import { Button, Card, Input } from "../components/ui";
import { ForgeLogo } from "../components/layout/AppShell";
import { ThemeToggle } from "../components/layout/ThemeToggle";

function sanitizeRedirectPath(raw: string | null): string {
  if (!raw) return "/app";
  if (
    !raw.startsWith("/") ||
    raw.startsWith("//") ||
    raw.includes("\\") ||
    raw.startsWith("/login")
  ) {
    return "/app";
  }
  return raw;
}

export function LoginPage() {
  const { user, login, register, sessionNotice, clearSessionNotice } = useAuth();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const redirectTo = useMemo(
    () => sanitizeRedirectPath(searchParams.get("redirect")),
    [searchParams],
  );
  const expiredMessage =
    sessionNotice ||
    (searchParams.get("reason") === "expired" ? "Your session expired. Sign in again." : null);

  if (user) {
    return <Navigate to={redirectTo} replace />;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    clearSessionNotice();
    setSubmitting(true);
    try {
      if (mode === "login") {
        await login(email, password);
      } else {
        await register(email, fullName, password);
      }
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message);
      } else {
        setError("Authentication request failed");
      }
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col bg-canvas text-ink-primary">
      <div
        className="pointer-events-none fixed inset-0"
        style={{ background: "var(--glow-copper)" }}
        aria-hidden="true"
      />

      <header className="relative z-10 mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
        <Link
          to="/"
          className="inline-flex items-center gap-2 rounded-[8px] px-2 py-1 text-[13px] text-ink-secondary transition-colors hover:text-ink-primary"
        >
          <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
          <span>Back to overview</span>
        </Link>
        <ThemeToggle compact />
      </header>

      <main className="relative z-10 flex flex-1 items-center justify-center px-4 py-10">
        <div className="w-full max-w-md space-y-6">
          <div className="space-y-2">
            <ForgeLogo />
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              From Real Codebases to Verified AI Engineering Benchmarks.
            </p>
          </div>

          <Card className="p-6">
            <div
              className="mb-5 grid grid-cols-2 gap-1.5 rounded-[8px] border border-border bg-canvas p-1"
              role="tablist"
              aria-label="Authentication mode"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => {
                  setMode("login");
                  setError(null);
                }}
                className={`rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors duration-150 ${
                  mode === "login"
                    ? "bg-surface-3 text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => {
                  setMode("register");
                  setError(null);
                }}
                className={`rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors duration-150 ${
                  mode === "register"
                    ? "bg-surface-3 text-ink-primary"
                    : "text-ink-secondary hover:text-ink-primary"
                }`}
              >
                Create Account
              </button>
            </div>

            {expiredMessage && !error ? (
              <div
                role="status"
                className="mb-4 flex items-start gap-2.5 rounded-[8px] border border-warning/40 bg-warning-soft p-3 text-[13px] text-ink-primary"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-warning" strokeWidth={1.5} />
                <span>{expiredMessage}</span>
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
                <span>{error}</span>
              </div>
            ) : null}

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" ? (
                <div>
                  <label
                    htmlFor="full-name"
                    className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                  >
                    Full Name
                  </label>
                  <Input
                    id="full-name"
                    type="text"
                    required
                    minLength={2}
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Ada Lovelace"
                  />
                </div>
              ) : null}

              <div>
                <label
                  htmlFor="email"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Work Email
                </label>
                <Input
                  id="email"
                  type="email"
                  required
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engineer@company.com"
                />
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Password
                </label>
                <Input
                  id="password"
                  type="password"
                  required
                  minLength={mode === "register" ? 10 : 1}
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder={mode === "register" ? "Minimum 10 characters" : "Enter password"}
                />
              </div>

              <Button type="submit" size="lg" className="w-full" disabled={submitting}>
                {submitting
                  ? "Authenticating..."
                  : mode === "login"
                    ? "Sign In to Workspace"
                    : "Create Account"}
              </Button>
            </form>
          </Card>

          <div className="flex items-center justify-between gap-2 px-1 text-[12px] text-ink-tertiary">
            <span className="inline-flex items-center gap-1.5">
              <ShieldCheck className="h-3.5 w-3.5 text-verified" strokeWidth={1.5} />
              <span>Argon2id credential verification</span>
            </span>
            <div className="flex items-center gap-3">
              <Link to="/privacy" className="hover:text-ink-primary">
                Privacy
              </Link>
              <Link to="/terms" className="hover:text-ink-primary">
                Terms
              </Link>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
