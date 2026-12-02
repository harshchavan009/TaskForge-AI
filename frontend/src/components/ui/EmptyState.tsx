import React from "react";

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-[8px] border border-dashed border-border-strong bg-canvas/50 px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ink-secondary">
        {icon}
      </div>
      <p className="text-[15px] font-medium text-ink-primary">{title}</p>
      <p className="mt-1 max-w-md text-[14px] leading-6 text-ink-secondary">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-[8px] bg-surface-2 ${className}`} />;
}
