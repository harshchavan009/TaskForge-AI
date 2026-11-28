import React from "react";
import { Link } from "react-router-dom";
import { TerminalSquare } from "lucide-react";
import { Button } from "../ui/Button";

export function PublicLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex min-h-screen flex-col bg-canvas text-slate-100">
      <header className="border-b border-border bg-surface/80 backdrop-blur-sm">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 sm:px-6">
          <Link to="/" className="flex items-center gap-2.5">
            <div className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-canvas text-accent">
              <TerminalSquare className="h-4 w-4" />
            </div>
            <span className="text-sm font-semibold tracking-tight text-slate-100">
              TaskForge AI
            </span>
          </Link>

          <nav className="flex items-center gap-4 text-xs text-slate-300" aria-label="Public Navigation">
            <Link to="/docs" className="hover:text-accent">
              Documentation
            </Link>
            <Link to="/privacy" className="hidden hover:text-accent sm:inline">
              Privacy
            </Link>
            <Link to="/terms" className="hidden hover:text-accent sm:inline">
              Terms
            </Link>
            <Link to="/app">
              <Button size="sm">Open Workspace</Button>
            </Link>
          </nav>
        </div>
      </header>

      <main className="flex-1">{children}</main>

      <footer className="border-t border-border bg-surface/50 py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-xs text-slate-400 sm:px-6">
          <div>
            <span className="font-semibold text-slate-200">TaskForge AI</span>
            <span className="mx-2 text-slate-600">|</span>
            <span>Innodata Frontier AI Hackathon 2026 (Coding Task Factory)</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/docs" className="hover:text-slate-200">
              Documentation
            </Link>
            <Link to="/privacy" className="hover:text-slate-200">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-slate-200">
              Terms and Conditions
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
