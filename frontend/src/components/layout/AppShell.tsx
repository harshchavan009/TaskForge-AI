import { useEffect, useMemo, useRef, useState } from "react";
import { Link, NavLink, Outlet, useLocation, useNavigate, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  BookOpen,
  ChevronDown,
  ChevronRight,
  ClipboardCheck,
  FileArchive,
  FileCode2,
  FileDiff,
  FlaskConical,
  FolderGit2,
  HelpCircle,
  Layers,
  LayoutDashboard,
  ListChecks,
  LogOut,
  Menu,
  PanelLeftClose,
  PanelLeftOpen,
  Settings,
  Sparkles,
  SunMoon,
  Trophy,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "../../lib/auth";
import { usePreferences } from "../../lib/preferences";
import { useTheme } from "../../lib/theme";
import { useLiveHealth } from "../../lib/health";
import { apiFetch } from "../../lib/api";
import { useVisibleRefetchInterval } from "../../lib/live";
import { useStreamStatus } from "../../lib/stream";
import type { Repository, WorkflowRun } from "../../types/api";
import { shortSha } from "../../lib/utils";
import { Badge, Button, Select, Timestamp } from "../ui";
import { AmbientBackground } from "../three/AmbientBackground";
import { CommandPalette } from "./CommandPalette";
import { KeyboardShortcutsModal } from "./KeyboardShortcutsModal";
import { ThemeToggle } from "./ThemeToggle";

interface NavItem {
  to: string;
  label: string;
  icon: typeof LayoutDashboard;
  end?: boolean;
  badge?: number;
  badgeTitle?: string;
}

interface NavGroup {
  heading: string;
  items: NavItem[];
  collapsible?: boolean;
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
  const { resolvedTheme, cycleTheme } = useTheme();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();
  const {
    ambientEnabled,
    toggleAmbient,
    sidebarCollapsed,
    toggleSidebarCollapsed,
    activeRepoId,
    setActiveRepoId,
  } = usePreferences();

  const [mobileOpen, setMobileOpen] = useState(false);
  const [statusOpen, setStatusOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [shortcutsOpen, setShortcutsOpen] = useState(false);
  const [extrasExpanded, setExtrasExpanded] = useState(() =>
    typeof window !== "undefined" ? window.location.pathname.startsWith("/app/benchmarks") : false,
  );
  const [isOffline, setIsOffline] = useState(() =>
    typeof navigator !== "undefined" ? !navigator.onLine : false,
  );
  const statusRef = useRef<HTMLDivElement>(null);
  const userMenuRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setMobileOpen(false);
    setStatusOpen(false);
    setUserMenuOpen(false);
  }, [location.pathname]);

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        setMobileOpen(false);
        setStatusOpen(false);
        setUserMenuOpen(false);
        setShortcutsOpen(false);
        return;
      }
      if (e.key === "?" && !e.metaKey && !e.ctrlKey && !e.altKey) {
        const target = e.target as HTMLElement | null;
        const tag = target?.tagName?.toLowerCase();
        if (
          tag === "input" ||
          tag === "textarea" ||
          tag === "select" ||
          target?.isContentEditable
        ) {
          return;
        }
        e.preventDefault();
        setShortcutsOpen((prev) => !prev);
      }
    };
    const onClickOutside = (e: MouseEvent) => {
      if (statusRef.current && !statusRef.current.contains(e.target as Node)) {
        setStatusOpen(false);
      }
      if (userMenuRef.current && !userMenuRef.current.contains(e.target as Node)) {
        setUserMenuOpen(false);
      }
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("mousedown", onClickOutside);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("mousedown", onClickOutside);
    };
  }, []);

  const reposInterval = useVisibleRefetchInterval(10000);
  const wfInterval = useVisibleRefetchInterval(10000);
  const { state: healthState, health, latencyMs } = useLiveHealth(8000);
  const streamStatus = useStreamStatus();

  const { data: repositories } = useQuery({
    queryKey: ["repositories"],
    queryFn: () => apiFetch<Repository[]>("/repositories"),
    enabled: Boolean(user),
    refetchInterval: reposInterval,
  });

  const { data: workflows } = useQuery({
    queryKey: ["workflows"],
    queryFn: () => apiFetch<WorkflowRun[]>("/workflows"),
    enabled: Boolean(user),
    refetchInterval: wfInterval,
  });

  const readyRepos = useMemo(
    () =>
      (repositories || []).filter(
        (r) => r.status === "ready" && r.eligibility_status !== "ineligible",
      ),
    [repositories],
  );

  // Sync URL ?repo= <-> activeRepoId cleanly on load / deep-link
  const urlRepoParam = searchParams.get("repo") || "";
  useEffect(() => {
    if (readyRepos.length === 0) return;
    if (urlRepoParam && readyRepos.some((r) => r.id === urlRepoParam)) {
      if (activeRepoId !== urlRepoParam) {
        setActiveRepoId(urlRepoParam);
      }
      return;
    }
    const targetRepoId =
      activeRepoId && readyRepos.some((r) => r.id === activeRepoId)
        ? activeRepoId
        : readyRepos[0].id;
    if (activeRepoId !== targetRepoId) {
      setActiveRepoId(targetRepoId);
    }
    if (!urlRepoParam && targetRepoId) {
      const next = new URLSearchParams(searchParams);
      next.set("repo", targetRepoId);
      setSearchParams(next, { replace: true });
    }
  }, [urlRepoParam, activeRepoId, readyRepos, setActiveRepoId, searchParams, setSearchParams]);

  const activeRepo = useMemo(
    () => readyRepos.find((r) => r.id === activeRepoId) || readyRepos[0] || null,
    [readyRepos, activeRepoId],
  );

  const runningWorkflowCount = useMemo(() => {
    const n = (workflows || []).filter((w) => ["queued", "running"].includes(w.status)).length;
    return n > 0 ? n : undefined;
  }, [workflows]);

  const navGroups: NavGroup[] = useMemo(
    () => [
      {
        heading: "Workspace",
        items: [
          { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
          {
            to: "/app/repositories",
            label: "Repositories",
            icon: FolderGit2,
            badge: repositories?.length ? repositories.length : undefined,
            badgeTitle: repositories?.length
              ? `${repositories.length} connected repositor${repositories.length === 1 ? "y" : "ies"}`
              : undefined,
          },
          {
            to: "/app/explorer",
            label: "Code Explorer",
            icon: FileCode2,
          },
        ],
      },
      {
        heading: "Pipeline",
        items: [
          { to: "/app/task-sets", label: "Task Sets", icon: Layers },
          { to: "/app/tasks", label: "Task Studio", icon: ListChecks },
          {
            to: "/app/workflows",
            label: "Workflow Studio",
            icon: Activity,
            badge: runningWorkflowCount,
            badgeTitle: runningWorkflowCount
              ? `${runningWorkflowCount} active pipeline run${runningWorkflowCount === 1 ? "" : "s"}`
              : undefined,
          },
          { to: "/app/implementations", label: "Solution & Tests", icon: FileDiff },
          { to: "/app/validations", label: "Validation Center", icon: FlaskConical },
          { to: "/app/exports", label: "Export Center", icon: FileArchive },
          { to: "/app/submission-kit", label: "Submission Kit", icon: ClipboardCheck },
        ],
      },
      {
        heading: "Extras",
        collapsible: true,
        items: [{ to: "/app/benchmarks", label: "Benchmarks", icon: Trophy }],
      },
      {
        heading: "System",
        items: [{ to: "/app/settings", label: "Settings", icon: Settings }],
      },
    ],
    [repositories?.length, runningWorkflowCount],
  );

  const breadcrumb = useMemo(() => {
    if (location.pathname === "/app" || location.pathname === "/app/") {
      return { group: "Workspace", page: "Overview" };
    }
    for (const grp of navGroups) {
      for (const item of grp.items) {
        if (item.to !== "/app" && location.pathname.startsWith(item.to)) {
          return { group: grp.heading, page: item.label };
        }
      }
    }
    return { group: "Workspace", page: "Overview" };
  }, [location.pathname, navGroups]);

  // Dynamic document title per page
  useEffect(() => {
    document.title = `TaskForge AI | ${breadcrumb.page}`;
  }, [breadcrumb.page]);

  const repoOptions = useMemo(
    () =>
      readyRepos.map((r) => ({
        value: r.id,
        label: `${r.owner_name}/${r.repo_name}`,
        description: `SHA ${shortSha(r.resolved_commit_sha)}`,
      })),
    [readyRepos],
  );

  const handleRepoContextChange = (nextRepoId: string) => {
    setActiveRepoId(nextRepoId);
    if (location.pathname.startsWith("/app/explorer")) {
      navigate(`/app/explorer/${nextRepoId}?repo=${encodeURIComponent(nextRepoId)}`);
      return;
    }
    const nextParams = new URLSearchParams(searchParams);
    if (nextRepoId) {
      nextParams.set("repo", nextRepoId);
    } else {
      nextParams.delete("repo");
    }
    setSearchParams(nextParams, { replace: true });
  };

  const activeCommitParam = searchParams.get("commit") || activeRepo?.baseline_commit_sha || activeRepo?.resolved_commit_sha || "";

  const withRepoQuery = (baseTo: string) => {
    if (!activeRepoId) return baseTo;
    const params = new URLSearchParams();
    params.set("repo", activeRepoId);
    if (activeCommitParam) {
      params.set("commit", activeCommitParam);
    }
    if (baseTo === "/app/explorer") {
      return `/app/explorer/${activeRepoId}?${params.toString()}`;
    }
    return `${baseTo}?${params.toString()}`;
  };

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  const effectiveStreamState =
    streamStatus.state !== "idle"
      ? streamStatus.state
      : healthState === "unreachable"
        ? "offline"
        : healthState === "degraded"
          ? "reconnecting"
          : healthState === "online"
            ? "live"
            : "checking";

  const statusLabel =
    effectiveStreamState === "live"
      ? "Live"
      : effectiveStreamState === "reconnecting"
        ? "Degraded"
        : effectiveStreamState === "offline"
          ? "Offline"
          : "Checking";

  const statusDotClass =
    effectiveStreamState === "live"
      ? "bg-verified"
      : effectiveStreamState === "reconnecting"
        ? "bg-warning animate-pulse"
        : effectiveStreamState === "offline"
          ? "bg-danger"
          : "bg-ink-tertiary";

  const renderNavContent = (isCollapsed: boolean) => (
    <div className="flex h-full flex-col">
      <div className="flex h-14 shrink-0 items-center justify-between border-b border-border px-3">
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
        {navGroups.map((group) => {
          const isGroupOpen = group.collapsible ? extrasExpanded : true;
          return (
            <div key={group.heading} className="space-y-1">
              {!isCollapsed ? (
                group.collapsible ? (
                  <button
                    type="button"
                    onClick={() => setExtrasExpanded((v) => !v)}
                    aria-expanded={isGroupOpen}
                    className="flex w-full items-center justify-between rounded-[6px] px-2.5 py-1 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary hover:bg-surface-2/60 hover:text-ink-primary"
                  >
                    <span>{group.heading}</span>
                    {isGroupOpen ? (
                      <ChevronDown className="h-3.5 w-3.5" strokeWidth={1.5} />
                    ) : (
                      <ChevronRight className="h-3.5 w-3.5" strokeWidth={1.5} />
                    )}
                  </button>
                ) : (
                  <div className="px-2.5 pb-1 font-mono text-[11px] uppercase tracking-wider text-ink-tertiary">
                    {group.heading}
                  </div>
                )
              ) : null}
              {isGroupOpen
                ? group.items.map((item) => {
              const Icon = item.icon;
              return (
                <NavLink
                  key={item.to}
                  to={withRepoQuery(item.to)}
                  end={item.end}
                  title={isCollapsed ? item.label : undefined}
                  className={({ isActive }) =>
                    `relative flex items-center gap-2.5 rounded-[8px] px-2.5 py-2 text-[14px] font-medium transition-colors duration-150 ease-forge focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
                      isCollapsed ? "justify-center" : ""
                    } ${
                      isActive
                        ? "bg-surface-2 text-ink-primary shadow-card"
                        : "text-ink-secondary hover:bg-surface-2/70 hover:text-ink-primary"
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
                      {!isCollapsed ? (
                        <span className="flex min-w-0 flex-1 items-center justify-between gap-2">
                          <span className="truncate">{item.label}</span>
                          {item.badge !== undefined ? (
                            <span
                              title={item.badgeTitle}
                              aria-label={item.badgeTitle}
                              className="rounded-[5px] border border-border bg-surface-3 px-1.5 py-0.5 font-mono text-[10.5px] tabular-nums text-ink-secondary"
                            >
                              {item.badge}
                            </span>
                          ) : null}
                        </span>
                      ) : null}
                    </>
                  )}
                </NavLink>
              );
            })
                : null}
          </div>
          );
        })}
      </nav>

      {/* Pinned user block (always visible cleanly inside sticky 100vh rail) */}
      <div ref={userMenuRef} className="relative shrink-0 border-t border-border p-3">
        {user ? (
          isCollapsed ? (
            <div className="flex flex-col items-center gap-2">
              <button
                type="button"
                onClick={() => navigate(withRepoQuery("/app/settings"))}
                title={`${user.full_name} (${user.role}) - Settings`}
                className="flex h-8 w-8 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 font-mono text-[12px] font-semibold uppercase text-ink-primary hover:bg-surface-3"
              >
                {user.full_name.slice(0, 2)}
              </button>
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
            <div className="space-y-2">
              <button
                type="button"
                onClick={() => setUserMenuOpen((prev) => !prev)}
                aria-expanded={userMenuOpen}
                aria-label="Open account menu"
                className="flex w-full items-center justify-between gap-2 rounded-[8px] border border-border bg-surface-2 px-2.5 py-2 text-left transition-colors hover:border-border-strong hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
              >
                <div className="min-w-0">
                  <p className="truncate text-[13.5px] font-medium text-ink-primary">
                    {user.full_name}
                  </p>
                  <p className="truncate font-mono text-[11.5px] text-ink-tertiary">
                    {user.email}
                  </p>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  <Badge tone="info">{user.role}</Badge>
                  <ChevronDown className="h-3.5 w-3.5 text-ink-tertiary" strokeWidth={1.5} />
                </div>
              </button>

              {userMenuOpen ? (
                <div
                  role="menu"
                  aria-label="User menu"
                  className="absolute bottom-full left-3 right-3 z-40 mb-1.5 space-y-1 rounded-[10px] border border-border-strong bg-surface-1 p-1.5 shadow-card-active"
                >
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => navigate(withRepoQuery("/app/settings"))}
                    className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[13px] text-ink-primary hover:bg-surface-2"
                  >
                    <Settings className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
                    <span>Profile &amp; Settings</span>
                  </button>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={cycleTheme}
                    className="flex w-full items-center gap-2 rounded-[6px] px-2.5 py-1.5 text-[13px] text-ink-primary hover:bg-surface-2"
                  >
                    <SunMoon className="h-3.5 w-3.5 text-ink-secondary" strokeWidth={1.5} />
                    <span>Cycle theme ({resolvedTheme})</span>
                  </button>
                </div>
              ) : null}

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

  return (
    <div className="relative flex min-h-screen text-ink-primary">
      {/* Right-rail/margin ambient layer: dedicated dark or light studio footage + matching directional mask */}
      {ambientEnabled ? (
        <div
          className={`pointer-events-none fixed inset-0 z-0 overflow-hidden ${
            resolvedTheme === "dark" ? "opacity-[0.52]" : "opacity-[0.68]"
          }`}
          aria-hidden="true"
        >
          <AmbientBackground variant="dashboard" enabled={ambientEnabled} />
          <div
            className="absolute inset-0"
            style={{
              background:
                "radial-gradient(circle at 86% 80%, rgb(var(--bg-base-rgb) / 0.08) 0%, rgb(var(--bg-base-rgb) / 0.78) 56%, rgb(var(--bg-base-rgb) / 0.95) 100%), linear-gradient(90deg, rgb(var(--bg-base-rgb) / 0.92) 0%, rgb(var(--bg-base-rgb) / 0.66) 48%, rgb(var(--bg-base-rgb) / 0.10) 100%)",
            }}
          />
        </div>
      ) : null}

      <a
        href="#main-content"
        className="sr-only focus:not-sr-only focus:fixed focus:left-4 focus:top-4 focus:z-50 focus:rounded-[8px] focus:bg-ember focus:px-3 focus:py-2 focus:text-sm focus:font-medium focus:text-ember-fg"
      >
        Skip to main content
      </a>

      {/* Desktop Sticky 100vh Sidebar */}
      <aside
        className={`relative z-20 hidden shrink-0 border-r border-border bg-surface-1 transition-[width] duration-150 ease-forge lg:sticky lg:top-0 lg:block lg:h-screen ${
          resolvedTheme === "dark" ? "bg-surface-1/82 backdrop-blur-[18px]" : "bg-surface-1"
        } ${sidebarCollapsed ? "w-16" : "w-64"}`}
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
        {/* Frosted Top Bar */}
        <header
          className={`sticky top-0 z-30 flex min-h-14 flex-wrap items-center justify-between gap-3 border-b border-border px-4 py-2 sm:px-6 ${
            resolvedTheme === "dark"
              ? "bg-surface-1/82 backdrop-blur-[18px]"
              : "bg-surface-1/90 backdrop-blur-[18px]"
          }`}
        >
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
              <div className="w-48 sm:w-60">
                <Select
                  aria-label="Global repository context"
                  value={activeRepo?.id || ""}
                  onChange={handleRepoContextChange}
                  options={repoOptions}
                  placeholder="Select repository"
                />
              </div>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {/* Compact Status Pill expanding cleanly to Telemetry Popover */}
            <div ref={statusRef} className="relative">
              <button
                type="button"
                onClick={() => setStatusOpen((p) => !p)}
                aria-expanded={statusOpen}
                aria-haspopup="dialog"
                aria-label={`System status: ${statusLabel}`}
                className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-border-strong bg-surface-2 px-2.5 font-mono text-[11.5px] text-ink-primary transition-colors hover:bg-surface-3 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
              >
                <span className={`h-2 w-2 rounded-[2px] ${statusDotClass}`} aria-hidden="true" />
                <span>{statusLabel}</span>
                {latencyMs !== null ? (
                  <span className="hidden tabular-nums text-ink-tertiary md:inline">
                    {latencyMs}ms
                  </span>
                ) : null}
              </button>

              {statusOpen ? (
                <div
                  role="dialog"
                  aria-label="System telemetry details"
                  className="absolute right-0 top-full z-40 mt-2 w-72 rounded-[10px] border border-border-strong bg-surface-1 p-4 font-mono text-[12px] shadow-card-active"
                >
                  <div className="mb-2.5 flex items-center justify-between border-b border-border pb-2">
                    <span className="font-semibold text-ink-primary">System Telemetry</span>
                    <span className="text-ink-tertiary">{health?.version ? `v${health.version}` : "API"}</span>
                  </div>
                  <dl className="space-y-2">
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-tertiary">API State</dt>
                      <dd className="uppercase text-ink-primary">{healthState}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-tertiary">Environment</dt>
                      <dd className="text-ink-primary">{health?.environment || "unreachable"}</dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-tertiary">Database</dt>
                      <dd className={health?.database_ok ? "text-verified" : "text-danger"}>
                        {health ? (health.database_ok ? "OK" : "Down") : "Unknown"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-tertiary">Sandbox</dt>
                      <dd className="text-ink-primary">
                        {health?.sandbox_isolation || "docker_unavailable"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-tertiary">Measured RTT</dt>
                      <dd className="tabular-nums text-ink-primary">
                        {latencyMs !== null ? `${latencyMs} ms` : "Pending"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-2">
                      <dt className="text-ink-tertiary">SSE Stream</dt>
                      <dd className="uppercase text-ink-primary">{streamStatus.state}</dd>
                    </div>
                    {streamStatus.lastEventAt ? (
                      <div className="flex justify-between gap-2">
                        <dt className="text-ink-tertiary">Last Event</dt>
                        <dd className="text-ink-secondary">
                          <Timestamp value={streamStatus.lastEventAt} />
                        </dd>
                      </div>
                    ) : null}
                  </dl>
                </div>
              ) : null}
            </div>

            <CommandPalette onSwitchRepo={handleRepoContextChange} />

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

            <button
              type="button"
              onClick={() => setShortcutsOpen(true)}
              aria-label="Keyboard shortcuts (?)"
              title="Keyboard shortcuts (?)"
              className="hidden h-8 w-8 items-center justify-center rounded-[8px] border border-border bg-surface-2 text-ink-secondary transition-colors hover:bg-surface-3 hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 sm:inline-flex"
            >
              <HelpCircle className="h-3.5 w-3.5" strokeWidth={1.5} />
            </button>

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

        {isOffline ? (
          <div
            role="alert"
            className="flex items-center justify-center gap-2 border-b border-danger/35 bg-danger-soft px-4 py-2 text-[13px] font-medium text-danger"
          >
            <WifiOff className="h-4 w-4 shrink-0" strokeWidth={1.75} />
            <span>Your browser is offline. Live polling and actions are paused until reconnected.</span>
          </div>
        ) : null}

        <main id="main-content" className="min-w-0 flex-1 px-5 pb-10 pt-7 sm:px-8 sm:pt-8">
          <div
            className={`mx-auto w-full ${
              location.pathname.startsWith("/app/explorer") ||
              location.pathname.startsWith("/app/task-sets") ||
              location.pathname.startsWith("/app/implementations") ||
              location.pathname.startsWith("/app/validations") ||
              location.pathname.startsWith("/app/benchmarks") ||
              location.pathname.startsWith("/app/exports")
                ? "max-w-[1680px]"
                : "max-w-[1440px]"
            }`}
          >
            <Outlet />
          </div>
        </main>
      </div>
      <KeyboardShortcutsModal
        open={shortcutsOpen}
        onClose={() => setShortcutsOpen(false)}
      />
    </div>
  );
}
