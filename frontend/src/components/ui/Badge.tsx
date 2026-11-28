import React from "react";

type BadgeTone = "neutral" | "success" | "warning" | "danger" | "info";

const TONE_MAP: Record<BadgeTone, string> = {
  neutral: "bg-slate-800 text-slate-300 border-slate-700",
  success: "bg-emerald-950/70 text-emerald-300 border-emerald-800/70",
  warning: "bg-amber-950/70 text-amber-300 border-amber-800/70",
  danger: "bg-red-950/70 text-red-300 border-red-800/70",
  info: "bg-sky-950/70 text-sky-300 border-sky-800/70",
};

export function statusTone(status: string): BadgeTone {
  const normalized = status.toLowerCase();
  if (["ready", "passed", "validated", "completed", "exported"].includes(normalized)) {
    return "success";
  }
  if (["cloning", "pending", "running", "queued", "incomplete"].includes(normalized)) {
    return "warning";
  }
  if (["failed", "blocked", "rejected"].includes(normalized)) {
    return "danger";
  }
  return "neutral";
}

export function Badge({
  tone = "neutral",
  children,
}: {
  tone?: BadgeTone;
  children: React.ReactNode;
}) {
  return (
    <span
      className={`inline-flex items-center rounded border px-2 py-0.5 font-mono text-[11px] font-medium uppercase tracking-wide ${TONE_MAP[tone]}`}
    >
      {children}
    </span>
  );
}
