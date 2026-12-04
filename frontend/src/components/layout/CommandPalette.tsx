import { useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQueryClient } from "@tanstack/react-query";
import {
  Activity,
  BookOpen,
  FileArchive,
  FileCode2,
  FileDiff,
  FlaskConical,
  FolderGit2,
  GitBranch,
  Home,
  LayoutDashboard,
  ListChecks,
  Play,
  Plus,
  RefreshCw,
  Search,
  Settings,
  Sparkles,
  SunMoon,
  Trophy,
} from "lucide-react";
import { useTheme } from "../../lib/theme";
import { usePreferences } from "../../lib/preferences";
import type { Repository } from "../../types/api";
import { useToast } from "../ui";

const RECENT_COMMANDS_KEY = "taskforge_cmd_recent";

interface PaletteItem {
  id: string;
  group: "Recent" | "Actions" | "Repositories" | "Navigate";
  label: string;
  shortcut?: string;
  icon: typeof LayoutDashboard;
  run: () => void;
}

function isMacOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

function readRecentIds(): string[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = window.localStorage.getItem(RECENT_COMMANDS_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string").slice(0, 4) : [];
  } catch {
    return [];
  }
}

export function CommandPalette({
  onSwitchRepo,
}: {
  onSwitchRepo?: (repoId: string) => void;
}) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [recentIds, setRecentIds] = useState<string[]>(readRecentIds);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { cycleTheme, theme } = useTheme();
  const { toggleAmbient, ambientEnabled, activeRepoId, setActiveRepoId } = usePreferences();

  const shortcutLabel = useMemo(() => (isMacOS() ? "Cmd+K" : "Ctrl+K"), []);
  const repositories = queryClient.getQueryData<Repository[]>(["repositories"]) || [];
  const readyRepos = useMemo(
    () =>
      repositories.filter(
        (r) => r.status === "ready" && r.eligibility_status !== "ineligible",
      ),
    [repositories],
  );

  const navWithRepo = (path: string) => {
    if (activeRepoId) {
      return `${path}?repo=${encodeURIComponent(activeRepoId)}`;
    }
    return path;
  };

  const baseItems: PaletteItem[] = useMemo(
    () => [
      {
        id: "action-connect-repo",
        group: "Actions",
        label: "Connect repository",
        shortcut: "Action",
        icon: Plus,
        run: () => navigate("/app/repositories"),
      },
      {
        id: "action-run-workflow",
        group: "Actions",
        label: "Open Workflow Studio and run pipeline",
        shortcut: "Run",
        icon: Play,
        run: () => navigate(navWithRepo("/app/workflows")),
      },
      {
        id: "action-refresh",
        group: "Actions",
        label: "Refresh workspace telemetry",
        shortcut: "Sync",
        icon: RefreshCw,
        run: () => {
          queryClient.invalidateQueries();
          toast.info("Workspace synced", "Refreshing live API telemetry.");
        },
      },
      {
        id: "action-theme",
        group: "Actions",
        label: `Cycle theme (current: ${theme})`,
        shortcut: "Theme",
        icon: SunMoon,
        run: () => cycleTheme(),
      },
      {
        id: "action-ambient",
        group: "Actions",
        label: `Turn ambient background ${ambientEnabled ? "Off" : "On"}`,
        shortcut: "Visual",
        icon: Sparkles,
        run: () => toggleAmbient(),
      },
      ...readyRepos.map((repo) => ({
        id: `repo-switch-${repo.id}`,
        group: "Repositories" as const,
        label: `Switch repository context: ${repo.owner_name}/${repo.repo_name}`,
        shortcut: repo.id === activeRepoId ? "Active" : "Select",
        icon: GitBranch,
        run: () => {
          if (onSwitchRepo) {
            onSwitchRepo(repo.id);
          } else {
            setActiveRepoId(repo.id);
          }
          toast.info("Repository selected", `${repo.owner_name}/${repo.repo_name}`);
        },
      })),
      {
        id: "nav-overview",
        group: "Navigate",
        label: "Overview Dashboard",
        shortcut: "G O",
        icon: LayoutDashboard,
        run: () => navigate(navWithRepo("/app")),
      },
      {
        id: "nav-repos",
        group: "Navigate",
        label: "Repositories",
        shortcut: "G R",
        icon: FolderGit2,
        run: () => navigate(navWithRepo("/app/repositories")),
      },
      {
        id: "nav-explorer",
        group: "Navigate",
        label: "Code Explorer",
        shortcut: "G E",
        icon: FileCode2,
        run: () =>
          navigate(
            activeRepoId
              ? `/app/explorer/${activeRepoId}?repo=${encodeURIComponent(activeRepoId)}`
              : "/app/explorer",
          ),
      },
      {
        id: "nav-task-sets",
        group: "Navigate",
        label: "Task Sets (5-Task Matrix)",
        shortcut: "G M",
        icon: ListChecks,
        run: () => navigate(navWithRepo("/app/task-sets")),
      },
      {
        id: "nav-tasks",
        group: "Navigate",
        label: "Task Studio",
        shortcut: "G T",
        icon: ListChecks,
        run: () => navigate(navWithRepo("/app/tasks")),
      },
      {
        id: "nav-workflows",
        group: "Navigate",
        label: "Workflow Studio",
        shortcut: "G W",
        icon: Activity,
        run: () => navigate(navWithRepo("/app/workflows")),
      },
      {
        id: "nav-impl",
        group: "Navigate",
        label: "Implementation",
        shortcut: "G I",
        icon: FileDiff,
        run: () => navigate(navWithRepo("/app/implementations")),
      },
      {
        id: "nav-val",
        group: "Navigate",
        label: "Validation Center",
        shortcut: "G V",
        icon: FlaskConical,
        run: () => navigate(navWithRepo("/app/validations")),
      },
      {
        id: "nav-export",
        group: "Navigate",
        label: "Export Center",
        shortcut: "G X",
        icon: FileArchive,
        run: () => navigate(navWithRepo("/app/exports")),
      },
      {
        id: "nav-submission-kit",
        group: "Navigate",
        label: "Submission Kit",
        shortcut: "G K",
        icon: FileArchive,
        run: () => navigate(navWithRepo("/app/submission-kit")),
      },
      {
        id: "nav-bench",
        group: "Navigate",
        label: "Benchmarks (Extras)",
        shortcut: "G B",
        icon: Trophy,
        run: () => navigate(navWithRepo("/app/benchmarks")),
      },
      {
        id: "nav-settings",
        group: "Navigate",
        label: "Settings",
        shortcut: "G S",
        icon: Settings,
        run: () => navigate(navWithRepo("/app/settings")),
      },
      {
        id: "nav-docs",
        group: "Navigate",
        label: "Documentation",
        shortcut: "G D",
        icon: BookOpen,
        run: () => navigate("/docs"),
      },
      {
        id: "nav-home",
        group: "Navigate",
        label: "Landing Page",
        shortcut: "G H",
        icon: Home,
        run: () => navigate("/"),
      },
    ],
    [
      activeRepoId,
      ambientEnabled,
      cycleTheme,
      navigate,
      onSwitchRepo,
      queryClient,
      readyRepos,
      setActiveRepoId,
      theme,
      toast,
      toggleAmbient,
    ],
  );

  const items: PaletteItem[] = useMemo(() => {
    if (query.trim() || recentIds.length === 0) return baseItems;
    const recentItems = recentIds
      .map((id) => baseItems.find((item) => item.id === id))
      .filter((x): x is PaletteItem => Boolean(x))
      .map((item) => ({ ...item, id: `recent-${item.id}`, group: "Recent" as const }));
    return [...recentItems, ...baseItems];
  }, [baseItems, query, recentIds]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q),
    );
  }, [items, query]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query, open]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setOpen((prev) => !prev);
      } else if (event.key === "Escape") {
        setOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const executeItem = (item: PaletteItem) => {
    const rawId = item.id.replace(/^recent-/, "");
    const nextRecent = [rawId, ...recentIds.filter((x) => x !== rawId)].slice(0, 4);
    setRecentIds(nextRecent);
    try {
      window.localStorage.setItem(RECENT_COMMANDS_KEY, JSON.stringify(nextRecent));
    } catch {
      // Ignore storage quota errors
    }
    item.run();
    setOpen(false);
    setQuery("");
  };

  const handleInputKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (filtered.length === 0) return;
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((prev) => (prev + 1) % filtered.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex((prev) => (prev - 1 + filtered.length) % filtered.length);
    } else if (event.key === "Enter") {
      event.preventDefault();
      const target = filtered[activeIndex];
      if (target) executeItem(target);
    }
  };

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        aria-label={`Open command palette (${shortcutLabel})`}
        className="inline-flex h-8 items-center gap-2 rounded-[8px] border border-border-strong bg-surface-2 px-2.5 text-[13px] text-ink-secondary transition-colors duration-150 hover:bg-surface-3 hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
      >
        <Search className="h-3.5 w-3.5" strokeWidth={1.5} />
        <span className="hidden md:inline">Jump or run...</span>
        <kbd className="rounded-[4px] border border-border-strong bg-surface-1 px-1.5 py-0.5 font-mono text-[11px] text-ink-tertiary">
          {shortcutLabel}
        </kbd>
      </button>
    );
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-24"
      style={{ backgroundColor: "var(--scrim-backdrop)" }}
      onClick={() => setOpen(false)}
    >
      <div
        className="forge-glass-panel w-full max-w-lg overflow-hidden rounded-[12px] border border-border-strong shadow-card-active"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2.5 border-b border-border px-3.5 py-3">
          <Search className="h-4 w-4 text-ink-tertiary" strokeWidth={1.5} />
          <input
            autoFocus
            type="text"
            aria-label="Search pages and actions"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={handleInputKeyDown}
            placeholder="Type a page, repository, or action..."
            className="w-full bg-transparent text-[14px] text-ink-primary placeholder:text-ink-tertiary focus:outline-none"
          />
          <button
            type="button"
            onClick={() => setOpen(false)}
            className="rounded-[6px] border border-border bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] text-ink-tertiary hover:text-ink-primary"
          >
            ESC
          </button>
        </div>

        <div role="listbox" aria-label="Command results" className="max-h-80 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="p-4 text-center text-[13px] text-ink-secondary">
              No matching pages, repositories, or actions.
            </p>
          ) : (
            filtered.map((item, idx) => {
              const Icon = item.icon;
              const isActive = idx === activeIndex;
              return (
                <button
                  key={item.id}
                  type="button"
                  role="option"
                  aria-selected={isActive}
                  onMouseEnter={() => setActiveIndex(idx)}
                  onClick={() => executeItem(item)}
                  className={`flex w-full items-center justify-between rounded-[8px] px-3 py-2 text-left text-[13.5px] transition-colors ${
                    isActive
                      ? "bg-surface-2 text-ink-primary"
                      : "text-ink-secondary hover:bg-surface-2/70 hover:text-ink-primary"
                  }`}
                >
                  <span className="flex min-w-0 items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 shrink-0 ${
                        item.group === "Actions"
                          ? "text-ember-text"
                          : item.group === "Repositories"
                            ? "text-verified"
                            : "text-tungsten"
                      }`}
                      strokeWidth={1.5}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  <span className="ml-2 shrink-0 font-mono text-[11px] text-ink-tertiary">
                    {item.group === "Recent" ? "Recent" : item.shortcut}
                  </span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
