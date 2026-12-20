"use client";

import { useSyncExternalStore } from "react";
import { type AuthSession, getStoredSession, subscribeAuthChange } from "@/lib/api/auth";

export function useAuthSession(): AuthSession | null {
  return useSyncExternalStore(subscribeAuthChange, getStoredSession, () => null);
}
