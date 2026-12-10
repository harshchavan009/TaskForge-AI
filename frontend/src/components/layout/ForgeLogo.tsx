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
