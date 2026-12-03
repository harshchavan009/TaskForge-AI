import { useEffect, useMemo, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BookOpen,
  FileArchive,
  FileCode2,
  FileDiff,
  FlaskConical,
  FolderGit2,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Sparkles,
  Trophy,
  X,
} from "lucide-react";
import { useAuth } from "../../lib/auth";
import { usePreferences } from "../../lib/preferences";
import { apiFetch } from "../../lib/api";
import { useVisibleRefetchInterval } from "../../lib/live";
import { useStreamStatus } from "../../lib/stream";
import type { HealthResponse, Repository } from "../../types/api";
import { shortSha } from "../../lib/utils";
import { Badge, Button, Select } from "../ui";
import { AmbientBackground } from "../three/AmbientBackground";
import { CommandPalette } from "./CommandPalette";
import { ThemeToggle } from "./ThemeToggle";

interface NavGroup {
  heading: string;
  items: Array<{
    to: string;
    label: string;
    icon: typeof LayoutDashboard;
    end?: boolean;
  }>;
}

const NAV_GROUPS: NavGroup[] = [
  {
    heading: "Workspace",
    items: [
      { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
      { to: "/app/repositories", label: "Repositories", icon: FolderGit2 },
      { to: "/app/explorer", label: "Code Explorer", icon: FileCode2 },
    ],
  },
  {
    heading: "Pipeline",
    items: [
      { to: "/app/tasks", label: "Task Studio", icon: ListChecks },
      { to: "/app/workflows", label: "Workflow Studio", icon: Activity },
      { to: "/app/implementations", label: "Implementation", icon: FileDiff },
      { to: "/app/validations", label: "Validation", icon: FlaskConical },
      { to: "/app/exports", label: "Export Center", icon: FileArchive },
    ],
  },
  {
    heading: "Evaluate",
    items: [{ to: "/app/benchmarks", label: "Benchmarks", icon: Trophy }],
  },
];

function getBreadcrumb(pathname: string): { group: string; page: string } {
  if (pathname === "/app" || pathname === "/app/") {
    return { group: "Workspace", page: "Overview" };
  }
  for (const grp of NAV_GROUPS) {
    for (const item of grp.items) {
      if (item.to !== "/app" && pathname.startsWith(item.to)) {
        return { group: grp.heading, page: item.label };
      }
    }
  }
  return { group: "Workspace", page: "Overview" };
}

export function ForgeLogo({ collapsed = false }: { collapsed?: boolean }) {
  return (
    <div className="flex items-center gap-2.5">
      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2">
        <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" aria-hidden="true">
          <path
            d="M5 7H19M12 7V18.5M7 13H10M14 13H17"
            stroke="currentColor"
            className="text-ember-text"
            strokeWidth="2.1"
            strokeLinecap="square"
          />
          <circle cx="12" cy="18.5" r="1.8" className="fill-verified" />
        </svg>
      </div>
      {!collapsed ? (
        <div className="min-w-0">
          <div className="truncate text-[14px] font-semibold tracking-tight text-ink-primary">
            TaskForge AI
          </div>
          <div className="truncate font-mono text-[10px] uppercase tracking-wider text-ink-tertiary">
            Coding Task Factory
          </div>
        </div>
      ) : null}
    </div>
  );
}

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const {
    ambientEnabled,
    toggleAmbient,
    sidebarCollapsed,
    toggleSidebarCollapsed,
    activeRepoId,
    setActiveRepoId,
  } = usePreferences();

  const [mobileOpen, setMobileOpen] = useState(false);

  useEffect(() => {
    setMobileOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    if (!mobileOpen) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") setMobileOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mobileOpen]);

  const healthInterval = useVisibleRefetchInterval(8000);
  const reposInterval = useVisibleRefetchInterval(10000);
  const streamStatus = useStreamStatus();

  const { data: health, isError: healthError } = useQuery({
    queryKey: ["backend-health"],
    queryFn: () => apiFetch<HealthResponse>("/health"),
    refetchInterval: healthInterval,
    retry: 1,
  });

  const { data: repositories } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
    enabled: Boolean(user),
    refetchInterval: reposInterval,
  });

  const readyRepos = useMemo(
    () => (repositories || []).filter((r) => r.status === "ready"),
    [repositories]
  );

  useEffect(() => {
    if (!activeRepoId && readyRepos.length > 0) {
      setActiveRepoId(readyRepos[0].id);
    }
  }, [activeRepoId, readyRepos, setActiveRepoId]);

  const repoOptions = useMemo(
    () =>
      readyRepos.map((r) => ({
        value: r.id,
        label: `${r.owner_name}/${r.repo_name}`,
        description: `SHA ${shortSha(r.resolved_commit_sha)}`,
      })),
    [readyRepos]
  );

  const handleRepoContextChange = (nextRepoId: string) => {
    setActiveRepoId(nextRepoId);
    if (location.pathname.startsWith("/app/explorer")) {
      navigate(`/app/explorer/${nextRepoId}`);
    }
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const breadcrumb = getBreadcrumb(location.pathname);

  const renderNavContent = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 items-center justify-between border-b border-border px-3">
        <Link
          to="/"
          className="flex min-w-0 items-center rounded-[8px] px-1 py-1 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
          title="TaskForge AI Landing Page"
        >
          <ForgeLogo collapsed={isCollapsed} />
        </Link>
        <button
          type="button"
          onClick={toggleSidebarCollapsed}
          aria-label={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          title={isCollapsed ? "Expand sidebar" : "Collapse sidebar"}
          className="hidden h-7 w-7 items-center justify-center rounded-[6px] text-ink-tertiary transition-colors hover:bg-surface-2 hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 lg:inline-flex"
        >
          {isCollapsed ? (
            <PanelLeftOpen className="h-4 w-4" strokeWidth={1.5} />
          ) : (
            <PanelLeftClose className="h-4 w-4" strokeWidth={1.5} />
          )}
        </button>
      </div>

      <nav className="flex-1 space-y-5 overflow-y-auto px-2.5 py-4" aria-label="Workspace Navigation">
        {NAV_GROUPS.map((group) => (
          <div key={group.heading} className="space-y-1">
            {!isCollapsed ? (
              <div className="px-2.5 pb-1 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                {group.heading}
              </div>
            ) : null}
            {group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={item.to}
                  end={item.end}
                  title={isCollapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `relative flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-[14px] font-medium transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
                      isCollapsed ? "justify-center" : ""
                    } ${
                      isActive
                        ? "bg-surface-2 text-ink-primary shadow-card"
                        : "text-ink-secondary hover:bg-surface-2/60 hover:text-ink-primary"
                    }`
                  }
                >
                  {({ isActive }) => (
                    <>
                      {isActive ? (
                        <span
                          aria-hidden="true"
                          className="absolute bottom-1.5 left-0 top-1.5 w-[2.5px] rounded-r bg-ember"
                        />
                      ) : null}
                      <Icon
                        className={`h-4 w-4 shrink-0 ${
                          isActive ? "text-ember-text" : "text-ink-secondary"
                        }`}
                        strokeWidth={1.5}
                      />
                      {!isCollapsed ? <span className="truncate">{item.label}</span> : null}
                    </>
                  )}
                </NavLink>
              );
            })}
          </div>
        ))}
      </nav>

      <div className="border-t border-border p-3">
        {user ? (
          isCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <div
                title={`${user.full_name} (${user.role})`}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 font-mono text-[12px] font-semibold uppercase text-ink-primary"
              >
                {user.full_name.slice(0, 2)}
              </div>
              <button
                type="button"
                onClick={handleLogout}
                aria-label="Sign out"
                title="Sign out"
                className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ink-secondary hover:bg-surface-3 hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium text-ink-primary">
                    {user.full_name}
                  </p>
                  <p className="truncate font-mono text-[11.5px] text-ink-tertiary">
                    {user.email}
                  </p>
                </div>
                <Badge tone="info">{user.role}</Badge>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                onClick={handleLogout}
              >
                <LogOut className="h-3.5 w-3.5" strokeWidth={1.5} />
                <span>Sign out</span>
              </Button>
            </div>
          )
        ) : null}
      </div>
    </div>
  );

  const apiHealthy = Boolean(health && health.status === "ok" && health.database_ok);

  return (
    <div className="relative flex min-h-screen bg-canvas text-ink-primary">
      {ambientEnabled ? (
        <div
          className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-[0.38] dark:opacity-[0.48]"
          aria-hidden="true"
        >
          <AmbientBackground variant="dashboard" enabled={ambientEnabled} />
        </div>
      ) : null}

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-ember focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ember-fg"
      >
        Skip to main content
      </a>

      {/* Desktop Sidebar */}
      <aside
        className={`relative z-10 hidden shrink-0 border-r border-border bg-surface-1/78 backdrop-blur-[20px] transition-[width] duration-150 ease-forge lg:block ${
          sidebarCollapsed ? "w-16" : "w-64"
        }`}
      >
        {renderNavContent(sidebarCollapsed)}
      </aside>

      {/* Mobile Drawer */}
      {mobileOpen ? (
        <div
          className="fixed inset-0 z-50 flex lg:hidden"
          role="dialog"
          aria-modal="true"
          aria-label="Mobile Navigation"
        >
          <div
            className="fixed inset-0"
            style={{ backgroundColor: "var(--scrim-backdrop)" }}
            onClick={() => setMobileOpen(false)}
          />
          <aside className="relative z-10 flex h-full w-64 flex-col border-r border-border bg-surface-1">
            <button
              type="button"
              onClick={() => setMobileOpen(false)}
              aria-label="Close navigation menu"
              className="absolute right-2.5 top-3.5 flex h-7 w-7 items-center justify-center rounded-[6px] text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
            >
              <X className="h-4 w-4" strokeWidth={1.5} />
            </button>
            {renderNavContent(false)}
          </aside>
        </div>
      ) : null}

      <div className="relative z-10 flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border bg-surface-1/76 px-4 py-2 backdrop-blur-[20px] sm:px-6">
          <div className="flex min-w-0 items-center gap-3">
            <button
              type="button"
              onClick={() => setMobileOpen(true)}
              aria-label="Open navigation menu"
              className="inline-flex h-8 w-8 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ink-secondary hover:bg-surface-3 hover:text-ink-primary lg:hidden"
            >
              <Menu className="h-4 w-4" strokeWidth={1.5} />
            </button>

            <nav aria-label="Breadcrumb" className="hidden items-center gap-2 text-[13px] sm:flex">
              <span className="font-mono text-[11.5px] uppercase tracking-wider text-ink-tertiary">
                {breadcrumb.group}
              </span>
              <span className="text-ink-tertiary">/</span>
              <span className="font-medium text-ink-primary">{breadcrumb.page}</span>
            </nav>

            {repoOptions.length > 0 ? (
              <div className="hidden w-56 xl:block">
                <Select
                  aria-label="Active repository context"
                  value={activeRepoId}
                  onChange={handleRepoContextChange}
                  options={repoOptions}
                  placeholder="Select repository"
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Truthful Connection & Backend Health Indicator */}
            {(() => {
              const effectiveState =
                streamStatus.state !== "idle"
                  ? streamStatus.state
                  : healthError
                    ? "offline"
                    : health && !apiHealthy
                      ? "reconnecting"
                      : apiHealthy
                        ? "live"
                        : "checking";
              const stateLabel =
                effectiveState === "live"
                  ? "Live"
                  : effectiveState === "reconnecting"
                    ? "Reconnecting"
                    : effectiveState === "offline"
                      ? "Offline"
                      : "Checking";
              const dotClass =
                effectiveState === "live"
                  ? "bg-verified"
                  : effectiveState === "reconnecting"
                    ? "bg-warning animate-pulse"
                    : effectiveState === "offline"
                      ? "bg-danger"
                      : "bg-ink-tertiary";
              const lastEventStr = streamStatus.lastEventAt
                ? new Date(streamStatus.lastEventAt).toLocaleTimeString()
                : null;

              return (
                <div
                  className="hidden items-center gap-2 rounded-[8px] border border-border bg-surface-2 px-2.5 py-1 font-mono text-[11.5px] md:inline-flex"
                  title={
                    lastEventStr
                      ? `Last stream event at ${lastEventStr}`
                      : "Live status from /api/v1/health and workflow SSE stream"
                  }
                >
                  <span className="inline-flex items-center gap-1.5">
                    <span className={`h-2 w-2 rounded-[2px] ${dotClass}`} aria-hidden="true" />
                    <span
                      className={
                        effectiveState === "live"
                          ? "text-verified"
                          : effectiveState === "reconnecting"
                            ? "text-warning"
                            : effectiveState === "offline"
                              ? "text-danger"
                              : "text-ink-tertiary"
                      }
                    >
                      {stateLabel}
                    </span>
                  </span>
                  <span className="text-border-strong">|</span>
                  {health ? (
                    <span className="text-ink-secondary">
                      {health.environment}
                      {health.version ? ` v${health.version}` : ""} | DB{" "}
                      {health.database_ok ? "OK" : "Down"}
                      {typeof health.sandbox_available === "boolean"
                        ? ` | Sandbox ${health.sandbox_available ? "OK" : "Standby"}`
                        : ""}
                    </span>
                  ) : healthError ? (
                    <span className="text-ink-tertiary">Backend unreachable</span>
                  ) : (
                    <span className="text-ink-tertiary">Probing API</span>
                  )}
                  {lastEventStr ? (
                    <>
                      <span className="text-border-strong">|</span>
                      <span className="tabular-nums text-ink-tertiary">{lastEventStr}</span>
                    </>
                  ) : null}
                </div>
              );
            })()}

            <CommandPalette />

            <button
              type="button"
              onClick={toggleAmbient}
              aria-pressed={ambientEnabled}
              aria-label={`Ambient background: ${ambientEnabled ? "On" : "Off"}`}
              title={`Ambient background: ${ambientEnabled ? "On" : "Off"}`}
              className={`inline-flex h-8 items-center gap-1.5 rounded-[8px] border px-2.5 font-mono text-[11.5px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
                ambientEnabled
                  ? "border-ember/40 bg-ember-soft text-ember-text"
                  : "border-border-strong bg-surface-2 text-ink-secondary hover:bg-surface-3"
              }`}
            >
              <Sparkles className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="hidden sm:inline">Ambient: {ambientEnabled ? "On" : "Off"}</span>
            </button>

            <ThemeToggle compact />

            <Link
              to="/docs"
              aria-label="Documentation"
              className="hidden h-8 items-center gap-1 rounded-[8px] px-2 text-[13px] text-ink-secondary hover:bg-surface-2 hover:text-ink-primary sm:inline-flex"
            >
              <BookOpen className="h-3.5 w-3.5" strokeWidth={1.5} />
              <span className="hidden xl:inline">Docs</span>
            </Link>
          </div>
        </header>

        <main id="main-content" className="min-w-0 flex-1 p-5 text-[15px] leading-[24px] sm:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
