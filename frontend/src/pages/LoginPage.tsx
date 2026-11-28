import React, { useState } from "react";
import { Navigate } from "react-router-dom";
import { AlertCircle, TerminalSquare } from "lucide-react";
import { useAuth } from "../lib/auth";
import { ApiError } from "../lib/api";
import { Button } from "../components/ui/Button";
import { Card } from "../components/ui/Card";

export function LoginPage() {
  const { user, login, register } = useAuth();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [email, setEmail] = useState("");
  const [fullName, setFullName] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  if (user) {
    return <Navigate to="/app" replace />;
  }

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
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
    <div className="flex min-h-screen items-center justify-center bg-canvas px-4">
      <div className="w-full max-w-md space-y-6">
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-md border border-slate-700 bg-surface text-accent">
            <TerminalSquare className="h-5 w-5" />
          </div>
          <div>
            <h1 className="text-lg font-semibold text-slate-100">TaskForge AI</h1>
            <p className="text-xs text-slate-400">
              From Real Codebases to Verified AI Engineering Benchmarks.
            </p>
          </div>
        </div>

        <Card className="p-6">
          <div className="mb-5 grid grid-cols-2 gap-2 rounded-md border border-border bg-canvas p-1">
            <button
              type="button"
              onClick={() => {
                setMode("login");
                setError(null);
              }}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === "login"
                  ? "bg-elevated text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => {
                setMode("register");
                setError(null);
              }}
              className={`rounded px-3 py-1.5 text-xs font-medium transition-colors ${
                mode === "register"
                  ? "bg-elevated text-slate-100"
                  : "text-slate-400 hover:text-slate-200"
              }`}
            >
              Create Account
            </button>
          </div>

          {error ? (
            <div className="mb-4 flex items-start gap-2 rounded-md border border-red-800/80 bg-red-950/60 p-3 text-xs text-red-200">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-red-400" />
              <span>{error}</span>
            </div>
          ) : null}

          <form onSubmit={handleSubmit} className="space-y-4">
            {mode === "register" ? (
              <div>
                <label htmlFor="full-name" className="mb-1.5 block text-xs font-medium text-slate-300">
                  Full Name
                </label>
                <input
                  id="full-name"
                  type="text"
                  required
                  minLength={2}
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  placeholder="Ada Lovelace"
                  className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
                />
              </div>
            ) : null}

            <div>
              <label htmlFor="email" className="mb-1.5 block text-xs font-medium text-slate-300">
                Work Email
              </label>
              <input
                id="email"
                type="email"
                required
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="engineer@company.com"
                className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
              />
            </div>

            <div>
              <label htmlFor="password" className="mb-1.5 block text-xs font-medium text-slate-300">
                Password
              </label>
              <input
                id="password"
                type="password"
                required
                minLength={mode === "register" ? 10 : 1}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                placeholder={mode === "register" ? "Minimum 10 characters" : "Enter password"}
                className="w-full rounded-md border border-slate-700 bg-canvas px-3 py-2 text-sm text-slate-100 placeholder-slate-500 focus:border-accent focus:outline-none"
              />
            </div>

            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting
                ? "Authenticating..."
                : mode === "login"
                  ? "Sign In to Workspace"
                  : "Create Account"}
            </Button>
          </form>
        </Card>
      </div>
    </div>
  );
}
