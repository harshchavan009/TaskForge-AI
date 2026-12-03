import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from "react";
import { getStoredToken, notifyUnauthorized, refreshAccessToken } from "./api";
import { usePageVisible } from "./live";

export type StreamConnectionState = "idle" | "live" | "reconnecting" | "offline";

export interface StreamStatusValue {
  state: StreamConnectionState;
  lastEventAt: number | null;
  reconnectAttempt: number;
  activeWorkflowId: string | null;
  setStreamStatus: (
    patch: Partial<{
      state: StreamConnectionState;
      lastEventAt: number | null;
      reconnectAttempt: number;
      activeWorkflowId: string | null;
    }>,
  ) => void;
}

const StreamStatusContext = createContext<StreamStatusValue | null>(null);

export function StreamStatusProvider({ children }: { children: React.ReactNode }) {
  const [status, setStatus] = useState<{
    state: StreamConnectionState;
    lastEventAt: number | null;
    reconnectAttempt: number;
    activeWorkflowId: string | null;
  }>({
    state: "idle",
    lastEventAt: null,
    reconnectAttempt: 0,
    activeWorkflowId: null,
  });

  const setStreamStatus = useCallback(
    (
      patch: Partial<{
        state: StreamConnectionState;
        lastEventAt: number | null;
        reconnectAttempt: number;
        activeWorkflowId: string | null;
      }>,
    ) => {
      setStatus((prev) => ({ ...prev, ...patch }));
    },
    [],
  );

  return (
    <StreamStatusContext.Provider value={{ ...status, setStreamStatus }}>
      {children}
    </StreamStatusContext.Provider>
  );
}

export function useStreamStatus(): StreamStatusValue {
  const ctx = useContext(StreamStatusContext);
  if (!ctx) {
    throw new Error("useStreamStatus must be used inside StreamStatusProvider");
  }
  return ctx;
}

export interface WorkflowStreamOptions<TLog, TStatus> {
  workflowId: string | null;
  enabled: boolean;
  onLog: (entry: TLog) => void;
  onStatus: (payload: TStatus) => void;
  onDone: (payload: TStatus) => void;
}

/**
 * Reusable SSE subscription hook with exponential backoff (1s -> 2s -> 4s -> 8s -> max 15s),
 * 401 session-expiry detection, and live top-bar connection reporting.
 */
export function useWorkflowSseStream<TLog, TStatus>({
  workflowId,
  enabled,
  onLog,
  onStatus,
  onDone,
}: WorkflowStreamOptions<TLog, TStatus>) {
  const visible = usePageVisible();
  const { setStreamStatus, state, lastEventAt, reconnectAttempt } = useStreamStatus();
  const callbacksRef = useRef({ onLog, onStatus, onDone });
  callbacksRef.current = { onLog, onStatus, onDone };

  useEffect(() => {
    if (!workflowId || !enabled) {
      setStreamStatus({
        state: "idle",
        reconnectAttempt: 0,
        activeWorkflowId: null,
      });
      return;
    }

    if (!visible) {
      return;
    }

    let cancelled = false;
    let attempt = 0;
    let retryTimer: number | null = null;
    let activeController: AbortController | null = null;

    const connect = async () => {
      if (cancelled) return;
      activeController = new AbortController();
      const token = getStoredToken();

      setStreamStatus({
        activeWorkflowId: workflowId,
        state: attempt === 0 ? "live" : "reconnecting",
        reconnectAttempt: attempt,
      });

      try {
        let res = await fetch(`/api/v1/workflows/${workflowId}/events`, {
          headers: {
            Accept: "text/event-stream",
            ...(token ? { Authorization: `Bearer ${token}` } : {}),
          },
          credentials: "same-origin",
          signal: activeController.signal,
        });

        if (res.status === 401) {
          const refreshed = await refreshAccessToken();
          if (refreshed?.access_token) {
            res = await fetch(`/api/v1/workflows/${workflowId}/events`, {
              headers: {
                Accept: "text/event-stream",
                Authorization: `Bearer ${refreshed.access_token}`,
              },
              credentials: "same-origin",
              signal: activeController.signal,
            });
          }
        }

        if (res.status === 401) {
          notifyUnauthorized();
          setStreamStatus({ state: "offline", activeWorkflowId: null });
          return;
        }

        if (!res.ok || !res.body) {
          throw new Error(`Stream HTTP ${res.status}`);
        }

        attempt = 0;
        setStreamStatus({
          state: "live",
          reconnectAttempt: 0,
          lastEventAt: Date.now(),
        });

        const reader = res.body.getReader();
        const decoder = new TextDecoder();
        let buffer = "";
        let finished = false;

        while (!cancelled) {
          const { value, done } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });
          const frames = buffer.split("\n\n");
          buffer = frames.pop() || "";

          for (const frame of frames) {
            if (!frame.trim()) continue;
            if (frame.startsWith(":")) {
              setStreamStatus({ state: "live", lastEventAt: Date.now() });
              continue;
            }
            const lines = frame.split("\n");
            let eventType = "message";
            let dataStr = "";
            for (const line of lines) {
              if (line.startsWith("event:")) eventType = line.slice(6).trim();
              if (line.startsWith("data:")) dataStr += line.slice(5).trim();
            }
            if (!dataStr) continue;
            try {
              const parsed = JSON.parse(dataStr);
              setStreamStatus({ state: "live", lastEventAt: Date.now() });
              if (eventType === "log") {
                callbacksRef.current.onLog(parsed as TLog);
              } else if (eventType === "status") {
                callbacksRef.current.onStatus(parsed as TStatus);
              } else if (eventType === "done") {
                finished = true;
                callbacksRef.current.onDone(parsed as TStatus);
              }
            } catch {
              // Ignore malformed SSE payload
            }
          }
          if (finished) break;
        }

        if (!cancelled && !finished) {
          throw new Error("Stream ended before workflow completion");
        }
      } catch {
        if (cancelled) return;
        attempt += 1;
        const delayMs = Math.min(15000, 1000 * Math.pow(2, Math.min(attempt - 1, 4)));
        setStreamStatus({
          state: attempt >= 5 ? "offline" : "reconnecting",
          reconnectAttempt: attempt,
        });
        retryTimer = window.setTimeout(connect, delayMs);
      }
    };

    connect();

    return () => {
      cancelled = true;
      activeController?.abort();
      if (retryTimer !== null) {
        window.clearTimeout(retryTimer);
      }
      setStreamStatus({
        state: "idle",
        reconnectAttempt: 0,
        activeWorkflowId: null,
      });
    };
  }, [workflowId, enabled, visible, setStreamStatus]);

  return { state, lastEventAt, reconnectAttempt };
}
