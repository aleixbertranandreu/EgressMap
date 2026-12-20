import createClient from "openapi-fetch";
import type { paths } from "./schema";

const ACCESS_TOKEN_KEY = "egressmap_access_token";
const REFRESH_TOKEN_KEY = "egressmap_refresh_token";
const SESSION_KEY = "egressmap_auth_session";
const AUTH_CHANGE_EVENT = "egressmap:auth-change";

export interface StoredAuthSession {
  userId: string;
  email: string;
  role: "user" | "admin";
  expiresAt: number;
}

let cachedSessionRaw: string | null = null;
let cachedSessionParsed: StoredAuthSession | null = null;

export function getApiBaseUrl(): string {
  if (typeof window === "undefined") {
    return (
      process.env.INTERNAL_API_URL ?? process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000"
    );
  }
  return process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
}

export const apiClient = createClient<paths>({
  baseUrl: getApiBaseUrl(),
});

export function getStoredAccessToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(ACCESS_TOKEN_KEY);
}

export function getStoredRefreshToken(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(REFRESH_TOKEN_KEY);
}

export function getStoredSession(): StoredAuthSession | null {
  if (typeof window === "undefined") return null;
  const raw = window.sessionStorage.getItem(SESSION_KEY);
  if (raw === cachedSessionRaw) {
    return cachedSessionParsed;
  }
  cachedSessionRaw = raw;
  if (!raw) {
    cachedSessionParsed = null;
    return null;
  }
  try {
    cachedSessionParsed = JSON.parse(raw) as StoredAuthSession;
    return cachedSessionParsed;
  } catch {
    cachedSessionParsed = null;
    return null;
  }
}

export function getStoredUserEmail(): string | null {
  return getStoredSession()?.email ?? null;
}

export function setStoredSession(
  accessToken: string,
  refreshToken: string | undefined,
  session: StoredAuthSession,
): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    window.sessionStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
  const serialized = JSON.stringify(session);
  window.sessionStorage.setItem(SESSION_KEY, serialized);
  cachedSessionRaw = serialized;
  cachedSessionParsed = session;
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function clearStoredTokens(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  window.sessionStorage.removeItem(SESSION_KEY);
  cachedSessionRaw = null;
  cachedSessionParsed = null;
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function subscribeAuthChange(listener: () => void): () => void {
  if (typeof window === "undefined") return () => {};
  window.addEventListener(AUTH_CHANGE_EVENT, listener);
  window.addEventListener("storage", listener);
  return () => {
    window.removeEventListener(AUTH_CHANGE_EVENT, listener);
    window.removeEventListener("storage", listener);
  };
}

async function tryRefreshAccessToken(): Promise<string | null> {
  const session = getStoredSession();

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

  try {
    const res = await fetch(`${getApiBaseUrl()}/auth/refresh`, {
      method: "POST",
      headers: {
        Accept: "application/json",
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
    if (!res.ok) {
      clearStoredTokens();
      return null;
    }
    const payload = (await res.json()) as { access_token?: string; refresh_token?: string };
    if (!payload.access_token) return null;
    if (session) {
      setStoredSession(payload.access_token, payload.refresh_token ?? refreshToken, {
        ...session,
        expiresAt: Date.now() + 15 * 60 * 1000,
      });
    } else {
      window.sessionStorage.setItem(ACCESS_TOKEN_KEY, payload.access_token);
    }
    return payload.access_token;
  } catch {
    return null;
  }
}

export async function logoutSession(): Promise<void> {
  const refreshToken = getStoredRefreshToken();
  const accessToken = getStoredAccessToken();
  clearStoredTokens();

  if (!refreshToken && !accessToken) return;

  try {
    await fetch(`${getApiBaseUrl()}/auth/logout`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
      },
      body: JSON.stringify({ refresh_token: refreshToken }),
    });
  } catch {
    // Local session is already cleared
  }
}

/** A non-2xx answer, carrying the API's error envelope when there is one. */
export class ApiRequestError extends Error {
  constructor(
    readonly status: number,
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = "ApiRequestError";
  }

  static async from(res: Response, path: string): Promise<ApiRequestError> {
    try {
      const body = (await res.json()) as { error?: { code?: string; message?: string } };
      return new ApiRequestError(
        res.status,
        body.error?.code ?? "ERROR",
        body.error?.message ?? `API ${res.status} on ${path}`,
      );
    } catch {
      return new ApiRequestError(res.status, "ERROR", `API ${res.status} on ${path}`);
    }
  }
}

export async function fetchApiJson<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await requestApi(path, init);
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

/** A paginated list plus the `X-Total-Count` header the API sends with it. */
export async function fetchApiPage<T>(
  path: string,
  init?: RequestInit,
): Promise<{ items: T[]; total: number }> {
  const res = await requestApi(path, init);
  const items = (await res.json()) as T[];
  const header = res.headers.get("X-Total-Count");
  return { items, total: header ? Number(header) : items.length };
}

async function requestApi(path: string, init?: RequestInit): Promise<Response> {
  const runRequest = async (token: string | null) => {
    const headers = new Headers(init?.headers);
    headers.set("Accept", "application/json");
    if (init?.body && !headers.has("Content-Type")) {
      headers.set("Content-Type", "application/json");
    }
    if (token && !headers.has("Authorization")) {
      headers.set("Authorization", `Bearer ${token}`);
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15_000);
    try {
      return await fetch(`${getApiBaseUrl()}${path}`, {
        ...init,
        headers,
        signal: init?.signal ?? controller.signal,
      });
    } finally {
      clearTimeout(timer);
    }
  };

  const activeToken = getStoredAccessToken();
  let res = await runRequest(activeToken);

  if (res.status === 401 && !path.startsWith("/auth/")) {
    const nextToken = await tryRefreshAccessToken();
    if (nextToken) {
      res = await runRequest(nextToken);
    }
  }

  if (!res.ok) {
    throw await ApiRequestError.from(res, path);
  }
  return res;
}
