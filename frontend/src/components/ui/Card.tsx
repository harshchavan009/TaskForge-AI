import React from "react";

export function Card({
  children,
  className = "",
  radius = "panel",
}: {
  children: React.ReactNode;
  className?: string;
  radius?: "card" | "panel";
}) {
  const rClass = radius === "card" ? "rounded-[8px]" : "rounded-[12px]";
  return (
    <div
      className={`${rClass} border border-border bg-surface-1 shadow-card ${className}`}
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
  description?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-4 border-b border-border px-5 py-3.5">
      <div>
        <h2 className="text-[15px] font-semibold leading-6 tracking-[-0.01em] text-ink-primary">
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
