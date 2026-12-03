import { useEffect, useState } from "react";

/**
 * Tracks whether the browser document is currently visible.
 */
export function usePageVisible(): boolean {
  const [visible, setVisible] = useState(() =>
    typeof document !== "undefined" ? document.visibilityState !== "hidden" : true,
  );

  useEffect(() => {
    const onVisibility = () => {
      setVisible(document.visibilityState !== "hidden");
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => document.removeEventListener("visibilitychange", onVisibility);
  }, []);

  return visible;
}

/**
 * Returns a polling interval (in ms) only while the tab is visible; returns false when hidden
 * so TanStack Query pauses background polling cleanly.
 */
export function useVisibleRefetchInterval(intervalMs = 6000, enabled = true): number | false {
  const visible = usePageVisible();
  if (!enabled || !visible) return false;
  return intervalMs;
}

const clockListeners = new Set<(nowMs: number) => void>();
let sharedClockTimer: number | null = null;
let sharedClockPeriodMs = 5000;

function ensureClockRunning(requestedMs: number) {
  const nextPeriod = Math.min(sharedClockPeriodMs, requestedMs);
  if (sharedClockTimer !== null && nextPeriod === sharedClockPeriodMs) return;
  if (sharedClockTimer !== null) {
    window.clearInterval(sharedClockTimer);
  }
  sharedClockPeriodMs = nextPeriod;
  sharedClockTimer = window.setInterval(() => {
    if (typeof document !== "undefined" && document.visibilityState === "hidden") return;
    const now = Date.now();
    for (const listener of clockListeners) {
      listener(now);
    }
  }, sharedClockPeriodMs);
}

/**
 * Shared ticking epoch-millisecond clock paused automatically while the tab is hidden.
 */
export function useTickingClock(intervalMs = 5000): number {
  const visible = usePageVisible();
  const [nowMs, setNowMs] = useState(() => Date.now());

  useEffect(() => {
    if (!visible) return;
    setNowMs(Date.now());
    const listener = (tickNow: number) => setNowMs(tickNow);
    clockListeners.add(listener);
    ensureClockRunning(intervalMs);
    return () => {
      clockListeners.delete(listener);
      if (clockListeners.size === 0 && sharedClockTimer !== null) {
        window.clearInterval(sharedClockTimer);
        sharedClockTimer = null;
        sharedClockPeriodMs = 5000;
      }
    };
  }, [intervalMs, visible]);

  return nowMs;
}
