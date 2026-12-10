import React, { useState } from "react";
import { Link } from "react-router-dom";
import { Menu, Sparkles, X } from "lucide-react";
import { usePreferences } from "../../lib/preferences";
import { Button } from "../ui";
import { ForgeLogo } from "./ForgeLogo";
import { ThemeToggle } from "./ThemeToggle";

export function PublicLayout({
  children,
  overlayHeader = false,
}: {
  children: React.ReactNode;
  overlayHeader?: boolean;
}) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const { ambientEnabled, toggleAmbient } = usePreferences();

  return (
    <div className="flex min-h-screen flex-col overflow-x-hidden bg-canvas text-ink-primary">
      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-ember focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ember-fg"
      >
        Skip to main content
      </a>

      <header
        className={`${
          overlayHeader ? "fixed inset-x-0 top-0" : "sticky top-0"
        } z-40 border-b border-border bg-surface-1/72 backdrop-blur-[20px]`}
      >
        <div className="mx-auto flex h-14 max-w-[1440px] items-center justify-between gap-2 px-3 sm:gap-4 sm:px-8">
          <Link
            to="/"
            className="rounded-[8px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
          >
            <ForgeLogo />
          </Link>

          <nav className="hidden items-center gap-5 text-[14px] text-ink-secondary md:flex" aria-label="Public Navigation">
            <Link to="/docs" className="transition-colors hover:text-ink-primary">
              Documentation
            </Link>
            <Link to="/privacy" className="transition-colors hover:text-ink-primary">
              Privacy
            </Link>
            <Link to="/terms" className="transition-colors hover:text-ink-primary">
              Terms
            </Link>
            <button
              type="button"
              onClick={toggleAmbient}
              aria-pressed={ambientEnabled}
              aria-label={`3D and motion: ${ambientEnabled ? "On" : "Off"}. Click to toggle`}
              title="One-click toggle for 3D WebGL scene and ambient motion"
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 font-mono text-[11.5px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
                ambientEnabled
                  ? "border-ember/40 bg-ember-soft text-ember-text"
                  : "border-border-strong bg-surface-2 text-ink-secondary hover:bg-surface-3 hover:text-ink-primary"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span>3D: {ambientEnabled ? "On" : "Off"}</span>
            </button>
            <ThemeToggle />
            <Link to="/app">
              <Button size="sm" variant="secondary">Open Workspace</Button>
            </Link>
          </nav>

          <div className="flex shrink-0 items-center gap-1.5 md:hidden">
            <button
              type="button"
              onClick={toggleAmbient}
              aria-pressed={ambientEnabled}
              aria-label={`3D and motion: ${ambientEnabled ? "On" : "Off"}`}
              className={`inline-flex h-8 items-center gap-1 rounded-[8px] border px-2 font-mono text-[11px] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
                ambientEnabled
                  ? "border-ember/40 bg-ember-soft text-ember-text"
                  : "border-border-strong bg-surface-2 text-ink-secondary"
              }`}
            >
              <Sparkles className="h-3 w-3" strokeWidth={1.5} />
              <span>{ambientEnabled ? "3D" : "No 3D"}</span>
            </button>
            <ThemeToggle compact />
            <button
              type="button"
              onClick={() => setMobileMenuOpen((p) => !p)}
              aria-label="Toggle public navigation"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ink-secondary"
            >
              {mobileMenuOpen ? <X className="h-4 w-4" /> : <Menu className="h-4 w-4" />}
            </button>
          </div>
        </div>

        {mobileMenuOpen ? (
          <div className="border-t border-border bg-surface-1 px-4 py-3 md:hidden">
            <div className="flex flex-col gap-2 text-[14px]">
              <Link to="/docs" onClick={() => setMobileMenuOpen(false)} className="py-1.5 text-ink-secondary">
                Documentation
              </Link>
              <Link to="/privacy" onClick={() => setMobileMenuOpen(false)} className="py-1.5 text-ink-secondary">
                Privacy Policy
              </Link>
              <Link to="/terms" onClick={() => setMobileMenuOpen(false)} className="py-1.5 text-ink-secondary">
                Terms and Conditions
              </Link>
              <Link to="/app" onClick={() => setMobileMenuOpen(false)} className="pt-1">
                <Button className="w-full" size="sm">Open Workspace</Button>
              </Link>
            </div>
          </div>
        ) : null}
      </header>

      <main id="main-content" className="min-w-0 flex-1 overflow-x-hidden">
        {children}
      </main>

      <footer className="border-t border-border bg-surface-1/60 py-8">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 text-[13px] text-ink-secondary sm:px-6">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-semibold text-ink-primary">TaskForge AI</span>
            <span className="text-ink-tertiary">|</span>
            <span>Innodata Frontier AI Hackathon 2026 (Coding Task Factory)</span>
          </div>
          <div className="flex items-center gap-5">
            <Link to="/docs" className="hover:text-ink-primary">
              Documentation
            </Link>
            <Link to="/privacy" className="hover:text-ink-primary">
              Privacy Policy
            </Link>
            <Link to="/terms" className="hover:text-ink-primary">
              Terms and Conditions
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
