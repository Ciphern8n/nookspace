import axios from "axios";

import type { ApiErrorBody, ApiErrorField, User } from "@/types/api";

export const AUTH_STORAGE_KEY = "nookspace.auth.v1";

interface StoredSession {
  token: string;
  user: User;
}

export function readStoredSession(): StoredSession | null {
  try {
    const raw = window.localStorage.getItem(AUTH_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed.token !== "string" || !parsed.user) return null;
    if (typeof parsed.user.id !== "number") return null;
    return { token: parsed.token, user: parsed.user as User };
  } catch {
    return null;
  }
}

export function writeStoredSession(session: StoredSession): void {
  try {
    window.localStorage.setItem(AUTH_STORAGE_KEY, JSON.stringify(session));
  } catch {
    // Storage can be unavailable in private browsing; the in-memory session still works.
  }
}

export function clearStoredSession(): void {
  try {
    window.localStorage.removeItem(AUTH_STORAGE_KEY);
  } catch {
    // Ignore storage access errors.
  }
}

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_URL || "",
  timeout: 60000,
  // Lets the browser send the optional HttpOnly session cookie when the API
  // enables AUTH_COOKIE_ENABLED; bearer tokens continue to work as before.
  withCredentials: true,
  headers: { Accept: "application/json", "Content-Type": "application/json" },
});

api.interceptors.request.use((config) => {
  const session = readStoredSession();
  if (session?.token) {
    config.headers.set("Authorization", `Bearer ${session.token}`);
  }
  return config;
});

api.interceptors.response.use(
  (response) => response,
  (error: unknown) => {
    if (axios.isAxiosError(error) && error.response?.status === 401) {
      const url = error.config?.url ?? "";
      const isCredentialAttempt =
        url.includes("/api/auth/login") || url.includes("/api/auth/register");
      if (!isCredentialAttempt) {
        clearStoredSession();
        window.dispatchEvent(new Event("nookspace:unauthorized"));
      }
    }
    return Promise.reject(error);
  },
);

export interface NormalizedApiError {
  code: string;
  message: string;
  fields: ApiErrorField[];
  status: number | null;
  isNetworkError: boolean;
  retryAfterSeconds: number | null;
}

function parseRetryAfter(headers: unknown): number | null {
  if (!headers || typeof headers !== "object") return null;
  const container = headers as {
    get?: (name: string) => unknown;
    "retry-after"?: unknown;
  };
  const raw = container.get?.("retry-after") ?? container["retry-after"];
  const seconds = Number.parseInt(String(raw ?? ""), 10);
  return Number.isFinite(seconds) && seconds > 0 ? seconds : null;
}

export function getApiError(
  error: unknown,
  fallbackMessage = "Something went wrong. Please try again.",
): NormalizedApiError {
  if (!axios.isAxiosError(error)) {
    return {
      code: "UNKNOWN_ERROR",
      message: fallbackMessage,
      fields: [],
      status: null,
      isNetworkError: false,
      retryAfterSeconds: null,
    };
  }

  if (!error.response) {
    const timedOut = error.code === "ECONNABORTED";
    return {
      code: timedOut ? "REQUEST_TIMEOUT" : "NETWORK_ERROR",
      message: timedOut
        ? "The server is taking longer than expected. It may be waking up — please try again in a moment."
        : "We couldn't reach the server. It may be waking up — please try again in a moment.",
      fields: [],
      status: null,
      isNetworkError: true,
      retryAfterSeconds: null,
    };
  }

  const status = error.response.status;
  const retryAfterSeconds = parseRetryAfter(error.response.headers);
  const body = error.response.data as Partial<ApiErrorBody> | undefined;
  const payload = body?.error;
  if (payload && typeof payload.message === "string") {
    return {
      code: payload.code || "REQUEST_FAILED",
      message: payload.message,
      fields: Array.isArray(payload.fields) ? payload.fields : [],
      status,
      isNetworkError: false,
      retryAfterSeconds,
    };
  }
  if (status === 503) {
    return {
      code: "SERVICE_UNAVAILABLE",
      message: "The service is temporarily unavailable. Please try again shortly.",
      fields: [],
      status,
      isNetworkError: false,
      retryAfterSeconds,
    };
  }
  if (status >= 500) {
    return {
      code: "SERVER_ERROR",
      message: fallbackMessage,
      fields: [],
      status,
      isNetworkError: false,
      retryAfterSeconds,
    };
  }
  return {
    code: "REQUEST_FAILED",
    message: fallbackMessage,
    fields: [],
    status,
    isNetworkError: false,
    retryAfterSeconds,
  };
}

export async function withNetworkRetry<T>(request: () => Promise<T>, retries = 1): Promise<T> {
  try {
    return await request();
  } catch (error) {
    const isNetworkFailure = axios.isAxiosError(error) && !error.response;
    if (retries > 0 && isNetworkFailure) {
      await new Promise((resolve) => window.setTimeout(resolve, 2000));
      return withNetworkRetry(request, retries - 1);
    }
    throw error;
  }
}
