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
  Home,
  LayoutDashboard,
  ListChecks,
  Plus,
  RefreshCw,
  Search,
  Sparkles,
  SunMoon,
  Trophy,
} from "lucide-react";
import { useTheme } from "../../lib/theme";
import { usePreferences } from "../../lib/preferences";
import { useToast } from "../ui";

interface PaletteItem {
  id: string;
  group: "Navigate" | "Actions";
  label: string;
  shortcut?: string;
  icon: typeof LayoutDashboard;
  run: () => void;
}

function isMacOS(): boolean {
  if (typeof navigator === "undefined") return false;
  return /Mac|iPhone|iPad|iPod/i.test(navigator.platform || navigator.userAgent);
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const navigate = useNavigate();
  const queryClient = useQueryClient();
  const toast = useToast();
  const { cycleTheme, theme } = useTheme();
  const { toggleAmbient, ambientEnabled, activeRepoId } = usePreferences();

  const shortcutLabel = useMemo(() => (isMacOS() ? "Cmd+K" : "Ctrl+K"), []);

  const items: PaletteItem[] = useMemo(
    () => [
      {
        id: "action-connect-repo",
        group: "Actions",
        label: "Connect repository",
        shortcut: "Action",
        icon: Plus,
        run: () => navigate("/app/repositories?connect=1"),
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
      ...(activeRepoId
        ? [
            {
              id: "action-open-active-explorer",
              group: "Actions" as const,
              label: "Inspect active repository in Code Explorer",
              shortcut: "Repo",
              icon: FileCode2,
              run: () => navigate(`/app/explorer/${activeRepoId}`),
            },
          ]
        : []),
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
      {
        id: "nav-overview",
        group: "Navigate",
        label: "Overview Dashboard",
        shortcut: "G O",
        icon: LayoutDashboard,
        run: () => navigate("/app"),
      },
      {
        id: "nav-repos",
        group: "Navigate",
        label: "Repositories",
        shortcut: "G R",
        icon: FolderGit2,
        run: () => navigate("/app/repositories"),
      },
      {
        id: "nav-explorer",
        group: "Navigate",
        label: "Code Explorer",
        shortcut: "G E",
        icon: FileCode2,
        run: () => navigate("/app/explorer"),
      },
      {
        id: "nav-tasks",
        group: "Navigate",
        label: "Task Studio",
        shortcut: "G T",
        icon: ListChecks,
        run: () => navigate("/app/tasks"),
      },
      {
        id: "nav-workflows",
        group: "Navigate",
        label: "Workflow Studio",
        shortcut: "G W",
        icon: Activity,
        run: () => navigate("/app/workflows"),
      },
      {
        id: "nav-impl",
        group: "Navigate",
        label: "Implementation",
        shortcut: "G I",
        icon: FileDiff,
        run: () => navigate("/app/implementations"),
      },
      {
        id: "nav-val",
        group: "Navigate",
        label: "Validation Center",
        shortcut: "G V",
        icon: FlaskConical,
        run: () => navigate("/app/validations"),
      },
      {
        id: "nav-export",
        group: "Navigate",
        label: "Export Center",
        shortcut: "G X",
        icon: FileArchive,
        run: () => navigate("/app/exports"),
      },
      {
        id: "nav-bench",
        group: "Navigate",
        label: "Benchmarks",
        shortcut: "G B",
        icon: Trophy,
        run: () => navigate("/app/benchmarks"),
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
    [activeRepoId, ambientEnabled, cycleTheme, navigate, queryClient, theme, toast, toggleAmbient]
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) || item.group.toLowerCase().includes(q)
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
        className="w-full max-w-lg overflow-hidden rounded-[12px] border border-border-strong bg-surface-1/85 shadow-2xl backdrop-blur-[20px]"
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
            placeholder="Type a page or action..."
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
              No matching pages or actions.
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
                  <span className="flex items-center gap-2.5">
                    <Icon
                      className={`h-4 w-4 ${
                        item.group === "Actions" ? "text-ember-text" : "text-tungsten"
                      }`}
                      strokeWidth={1.5}
                    />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono text-[11px] text-ink-tertiary">
                    {item.shortcut}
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
