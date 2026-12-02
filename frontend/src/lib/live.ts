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
