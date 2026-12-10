import { useCallback, useEffect, useState } from "react";
import type { HealthResponse } from "../types/api";
import { usePageVisible } from "./live";

export type LiveHealthState = "checking" | "online" | "slow" | "degraded" | "unreachable";
export const SLOW_HEALTH_THRESHOLD_MS = 2000;

export interface LiveHealthResult {
  state: LiveHealthState;
  health: (HealthResponse & { version?: string }) | null;
  latencyMs: number | null;
  checkedAt: number | null;
  refresh: (force?: boolean) => void;
}

/**
 * Calls public GET /api/v1/health on an interval (paused when hidden) and computes
 * actual browser round-trip latency in milliseconds.
 */
export function useLiveHealth(intervalMs = 8000): LiveHealthResult {
  const visible = usePageVisible();
  const [state, setState] = useState<LiveHealthState>("checking");
  const [health, setHealth] = useState<(HealthResponse & { version?: string }) | null>(null);
  const [latencyMs, setLatencyMs] = useState<number | null>(null);
  const [checkedAt, setCheckedAt] = useState<number | null>(null);

  const probe = useCallback(async (forceRefresh = false) => {
    const t0 = typeof performance !== "undefined" ? performance.now() : Date.now();
    try {
      const url = forceRefresh ? "/api/v1/health?refresh=true" : "/api/v1/health";
      const res = await fetch(url, {
        cache: "no-store",
        credentials: "same-origin",
      });
      const elapsed = Math.max(
        1,
        Math.round((typeof performance !== "undefined" ? performance.now() : Date.now()) - t0),
      );
      if (!res.ok) {
        setState("unreachable");
        setLatencyMs(elapsed);
        setCheckedAt(Date.now());
        return;
      }
      const data = (await res.json()) as HealthResponse & { version?: string };
      setHealth(data);
      setLatencyMs(elapsed);
      setCheckedAt(Date.now());
      if (data.status === "ok" && data.database_ok) {
        setState(elapsed > SLOW_HEALTH_THRESHOLD_MS ? "slow" : "online");
      } else {
        setState("degraded");
      }
    } catch {
      setHealth(null);
      setLatencyMs(null);
      setCheckedAt(Date.now());
      setState("unreachable");
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    probe();
    const timer = window.setInterval(probe, intervalMs);
    return () => window.clearInterval(timer);
  }, [probe, intervalMs, visible]);

  return { state, health, latencyMs, checkedAt, refresh: probe };
}
