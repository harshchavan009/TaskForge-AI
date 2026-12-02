import { Monitor, Moon, Sun } from "lucide-react";
import { useTheme, type ThemePreference } from "../../lib/theme";

const MODES: Array<{ value: ThemePreference; label: string; icon: typeof Moon }> = [
  { value: "dark", label: "Dark", icon: Moon },
  { value: "light", label: "Light", icon: Sun },
  { value: "system", label: "System", icon: Monitor },
];

export function ThemeToggle({ compact = false }: { compact?: boolean }) {
  const { theme, setTheme, cycleTheme } = useTheme();

  if (compact) {
    const active = MODES.find((m) => m.value === theme) || MODES[0];
    const Icon = active.icon;
    return (
      <button
        type="button"
        onClick={cycleTheme}
        aria-label={`Theme: ${active.label}. Click to switch theme`}
        title={`Theme: ${active.label}`}
        className="inline-flex h-8 items-center gap-1.5 rounded-[8px] border border-border-strong bg-surface-2 px-2.5 font-mono text-[12px] text-ink-secondary transition-colors duration-150 ease-forge hover:bg-surface-3 hover:text-ink-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60"
      >
        <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
        <span className="hidden sm:inline">{active.label}</span>
      </button>
    );
  }

  return (
    <div
      role="group"
      aria-label="Theme selection"
      className="inline-flex items-center rounded-[8px] border border-border-strong bg-surface-2 p-0.5"
    >
      {MODES.map((m) => {
        const Icon = m.icon;
        const selected = theme === m.value;
        return (
          <button
            key={m.value}
            type="button"
            onClick={() => setTheme(m.value)}
            aria-pressed={selected}
            aria-label={`${m.label} theme`}
            title={`${m.label} theme`}
            className={`inline-flex h-7 items-center gap-1 rounded-[6px] px-2 font-mono text-[11.5px] transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ember/60 ${
              selected
                ? "bg-surface-3 text-ink-primary shadow-card"
                : "text-ink-secondary hover:text-ink-primary"
            }`}
          >
            <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span className="hidden md:inline">{m.label}</span>
          </button>
        );
      })}
    </div>
  );
}
