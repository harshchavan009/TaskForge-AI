import React from "react";
import {
  AlertTriangle,
  Ban,
  CheckCircle2,
  Clock,
  Loader2,
  XCircle,
} from "lucide-react";

export type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info" | "ember" | "brass";

const TONE_MAP: Record<BadgeTone, string> = {
  neutral: "bg-surface-2 text-ink-secondary border-border-strong",
  success: "bg-verified-soft text-verified border-verified/35",
  warning: "bg-warning-soft text-warning border-warning/35",
  danger: "bg-danger-soft text-danger border-danger/35",
  info: "bg-tungsten-soft text-tungsten border-tungsten/35",
  ember: "bg-ember-soft text-ember-text border-ember/35",
  brass: "bg-brass-soft text-brass border-brass/35",
};

export function statusTone(status: string): BadgeTone {
  const normalized = status.toLowerCase();
  if (["ready", "passed", "validated", "completed", "exported", "ok"].includes(normalized)) {
    return "success";
  }
  if (["running", "cloning", "queued", "implementing", "validating"].includes(normalized)) {
    return "ember";
  }
  if (["pending", "incomplete", "draft"].includes(normalized)) {
    return "warning";
  }
  if (["failed", "blocked", "rejected", "degraded"].includes(normalized)) {
    return "danger";
  }
  return "neutral";
}

export function Badge({
  tone = "neutral",
  className = "",
  children,
}: {
  tone?: BadgeTone;
  className?: string;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-[6px] border px-2 py-0.5 font-mono text-[11.5px] font-medium uppercase tracking-wide tabular-nums ${TONE_MAP[tone]} ${className}`}
    >
      {children}
    </span>
  );
}

export type CanonicalStatus =
  | "PENDING"
  | "RUNNING"
  | "PASSED"
  | "FAILED"
  | "BLOCKED"
  | "INCOMPLETE";

export function StatusChip({ status }: { status: string }) {
  const upper = status.toUpperCase();
  const tone = statusTone(upper);

  let Icon = Clock;
  let iconClass = "h-3.5 w-3.5 shrink-0";

  if (["PASSED", "READY", "VALIDATED", "COMPLETED", "EXPORTED"].includes(upper)) {
    Icon = CheckCircle2;
  } else if (["RUNNING", "CLONING", "QUEUED", "IMPLEMENTING", "VALIDATING"].includes(upper)) {
    Icon = Loader2;
    iconClass = "h-3.5 w-3.5 shrink-0 animate-spin";
  } else if (["FAILED", "REJECTED"].includes(upper)) {
    Icon = XCircle;
  } else if (upper === "BLOCKED") {
    Icon = Ban;
  } else if (upper === "INCOMPLETE") {
    Icon = AlertTriangle;
  }

  return (
    <Badge tone={tone}>
      <Icon className={iconClass} strokeWidth={1.75} aria-hidden="true" />
      <span>{upper}</span>
    </Badge>
  );
}
