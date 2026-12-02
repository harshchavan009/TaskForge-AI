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
    ? "border-ember/45 shadow-card-active"
    : "border-border shadow-card focus-within:border-ember/40 focus-within:shadow-card-active";
  return (
    <div
      className={`${rClass} border bg-surface-1/78 backdrop-blur-[20px] transition-[border-color,box-shadow] duration-150 ${stateClasses} ${className}`}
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
