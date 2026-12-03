import { useEffect } from "react";
import { Keyboard, X } from "lucide-react";

const SHORTCUT_ITEMS = [
  { keys: ["Cmd / Ctrl", "K"], description: "Open global command palette" },
  { keys: ["?"], description: "Toggle this keyboard shortcuts reference" },
  { keys: ["Esc"], description: "Close open dialogs, menus, or command palette" },
  { keys: ["↑", "↓", "Enter"], description: "Navigate and execute items in the command palette" },
  { keys: ["Tab"], description: "Move keyboard focus across workspace controls" },
];

export function KeyboardShortcutsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="keyboard-shortcuts-title"
    >
      <div
        className="fixed inset-0 backdrop-blur-sm"
        style={{ backgroundColor: "var(--scrim-backdrop)" }}
        onClick={onClose}
      />
      <div className="relative z-10 w-full max-w-md rounded-[12px] border border-border-strong bg-surface-1 p-5 shadow-card-active">
        <div className="flex items-center justify-between border-b border-border pb-3">
          <div className="flex items-center gap-2">
            <Keyboard className="h-4 w-4 text-ember-text" strokeWidth={1.6} />
            <h2
              id="keyboard-shortcuts-title"
              className="text-[15.5px] font-semibold text-ink-primary"
            >
              Keyboard Shortcuts
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close keyboard shortcuts"
            className="flex h-7 w-7 items-center justify-center rounded-[6px] text-ink-secondary hover:bg-surface-2 hover:text-ink-primary"
          >
            <X className="h-4 w-4" strokeWidth={1.5} />
          </button>
        </div>

        <ul className="mt-4 divide-y divide-border">
          {SHORTCUT_ITEMS.map((item) => (
            <li
              key={item.description}
              className="flex items-center justify-between gap-4 py-2.5 text-[13.5px]"
            >
              <span className="text-ink-secondary">{item.description}</span>
              <div className="flex shrink-0 items-center gap-1">
                {item.keys.map((k) => (
                  <kbd
                    key={k}
                    className="rounded-[5px] border border-border-strong bg-surface-2 px-1.5 py-0.5 font-mono text-[11px] font-medium text-ink-primary"
                  >
                    {k}
                  </kbd>
                ))}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
