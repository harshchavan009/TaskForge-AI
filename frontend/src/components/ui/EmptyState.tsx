import React from "react";
import { AlertTriangle, RotateCcw } from "lucide-react";
import { Button } from "./Button";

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
    <div className="flex flex-col items-center justify-center rounded-[8px] border border-dashed border-border-strong bg-canvas/45 px-6 py-10 text-center">
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[8px] border border-border-strong bg-surface-2 text-ink-secondary">
        {icon}
      </div>
      <p className="text-[15px] font-medium text-ink-primary">{title}</p>
      <p className="mt-1 max-w-md text-[14px] leading-[22px] text-ink-secondary">{description}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
  retrying = false,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
  retrying?: boolean;
}) {
  return (
    <div
      role="alert"
      className="flex flex-col items-center justify-center rounded-[8px] border border-danger/35 bg-danger-soft/35 px-6 py-8 text-center"
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[8px] border border-danger/40 bg-danger-soft text-danger">
        <AlertTriangle className="h-5 w-5" strokeWidth={1.5} />
      </div>
      <p className="text-[15px] font-medium text-ink-primary">{title}</p>
      <p className="mt-1 max-w-md text-[14px] leading-[22px] text-ink-secondary">{message}</p>
      {onRetry ? (
        <div className="mt-4">
          <Button variant="secondary" size="sm" onClick={onRetry} disabled={retrying}>
            <RotateCcw className="h-3.5 w-3.5" strokeWidth={1.5} />
            <span>{retrying ? "Retrying..." : "Retry"}</span>
          </Button>
        </div>
      ) : null}
    </div>
  );
}

export function Skeleton({ className = "" }: { className?: string }) {
  return <div className={`animate-pulse rounded-[8px] bg-surface-2/80 ${className}`} />;
}
