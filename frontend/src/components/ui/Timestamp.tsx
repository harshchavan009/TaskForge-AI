import {
  formatLocalShort,
  formatLocalTime,
  formatRelativeAge,
  formatUtcIso,
} from "../../lib/utils";
import { useTickingClock } from "../../lib/live";

export type TimestampMode = "short" | "time" | "relative" | "both";

function StaticTimestamp({
  value,
  mode,
  prefix = "",
  className = "",
}: {
  value: string | number | Date | null | undefined;
  mode: "short" | "time";
  prefix?: string;
  className?: string;
}) {
  const utc = formatUtcIso(value);
  const formatted = mode === "time" ? formatLocalTime(value) : formatLocalShort(value);
  return (
    <time
      dateTime={utc || undefined}
      title={utc ? `UTC: ${utc}` : undefined}
      className={`tabular-nums ${className}`}
    >
      {prefix}
      {formatted}
    </time>
  );
}

function TickingTimestamp({
  value,
  mode,
  prefix = "",
  nowMs,
  className = "",
}: {
  value: string | number | Date | null | undefined;
  mode: "relative" | "both";
  prefix?: string;
  nowMs?: number;
  className?: string;
}) {
  const clockMs = useTickingClock(5000);
  const activeNow = nowMs ?? clockMs;
  const utc = formatUtcIso(value);
  const rel = formatRelativeAge(value, activeNow);
  const short = formatLocalShort(value);
  const display = mode === "both" ? `${short} (${rel})` : rel;

  return (
    <time
      dateTime={utc || undefined}
      title={utc ? `${short} | UTC: ${utc}` : undefined}
      className={`tabular-nums ${className}`}
    >
      {prefix}
      {display}
    </time>
  );
}

/**
 * Single timezone-aware timestamp component rendering browser local time
 * with a canonical UTC ISO tooltip and optional ticking relative age.
 */
export function Timestamp({
  value,
  mode = "short",
  prefix = "",
  nowMs,
  className = "",
}: {
  value: string | number | Date | null | undefined;
  mode?: TimestampMode;
  prefix?: string;
  nowMs?: number;
  className?: string;
}) {
  if (mode === "relative" || mode === "both") {
    return (
      <TickingTimestamp
        value={value}
        mode={mode}
        prefix={prefix}
        nowMs={nowMs}
        className={className}
      />
    );
  }
  return <StaticTimestamp value={value} mode={mode} prefix={prefix} className={className} />;
}
