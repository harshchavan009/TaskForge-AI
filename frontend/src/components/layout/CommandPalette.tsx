import { useEffect, useState } from "react";
import { useNavigate } from "react-router-dom";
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
  Search,
  Trophy,
} from "lucide-react";

const COMMAND_ITEMS = [
  { label: "Overview Dashboard", path: "/app", icon: LayoutDashboard, shortcut: "G O" },
  { label: "Repository Workspace", path: "/app/repositories", icon: FolderGit2, shortcut: "G R" },
  { label: "Code Explorer", path: "/app/explorer", icon: FileCode2, shortcut: "G E" },
  { label: "Task Generation Studio", path: "/app/tasks", icon: ListChecks, shortcut: "G T" },
  { label: "Agent Workflow Studio", path: "/app/workflows", icon: Activity, shortcut: "G W" },
  { label: "Reference Implementation", path: "/app/implementations", icon: FileDiff, shortcut: "G I" },
  { label: "Testing & Validation Center", path: "/app/validations", icon: FlaskConical, shortcut: "G V" },
  { label: "Task Export Center", path: "/app/exports", icon: FileArchive, shortcut: "G X" },
  { label: "Benchmarking Workspace", path: "/app/benchmarks", icon: Trophy, shortcut: "G B" },
  { label: "Documentation", path: "/docs", icon: BookOpen, shortcut: "G D" },
];

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const navigate = useNavigate();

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

  const filtered = COMMAND_ITEMS.filter((item) =>
    item.label.toLowerCase().includes(query.trim().toLowerCase())
  );

  if (!open) {
    return (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="inline-flex items-center gap-2 rounded-md border border-slate-700 bg-canvas px-2.5 py-1 text-xs text-slate-400 hover:border-slate-600 hover:text-slate-200"
      >
        <Search className="h-3.5 w-3.5" />
        <span>Jump to page</span>
        <kbd className="rounded border border-slate-700 bg-surface px-1.5 py-0.5 font-mono text-[10px] text-slate-400">
          Ctrl+K
        </kbd>
      </button>
    );
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 px-4 pt-24"
      onClick={() => setOpen(false)}
    >
      <div
        className="w-full max-w-lg overflow-hidden rounded-lg border border-slate-700 bg-surface shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-2 border-b border-border px-3 py-2.5">
          <Search className="h-4 w-4 text-slate-400" />
          <input
            autoFocus
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Navigate to workspace screen..."
            className="w-full bg-transparent text-sm text-slate-100 placeholder-slate-500 focus:outline-none"
          />
        </div>
        <div className="max-h-72 overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <p className="p-3 text-xs text-slate-400">No matching destinations.</p>
          ) : (
            filtered.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.path}
                  type="button"
                  onClick={() => {
                    navigate(item.path);
                    setOpen(false);
                    setQuery("");
                  }}
                  className="flex w-full items-center justify-between rounded-md px-3 py-2 text-left text-xs text-slate-200 hover:bg-elevated"
                >
                  <span className="flex items-center gap-2.5">
                    <Icon className="h-4 w-4 text-accent" />
                    <span>{item.label}</span>
                  </span>
                  <span className="font-mono text-[10px] text-slate-500">{item.shortcut}</span>
                </button>
              );
            })
          )}
        </div>
      </div>
    </div>
  );
}
