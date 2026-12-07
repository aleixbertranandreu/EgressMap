import createClient from "openapi-fetch";
import type { paths } from "./schema";

const ACCESS_TOKEN_KEY = "egressmap_access_token";
const REFRESH_TOKEN_KEY = "egressmap_refresh_token";
const USER_EMAIL_KEY = "egressmap_user_email";
const AUTH_CHANGE_EVENT = "egressmap:auth-change";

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

export function getStoredUserEmail(): string | null {
  if (typeof window === "undefined") return null;
  return window.sessionStorage.getItem(USER_EMAIL_KEY);
}

export function setStoredTokens(accessToken: string, refreshToken?: string, email?: string): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.setItem(ACCESS_TOKEN_KEY, accessToken);
  if (refreshToken) {
    window.sessionStorage.setItem(REFRESH_TOKEN_KEY, refreshToken);
  }
  if (email) {
    window.sessionStorage.setItem(USER_EMAIL_KEY, email);
  }
  window.dispatchEvent(new Event(AUTH_CHANGE_EVENT));
}

export function clearStoredTokens(): void {
  if (typeof window === "undefined") return;
  window.sessionStorage.removeItem(ACCESS_TOKEN_KEY);
  window.sessionStorage.removeItem(REFRESH_TOKEN_KEY);
  window.sessionStorage.removeItem(USER_EMAIL_KEY);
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
    setStoredTokens(payload.access_token, payload.refresh_token ?? refreshToken);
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

export async function fetchApiJson<T>(path: string, init?: RequestInit): Promise<T> {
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
    const timer = setTimeout(() => controller.abort(), 3500);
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

  let res = await runRequest(getStoredAccessToken());

  // Automatically attempt one refresh rotation on 401 for non-auth endpoints
  if (res.status === 401 && !path.startsWith("/auth/")) {
    const nextToken = await tryRefreshAccessToken();
    if (nextToken) {
      res = await runRequest(nextToken);
    }
  }

  if (!res.ok) {
    throw new Error(`API ${res.status} on ${path}`);
  }
  return (await res.json()) as T;
}
