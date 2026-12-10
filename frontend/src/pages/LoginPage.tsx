import React, { useEffect, useMemo, useRef, useState } from "react";
import { Link, Navigate, useSearchParams } from "react-router-dom";
import {
  AlertCircle,
  ArrowLeft,
  Container,
  Eye,
  EyeOff,
  FileArchive,
  GitCommitHorizontal,
  Network,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import { useAuth } from "../lib/auth";
import { ApiError } from "../lib/api";
import { usePreferences } from "../lib/preferences";
import { useTheme } from "../lib/theme";
import { Button, Card, Input } from "../components/ui";
import { ForgeLogo } from "../components/layout/ForgeLogo";
import { ThemeToggle } from "../components/layout/ThemeToggle";
import { AmbientBackground } from "../components/three/AmbientBackground";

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

const LOGIN_SPECS = [
  {
    icon: GitCommitHorizontal,
    title: "Commit SHA pinning",
    detail: "Immutable read-only GitHub snapshots per task",
  },
  {
    icon: Network,
    title: "AST & Tree-sitter index",
    detail: "Module import graphs, public API symbols, and test discovery",
  },
  {
    icon: Container,
    title: "Docker sandbox (65534:65534)",
    detail: "Network disabled, read-only rootfs, fail-to-pass verification",
  },
  {
    icon: FileArchive,
    title: "Harbor 0.25.x task package",
    detail: "Harbor task package containing instruction.md, solution/, tests/, environment/, and task.toml",
  },
];

function isTransientNetworkError(err: unknown): boolean {
  if (err instanceof ApiError) {
    return err.status === 502 || err.status === 503 || err.status === 504;
  }
  return (
    err instanceof TypeError ||
    (err instanceof Error &&
      /failed to fetch|networkerror|load failed|timeout|aborted/i.test(err.message))
  );
}

function formatAuthError(err: unknown, mode: "login" | "register"): string {
  if (err instanceof ApiError) {
    if (err.status === 401 && mode === "login") {
      return "Invalid email or password. If the hosted Render instance restarted or redeployed, switch to Create Account to register this email.";
    }
    if (err.status === 502 || err.status === 503 || err.status === 504) {
      return "The backend server is still waking up from idle. Wait 15 seconds and try again.";
    }
    return err.message || "Authentication request failed";
  }
  if (isTransientNetworkError(err)) {
    return "Cannot reach the backend server yet (hosted Render instances take 30 to 50 seconds to wake after idle). Wait a moment and retry.";
  }
  if (err instanceof Error && err.message) {
    return err.message;
  }
  return "Authentication request failed";
}

export function LoginPage() {
  const { user, login, register, sessionNotice, clearSessionNotice } = useAuth();
  const { resolvedTheme } = useTheme();
  const { ambientEnabled, toggleAmbient } = usePreferences();
  const [searchParams] = useSearchParams();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [inviteCode, setInviteCode] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [canOfferRegister, setCanOfferRegister] = useState(false);
  const [statusMessage, setStatusMessage] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [backendWaking, setBackendWaking] = useState(false);
  const [wakeAttempt, setWakeAttempt] = useState(0);
  const [wakeTimedOut, setWakeTimedOut] = useState(false);
  const [wakeRetrySeed, setWakeRetrySeed] = useState(0);
  const fullNameRef = useRef<HTMLInputElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let active = true;
    const controllers = new Set<AbortController>();
    const wakeTimer = window.setTimeout(() => {
      if (active) setBackendWaking(true);
    }, 1200);

    const maxWakeAttempts = 16;
    const wakeUp = async () => {
      setWakeTimedOut(false);
      for (let attempt = 1; attempt <= maxWakeAttempts; attempt += 1) {
        if (!active) return;
        setWakeAttempt(attempt);
        const controller = new AbortController();
        controllers.add(controller);
        const timeoutId = window.setTimeout(() => controller.abort(), 8000);
        try {
          const res = await fetch("/api/v1/health", {
            signal: controller.signal,
            credentials: "same-origin",
            cache: "no-store",
          });
          if (res.ok) {
            window.clearTimeout(wakeTimer);
            if (active) {
              setBackendWaking(false);
              setWakeTimedOut(false);
            }
            return;
          }
        } catch {
          // Render instance may still be waking or Vercel proxy timed out; keep polling
        } finally {
          window.clearTimeout(timeoutId);
          controllers.delete(controller);
        }
        if (attempt < maxWakeAttempts && active) {
          setBackendWaking(true);
          await new Promise((resolve) => window.setTimeout(resolve, 2500));
        }
      }
      if (active) {
        setBackendWaking(false);
        setWakeTimedOut(true);
      }
    };

    void wakeUp();

    return () => {
      active = false;
      window.clearTimeout(wakeTimer);
      for (const c of controllers) {
        c.abort();
      }
    };
  }, [wakeRetrySeed]);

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

  const normalizedEmail = email.trim();
  const emailInvalid =
    normalizedEmail.length > 0 && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalizedEmail);
  const passwordTooShort =
    mode === "register" && password.length > 0 && password.length < 10;

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    const rawEmail = (emailRef.current?.value ?? email).trim();
    const rawPassword = passwordRef.current?.value ?? password;
    const rawFullName = (fullNameRef.current?.value ?? fullName).trim();

    if (rawEmail !== email) setEmail(rawEmail);
    if (rawPassword !== password) setPassword(rawPassword);

    if (!rawEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
      setCanOfferRegister(false);
      setError("Enter a valid email address.");
      return;
    }
    if (mode === "register" && rawPassword.length < 10) {
      setCanOfferRegister(false);
      setError("Password must be at least 10 characters for account registration.");
      return;
    }
    setError(null);
    setCanOfferRegister(false);
    setStatusMessage(null);
    clearSessionNotice();
    setSubmitting(true);

    const maxAttempts = 8;
    try {
      for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
        try {
          if (mode === "login") {
            await login(rawEmail, rawPassword);
          } else {
            await register(rawEmail, rawFullName, rawPassword, inviteCode);
          }
          setBackendWaking(false);
          setWakeTimedOut(false);
          return;
        } catch (err) {
          if (isTransientNetworkError(err) && attempt < maxAttempts) {
            setStatusMessage(
              `Hosted backend service is waking up. Retrying sign-in automatically (${attempt}/${maxAttempts - 1})...`,
            );
            await new Promise((resolve) => window.setTimeout(resolve, 4000));
            continue;
          }
          setCanOfferRegister(err instanceof ApiError && err.status === 401 && mode === "login");
          setError(formatAuthError(err, mode));
          return;
        }
      }
    } finally {
      setStatusMessage(null);
      setSubmitting(false);
    }
  };

  return (
    <div className="relative flex min-h-screen flex-col text-ink-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-ember focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ember-fg"
      >
        Skip to main content
      </a>
      <header className="relative z-20 border-b border-border bg-surface-1/82 backdrop-blur-[18px]">
        <div className="mx-auto flex h-14 w-full max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link
            to="/"
            className="inline-flex items-center gap-2 rounded-[8px] px-2 py-1 text-[13px] text-ink-secondary transition-colors hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
          >
            <ArrowLeft className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>Back to overview</span>
          </Link>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggleAmbient}
              aria-pressed={ambientEnabled}
              aria-label={`3D and motion: ${ambientEnabled ? "On" : "Off"}. Click to toggle`}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 font-mono text-[11.5px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
                ambientEnabled
                  ? "border-ember/40 bg-ember-soft text-ember-text"
                  : "border-border-strong bg-surface-2 text-ink-secondary hover:bg-surface-3 hover:text-ink-primary"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>3D: {ambientEnabled ? "On" : "Off"}</span>
            </button>
            <ThemeToggle compact />
          </div>
        </div>
      </header>

      <main id="main-content" className="relative z-10 mx-auto grid w-full max-w-[1440px] flex-1 grid-cols-1 gap-8 px-5 py-6 sm:px-8 lg:grid-cols-12 lg:items-stretch lg:py-8">
        {/* Left Auth Column */}
        <div className="mx-auto flex w-full max-w-md flex-col justify-center space-y-6 lg:col-span-5 lg:mx-0">
          <div className="space-y-2">
            <ForgeLogo />
            <h1 className="pt-2 text-[28px] font-semibold leading-[34px] tracking-[-0.02em] text-ink-primary">
              {mode === "login" ? "Sign in to workspace" : "Create workspace account"}
            </h1>
            <p className="text-[14px] leading-[22px] text-ink-secondary">
              Access repository snapshots, static AST explorers, Docker validation suites, and verified
              benchmark exports.
            </p>
          </div>

          <Card className="p-6">
            <div
              className="mb-5 grid grid-cols-2 gap-1.5 rounded-[8px] border border-border bg-surface-2 p-1"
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
                  setCanOfferRegister(false);
                }}
                className={`rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors duration-150 ${
                  mode === "login"
                    ? "bg-surface-1 text-ink-primary shadow-card"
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
                  setCanOfferRegister(false);
                }}
                className={`rounded-[6px] px-3 py-2 text-[13px] font-medium transition-colors duration-150 ${
                  mode === "register"
                    ? "bg-surface-1 text-ink-primary shadow-card"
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

            {(statusMessage || backendWaking || wakeTimedOut) && !error ? (
              <div
                role="status"
                className="mb-4 flex items-start justify-between gap-2.5 rounded-[8px] border border-border-strong bg-surface-2 p-3 text-[12.5px] text-ink-secondary"
              >
                <div className="flex items-start gap-2.5">
                  <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-ember-text" strokeWidth={1.5} />
                  <span>
                    {statusMessage
                      ? statusMessage
                      : wakeTimedOut
                        ? "Hosted backend took longer than expected to respond. You can still submit or retry connection."
                        : wakeAttempt > 1
                          ? `Waking hosted backend (attempt ${wakeAttempt}/16 — free Render instances take 30 to 50s after idle)...`
                          : "Connecting to the hosted backend service (free Render instances take 30 to 50 seconds to wake after idle)..."}
                  </span>
                </div>
                {wakeTimedOut && !submitting ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    onClick={() => {
                      setBackendWaking(true);
                      setWakeRetrySeed((s) => s + 1);
                    }}
                  >
                    Retry
                  </Button>
                ) : null}
              </div>
            ) : null}

            {error ? (
              <div
                role="alert"
                className="mb-4 flex items-start gap-2.5 rounded-[8px] border border-danger/40 bg-danger-soft p-3 text-[13px] text-ink-primary"
              >
                <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" strokeWidth={1.5} />
                <div className="space-y-2">
                  <p>{error}</p>
                  {canOfferRegister ? (
                    <Button
                      type="button"
                      size="sm"
                      variant="secondary"
                      onClick={() => {
                        setMode("register");
                        setError(null);
                        setCanOfferRegister(false);
                        window.setTimeout(() => fullNameRef.current?.focus(), 0);
                      }}
                    >
                      Register this email instead
                    </Button>
                  ) : null}
                </div>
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
                    ref={fullNameRef}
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
                  ref={emailRef}
                  id="email"
                  type="email"
                  autoComplete="email"
                  required
                  value={email}
                  aria-invalid={emailInvalid}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="engineer@company.com"
                />
                {emailInvalid ? (
                  <p className="mt-1 font-mono text-[11.5px] text-danger">
                    Enter a valid email address.
                  </p>
                ) : null}
              </div>

              <div>
                <label
                  htmlFor="password"
                  className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                >
                  Password
                </label>
                <div className="relative">
                  <Input
                    ref={passwordRef}
                    id="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    required
                    minLength={mode === "register" ? 10 : 1}
                    value={password}
                    aria-invalid={passwordTooShort}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "register" ? "Minimum 10 characters" : "Enter password"}
                    className="pr-10"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                    className="absolute right-2 top-1/2 flex h-7 w-7 -translate-y-1/2 items-center justify-center rounded-[6px] text-ink-tertiary hover:bg-surface-2 hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" strokeWidth={1.5} />
                    ) : (
                      <Eye className="h-4 w-4" strokeWidth={1.5} />
                    )}
                  </button>
                </div>
                {passwordTooShort ? (
                  <p className="mt-1 font-mono text-[11.5px] text-danger">
                    Use at least 10 characters for a new account.
                  </p>
                ) : null}
              </div>

              {mode === "register" ? (
                <div>
                  <label
                    htmlFor="invite-code"
                    className="mb-1.5 block text-[13px] font-medium text-ink-secondary"
                  >
                    Invite Code <span className="text-ink-tertiary">(if required)</span>
                  </label>
                  <Input
                    id="invite-code"
                    type="text"
                    value={inviteCode}
                    onChange={(e) => setInviteCode(e.target.value)}
                    placeholder="Optional team invite code"
                  />
                </div>
              ) : null}

              <Button
                type="submit"
                size="lg"
                className="w-full"
                disabled={submitting}
                disabledReason="Authentication request is in progress."
              >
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
              <span>Argon2id + httpOnly session cookies</span>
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

        {/* Right Full-Height 3D Studio Panel */}
        <div className="hidden lg:col-span-7 lg:flex">
          <div className="relative flex min-h-[600px] w-full flex-col justify-between overflow-hidden rounded-[12px] border border-border-strong bg-surface-1 shadow-card">
            <div className="absolute inset-0">
              <AmbientBackground variant="hero" enabled={ambientEnabled} className="h-full w-full object-cover" />
              <div
                className="pointer-events-none absolute inset-0"
                style={{
                  background:
                    resolvedTheme === "light"
                      ? "linear-gradient(180deg, rgba(242,236,224,0.06) 0%, rgba(242,236,224,0.22) 52%, rgba(250,246,236,0.94) 84%, rgba(250,246,236,0.98) 100%)"
                      : "linear-gradient(180deg, rgba(11,13,16,0.08) 0%, rgba(11,13,16,0.28) 50%, rgba(18,22,27,0.92) 82%, rgba(18,22,27,0.98) 100%)",
                }}
              />
            </div>

            <div className="relative z-10 flex items-center justify-between px-6 pt-5">
              <span className="inline-flex items-center gap-2 rounded-[8px] border border-border-strong bg-surface-1/85 px-3 py-1 font-mono text-[11px] uppercase tracking-wider text-ember-text backdrop-blur-md">
                The Forge Line
              </span>
              <span className="rounded-[8px] border border-border bg-surface-1/80 px-2.5 py-1 font-mono text-[11px] text-ink-secondary backdrop-blur-md">
                Isolated Benchmark Pipeline
              </span>
            </div>

            <div className="relative z-10 mt-auto space-y-4 p-6">
              <div>
                <h2 className="text-[20px] font-semibold tracking-[-0.015em] text-ink-primary">
                  Grounded Software Engineering Benchmark Pipeline
                </h2>
                <p className="mt-1 text-[13.5px] leading-5 text-ink-secondary">
                  Immutable commit pinning, static code analysis, isolated container execution, and reproducible Harbor 0.25.x task packages.
                </p>
              </div>

              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                {LOGIN_SPECS.map((spec) => {
                  const Icon = spec.icon;
                  return (
                    <div
                      key={spec.title}
                      className="rounded-[8px] border border-border-strong bg-surface-1/85 p-3.5 backdrop-blur-md"
                    >
                      <div className="flex items-center gap-2 text-[13px] font-semibold text-ink-primary">
                        <Icon className="h-4 w-4 text-ember-text" strokeWidth={1.5} />
                        <span>{spec.title}</span>
                      </div>
                      <p className="mt-1 text-[12px] leading-[18px] text-ink-secondary">{spec.detail}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>
      </main>
    </div>
  );
}
