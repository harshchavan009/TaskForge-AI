import { Link, NavLink, Outlet, useNavigate } from "react-router-dom";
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
  ShieldCheck,
  TerminalSquare,
  Trophy,
} from "lucide-react";
import { useAuth } from "../../lib/auth";
import { Badge } from "../ui/Badge";
import { Button } from "../ui/Button";
import { CommandPalette } from "./CommandPalette";

const NAV_ITEMS = [
  { to: "/app", label: "Overview", icon: LayoutDashboard, end: true },
  { to: "/app/repositories", label: "Repositories", icon: FolderGit2, end: false },
  { to: "/app/explorer", label: "Code Explorer", icon: FileCode2, end: false },
  { to: "/app/tasks", label: "Task Studio", icon: ListChecks, end: false },
  { to: "/app/workflows", label: "Workflow Studio", icon: Activity, end: false },
  { to: "/app/implementations", label: "Implementation", icon: FileDiff, end: false },
  { to: "/app/validations", label: "Validation", icon: FlaskConical, end: false },
  { to: "/app/exports", label: "Export Center", icon: FileArchive, end: false },
  { to: "/app/benchmarks", label: "Benchmarks", icon: Trophy, end: false },
];

export function AppShell() {
  const { user, logout } = useAuth();
  const navigate = useNavigate();

  const handleLogout = () => {
    logout();
    navigate("/login");
  };

  return (
    <div className="flex min-h-screen bg-canvas text-slate-100">
      <aside className="flex w-60 shrink-0 flex-col border-r border-border bg-surface">
        <Link to="/" className="flex h-14 items-center gap-2.5 border-b border-border px-4 hover:bg-elevated/40">
          <div className="flex h-7 w-7 items-center justify-center rounded-md border border-slate-700 bg-canvas text-accent">
            <TerminalSquare className="h-4 w-4" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-slate-100">
              TaskForge AI
            </div>
            <div className="font-mono text-[10px] uppercase tracking-wider text-slate-400">
              Coding Task Factory
            </div>
          </div>
        </Link>

        <nav className="flex-1 space-y-1 p-3" aria-label="Primary Navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            return (
              <NavLink
                key={item.to}
                to={item.to}
                end={item.end}
                className={({ isActive }) =>
                  `flex items-center gap-2.5 rounded-md px-3 py-2 text-sm font-medium transition-colors duration-150 ${
                    isActive
                      ? "bg-elevated text-accent border border-slate-700"
                      : "text-slate-400 hover:bg-slate-800/60 hover:text-slate-200 border border-transparent"
                  }`
                }
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </NavLink>
            );
          })}
        </nav>

        <div className="border-t border-border p-3">
          {user ? (
            <div className="space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div className="min-w-0">
                  <p className="truncate text-xs font-medium text-slate-200">{user.full_name}</p>
                  <p className="truncate font-mono text-[11px] text-slate-400">{user.email}</p>
                </div>
                <Badge tone="info">{user.role}</Badge>
              </div>
              <Button
                variant="secondary"
                size="sm"
                className="w-full justify-start"
                onClick={handleLogout}
              >
                <LogOut className="h-3.5 w-3.5" />
                <span>Sign out</span>
              </Button>
            </div>
          ) : null}
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="flex h-14 items-center justify-between border-b border-border bg-surface/60 px-6">
          <div className="flex items-center gap-4">
            <div className="flex items-center gap-2 text-xs text-slate-400">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span className="hidden sm:inline">Isolated Snapshot Mode Active</span>
            </div>
            <CommandPalette />
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-400">
            <Link to="/docs" className="inline-flex items-center gap-1 hover:text-accent">
              <BookOpen className="h-3.5 w-3.5" />
              <span>Docs</span>
            </Link>
            <Link to="/privacy" className="hidden hover:text-slate-200 md:inline">
              Privacy
            </Link>
            <Link to="/terms" className="hidden hover:text-slate-200 md:inline">
              Terms
            </Link>
          </div>
        </header>

        <main className="flex-1 p-6">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
