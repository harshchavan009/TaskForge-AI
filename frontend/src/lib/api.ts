// Access token kept strictly in memory (never written to localStorage/sessionStorage or logged)
let inMemoryAccessToken: string | null = null;

// Clean up any legacy token persisted by earlier builds
if (typeof window !== "undefined") {
  try {
    window.localStorage.removeItem("taskforge_access_token");
  } catch {
    // Ignore storage access errors in restricted frames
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

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const token = getStoredToken();
  const headers = new Headers(init.headers);
  if (!headers.has("Content-Type") && init.body) {
    headers.set("Content-Type", "application/json");
  }
  if (token) {
    headers.set("Authorization", `Bearer ${token}`);
  }

  const response = await fetch(`/api/v1${path}`, {
    ...init,
    credentials: "same-origin",
    headers,
  });

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get("content-type") || "";
  const isJson = contentType.includes("application/json");
  const payload = isJson ? await response.json() : await response.text();

  if (!response.ok) {
    const isAuthAttempt = path === "/auth/login" || path === "/auth/register";
    if (response.status === 401 && !isAuthAttempt) {
      notifyUnauthorized();
    }

    let message = "Request failed";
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
      response.status === 401 && !isAuthAttempt ? "Your session expired. Sign in again." : message,
      response.status,
      code,
    );
  }

  return payload as T;
}
