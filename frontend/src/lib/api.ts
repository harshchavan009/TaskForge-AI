// Access token kept strictly in memory (never written to localStorage/sessionStorage or logged)
import type { AuthTokenResponse } from "../types/api";

let inMemoryAccessToken: string | null = null;
let inflightRefresh: Promise<AuthTokenResponse | null> | null = null;
const SESSION_HINT_KEY = "taskforge_session_hint";

// Clean up any legacy token persisted by earlier builds
if (typeof window !== "undefined") {
  try {
    window.localStorage.removeItem("taskforge_access_token");
  } catch {
    // Ignore storage access errors in restricted frames
  }
}

export function setSessionHint(active: boolean): void {
  if (typeof window === "undefined") return;
  try {
    if (active) {
      window.localStorage.setItem(SESSION_HINT_KEY, "1");
    } else {
      window.localStorage.removeItem(SESSION_HINT_KEY);
    }
  } catch {
    // Ignore storage access errors
  }
}

export function hasSessionHint(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return window.localStorage.getItem(SESSION_HINT_KEY) === "1";
  } catch {
    return false;
  }
}

type UnauthorizedHandler = () => void;
const unauthorizedListeners = new Set<UnauthorizedHandler>();

export function subscribeUnauthorized(handler: UnauthorizedHandler): () => void {
  unauthorizedListeners.add(handler);
  return () => {
    unauthorizedListeners.delete(handler);
  };
}

export function notifyUnauthorized(): void {
  inMemoryAccessToken = null;
  setSessionHint(false);
  for (const listener of unauthorizedListeners) {
    listener();
  }
}

export class ApiError extends Error {
  status: number;
  code?: string;

  constructor(message: string, status: number, code?: string) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.code = code;
  }
}

export function getStoredToken(): string | null {
  return inMemoryAccessToken;
}

export function setStoredToken(token: string | null): void {
  inMemoryAccessToken = token;
}

/**
 * Single-flight session refresh backed by httpOnly tf_refresh cookie.
 */
export async function refreshAccessToken(): Promise<AuthTokenResponse | null> {
  if (inflightRefresh) {
    return inflightRefresh;
  }
  inflightRefresh = (async () => {
    try {
      const response = await fetch("/api/v1/auth/refresh", {
        method: "POST",
        credentials: "same-origin",
      });
      if (!response.ok) {
        return null;
      }
      const data = (await response.json()) as AuthTokenResponse;
      if (data?.access_token) {
        setStoredToken(data.access_token);
        return data;
      }
      return null;
    } catch {
      return null;
    } finally {
      inflightRefresh = null;
    }
  })();
  return inflightRefresh;
}

export function humanizeApiError(err: unknown, fallback = "Unable to complete request"): string {
  if (err instanceof ApiError) {
    if (err.status === 401) {
      return "Your session expired. Sign in again.";
    }
    if (err.status === 403) {
      return "You do not have permission for this action.";
    }
    if (err.status === 429) {
      return "Too many requests right now. Please wait a moment and retry.";
    }
    if (err.status >= 500) {
      return "The backend service encountered an internal error. Try again shortly.";
    }
    return err.message || fallback;
  }
  if (err instanceof Error && err.message) {
    if (/failed to fetch|networkerror|load failed/i.test(err.message)) {
      return "Cannot reach the backend server. Check that the API is running and retry.";
    }
    return err.message;
  }
  return fallback;
}

async function rawApiFetch(path: string, init: RequestInit, token: string | null): Promise<Response> {
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  } else {
    headers.delete("Authorization");
  }

  return fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    headers,
  });
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const isAuthBypass =
    path === "/auth/login" ||
    path === "/auth/register" ||
    path === "/auth/refresh" ||
    path === "/auth/logout";

  let response = await rawApiFetch(path, init, getStoredToken());

  if (response.status === 401 && !isAuthBypass) {
    const refreshed = await refreshAccessToken();
    if (refreshed?.access_token) {
      response = await rawApiFetch(path, init, refreshed.access_token);
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    if (response.status === 401 && !isAuthBypass) {
      notifyUnauthorized();
    }

    let message =
      response.status === 502 || response.status === 503 || response.status === 504
        ? "Backend service is starting up or temporarily unavailable. Retry in a few seconds."
        : `Request failed (${response.status})`;
    let code: string | undefined;
    if (typeof payload === "object" && payload !== null) {
      if (typeof payload.detail === "string") {
        message = payload.detail;
      } else if (Array.isArray(payload.detail) && payload.detail.length > 0) {
        message = payload.detail
          .map((item: { msg?: string }) => item.msg || "Invalid input")
          .join("; ");
      }
      code = typeof payload.code === "string" ? payload.code : undefined;
    }

    throw new ApiError(
      response.status === 401 && !isAuthBypass ? "Your session expired. Sign in again." : message,
      response.status,
      code,
    );
  }

  return payload as T;
}
