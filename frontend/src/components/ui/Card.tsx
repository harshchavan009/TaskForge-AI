import React from "react";

export function Card({
  children,
  className = "",
  radius = "panel",
  active = false,
}: {
  children: React.ReactNode;
  className?: string;
  radius?: "card" | "panel";
  active?: boolean;
}) {
  const rClass = radius === "card" ? "rounded-[8px]" : "rounded-[12px]";
  const stateClasses = active
    ? "border-ember/50 shadow-card-active"
    : "border-border shadow-card focus-within:border-ember/45 focus-within:shadow-card-active";
  return (
    <div
      className={`forge-glass-panel ${rClass} border transition-[border-color,box-shadow] duration-150 ${stateClasses} ${className}`}
    >
      {children}
    </div>
  );
}

export function CardHeader({
  title,
  description,
  action,
}: {
  title: string;
  description?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border px-5 py-4">
      <div>
        <h2 className="text-[18px] font-semibold leading-[26px] tracking-[-0.015em] text-ink-primary">
          {title}
        </h2>
        {description ? (
          <p className="mt-0.5 text-[13px] leading-5 text-ink-secondary">{description}</p>
        ) : null}
      </div>
      {action ? <div className="shrink-0">{action}</div> : null}
    </div>
  );
}
