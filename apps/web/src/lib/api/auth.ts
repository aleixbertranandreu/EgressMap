import {
  clearStoredTokens,
  fetchApiJson,
  getApiBaseUrl,
  getStoredAccessToken,
  getStoredRefreshToken,
  getStoredSession,
  type StoredAuthSession,
  setStoredSession,
  subscribeAuthChange,
} from "@/lib/api/client";

export type UserRole = "user" | "admin";

export type AuthSession = StoredAuthSession;

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  token_type?: string;
  user?: {
    id?: string;
    email?: string;
    role?: UserRole;
  };
}

interface JwtClaims {
  sub?: string;
  user_id?: string;
  email?: string;
  role?: string;
  exp?: number;
}

function decodeJwtPayload(token: string): JwtClaims | null {
  try {
    const parts = token.split(".");
    const payloadPart = parts[1];
    if (!payloadPart) return null;
    const base64 = payloadPart.replace(/-/g, "+").replace(/_/g, "/");
    const padded = base64.padEnd(base64.length + ((4 - (base64.length % 4)) % 4), "=");
    const json = atob(padded);
    return JSON.parse(json) as JwtClaims;
  } catch {
    return null;
  }
}

function normalizeRole(value: string | undefined): UserRole {
  return value === "admin" ? "admin" : "user";
}

function sessionFromTokenPayload(payload: TokenResponse, fallbackEmail: string): StoredAuthSession {
  const claims = decodeJwtPayload(payload.access_token);
  return {
    userId: payload.user?.id ?? claims?.user_id ?? claims?.sub ?? "me",
    email: payload.user?.email ?? claims?.email ?? fallbackEmail,
    role: normalizeRole(payload.user?.role ?? claims?.role),
    expiresAt: claims?.exp ? claims.exp * 1000 : Date.now() + 15 * 60 * 1000,
    isPreview: false,
  };
}

export async function loginWithPassword(email: string, password: string): Promise<AuthSession> {
  const res = await fetch(`${getApiBaseUrl()}/auth/login`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });

  if (res.status === 401 || res.status === 400 || res.status === 422) {
    // Module B1: indistinguishable error for wrong email vs. wrong password
    throw new AuthError("Invalid email or password.", "INVALID_CREDENTIALS");
  }

  if (!res.ok) {
    throw new AuthError("Authentication service returned an unexpected error.", "SERVER_ERROR");
  }

  const payload = (await res.json()) as TokenResponse;
  if (!payload.access_token) {
    throw new AuthError("Missing access token in login response.", "SERVER_ERROR");
  }

  const session = sessionFromTokenPayload(payload, email);
  setStoredSession(payload.access_token, payload.refresh_token, session);
  return session;
}

export async function registerWithPassword(
  email: string,
  password: string,
): Promise<{ session: AuthSession | null }> {
  const res = await fetch(`${getApiBaseUrl()}/auth/register`, {
    method: "POST",
    headers: {
      Accept: "application/json",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ email, password }),
  });

  if (res.status === 409) {
    throw new AuthError("An account with this email already exists.", "CONFLICT");
  }

  if (res.status === 400 || res.status === 422) {
    throw new AuthError(
      "Please enter a valid email and a password of at least 8 characters.",
      "VALIDATION",
    );
  }

  if (!res.ok) {
    throw new AuthError("Registration service returned an unexpected error.", "SERVER_ERROR");
  }

  const payload = (await res.json()) as Partial<TokenResponse>;
  if (payload.access_token) {
    const session = sessionFromTokenPayload(payload as TokenResponse, email);
    setStoredSession(payload.access_token, payload.refresh_token, session);
    return { session };
  }

  return { session: null };
}

export function enterPreviewSession(role: UserRole): AuthSession {
  const session: StoredAuthSession = {
    userId: role === "admin" ? "usr_01" : "usr_03",
    email: role === "admin" ? "bru@egressmap.local" : "auditor@udl.cat",
    role,
    expiresAt: Date.now() + 60 * 60 * 1000,
    isPreview: true,
  };
  setStoredSession("preview-token", "preview-refresh", session);
  return session;
}

export async function refreshCurrentSession(): Promise<AuthSession | null> {
  const current = getStoredSession();
  if (!current) return null;

  if (current.isPreview) {
    const refreshed: StoredAuthSession = {
      ...current,
      expiresAt: Date.now() + 60 * 60 * 1000,
    };
    setStoredSession("preview-token", "preview-refresh", refreshed);
    return refreshed;
  }

  const refreshToken = getStoredRefreshToken();
  if (!refreshToken) return null;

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

  const payload = (await res.json()) as TokenResponse;
  if (!payload.access_token) return null;

  const next = sessionFromTokenPayload(payload, current.email);
  setStoredSession(payload.access_token, payload.refresh_token ?? refreshToken, next);
  return next;
}

export async function updateCurrentProfile(updates: {
  email?: string;
  password?: string;
}): Promise<AuthSession> {
  const current = getStoredSession();
  if (!current) {
    throw new AuthError("No active session.", "UNAUTHENTICATED");
  }

  if (current.isPreview) {
    const next: StoredAuthSession = {
      ...current,
      email: updates.email?.trim() || current.email,
    };
    setStoredSession("preview-token", "preview-refresh", next);
    return next;
  }

  await fetchApiJson(`/users/${encodeURIComponent(current.userId)}`, {
    method: "PUT",
    body: JSON.stringify(updates),
  });

  const next: StoredAuthSession = {
    ...current,
    email: updates.email?.trim() || current.email,
  };
  const token = getStoredAccessToken();
  if (token) {
    setStoredSession(token, getStoredRefreshToken() ?? undefined, next);
  }
  return next;
}

export async function softDeleteCurrentAccount(): Promise<void> {
  const current = getStoredSession();
  if (!current) return;

  if (!current.isPreview) {
    await fetchApiJson(`/users/${encodeURIComponent(current.userId)}`, {
      method: "DELETE",
    });
  }
  clearStoredTokens();
}

export class AuthError extends Error {
  readonly code:
    | "INVALID_CREDENTIALS"
    | "CONFLICT"
    | "VALIDATION"
    | "UNAUTHENTICATED"
    | "SERVER_ERROR";

  constructor(
    message: string,
    code: "INVALID_CREDENTIALS" | "CONFLICT" | "VALIDATION" | "UNAUTHENTICATED" | "SERVER_ERROR",
  ) {
    super(message);
    this.name = "AuthError";
    this.code = code;
  }
}

export { clearStoredTokens, getStoredSession, subscribeAuthChange };
