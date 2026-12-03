export function formatBytes(bytes: number): string {
  if (bytes === 0) return "0 B";
  const units = ["B", "KB", "MB", "GB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const value = bytes / Math.pow(1024, idx);
  return `${value.toFixed(idx === 0 ? 0 : 1)} ${units[idx]}`;
}

export function shortSha(sha: string | null | undefined): string {
  if (!sha) return "unknown";
  return sha.slice(0, 8);
}

/**
 * Deduplicates string tags case-insensitively while preserving order.
 */
export function dedupeStringsCaseInsensitive(items: Array<string | null | undefined>): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const item of items) {
    const trimmed = (item || "").trim();
    if (!trimmed) continue;
    const key = trimmed.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

/**
 * Normalizes ISO timestamps returned by FastAPI/SQLite: if timezone designator
 * is missing, assumes UTC by appending "Z" before converting to local Date.
 */
export function parseApiTimestamp(iso: string | number | Date | null | undefined): Date | null {
  if (iso === null || iso === undefined || iso === "") return null;
  if (iso instanceof Date) {
    return Number.isNaN(iso.getTime()) ? null : iso;
  }
  if (typeof iso === "number") {
    const d = new Date(iso);
    return Number.isNaN(d.getTime()) ? null : d;
  }
  const trimmed = String(iso).trim();
  if (!trimmed) return null;
  const hasTz = /(Z|[+-]\d{2}:?\d{2})$/i.test(trimmed);
  const normalized = hasTz ? trimmed : `${trimmed}Z`;
  const parsed = new Date(normalized);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

/**
 * Returns normalized epoch milliseconds for sorting/comparing timestamps safely.
 */
export function toEpochMs(iso: string | number | Date | null | undefined): number {
  const date = parseApiTimestamp(iso);
  return date ? date.getTime() : 0;
}

const LOCAL_SHORT_FORMATTER = new Intl.DateTimeFormat(undefined, {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hour12: false,
  timeZoneName: "short",
});

const LOCAL_TIME_FORMATTER = new Intl.DateTimeFormat(undefined, {
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hour12: false,
  timeZoneName: "short",
});

/**
 * Formats an API timestamp into browser local timezone, short form: e.g. "3 Dec, 10:33 IST".
 */
export function formatLocalShort(iso: string | number | Date | null | undefined): string {
  const date = parseApiTimestamp(iso);
  if (!date) return "unknown";
  return LOCAL_SHORT_FORMATTER.format(date);
}

/**
 * Formats an API timestamp into concise local clock time with short TZ: e.g. "10:33:12 IST".
 */
export function formatLocalTime(iso: string | number | Date | null | undefined): string {
  const date = parseApiTimestamp(iso);
  if (!date) return "unknown";
  return LOCAL_TIME_FORMATTER.format(date);
}

/**
 * Formats an API timestamp into canonical UTC ISO string for native tooltips.
 */
export function formatUtcIso(iso: string | number | Date | null | undefined): string {
  const date = parseApiTimestamp(iso);
  if (!date) return "";
  return date.toISOString();
}

/**
 * Formats relative age ("just now", "42s ago", "5m ago") against live clock nowMs.
 */
export function formatRelativeAge(
  iso: string | number | Date | null | undefined,
  nowMs: number,
): string {
  const date = parseApiTimestamp(iso);
  if (!date) return "unknown";
  const diffSec = Math.max(0, Math.floor((nowMs - date.getTime()) / 1000));
  if (diffSec < 10) return "just now";
  if (diffSec < 60) return `${diffSec}s ago`;
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDay = Math.floor(diffHr / 24);
  if (diffDay < 7) return `${diffDay}d ago`;
  return formatLocalShort(date);
}

/**
 * Validates outbound repository links returned from API responses, blocking
 * non-HTTPS protocols (e.g. javascript:, data:) and embedded credentials.
 */
export function safeExternalHttpsUrl(raw: string | null | undefined): string | null {
  if (!raw) return null;
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:") return null;
    if (parsed.username || parsed.password) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
