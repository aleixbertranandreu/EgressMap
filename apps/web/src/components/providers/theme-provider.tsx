"use client";

import { createContext, type ReactNode, useCallback, useContext, useEffect, useState } from "react";
import { flushSync } from "react-dom";

export type ThemeMode = "dark" | "light";

const STORAGE_KEY = "egressmap_theme";

/** Where the switch was clicked: a mouse event fits, so handlers can pass theirs straight in. */
export interface ThemeOrigin {
  clientX: number;
  clientY: number;
}

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: (origin?: ThemeOrigin) => void;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: "dark",
  setTheme: () => {},
  toggleTheme: () => {},
});

export function ThemeProvider({ children }: { children: ReactNode }) {
  const [theme, setThemeState] = useState<ThemeMode>("dark");

  useEffect(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      const initial: ThemeMode = saved === "light" || saved === "dark" ? saved : "dark";
      setThemeState(initial);
      document.documentElement.dataset.theme = initial;
    } catch {
      document.documentElement.dataset.theme = "dark";
    }
  }, []);

  const setTheme = useCallback((next: ThemeMode) => {
    setThemeState(next);
    document.documentElement.dataset.theme = next;
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // Ignore storage failures
    }
  }, []);

  // Switching between a near-black and a light page at once is blinding, so the new theme opens
  // as a circle from the Sun, the Moon or the button that was clicked.
  const toggleTheme = useCallback((origin?: ThemeOrigin) => {
    const root = document.documentElement;
    const next: ThemeMode = root.dataset.theme === "light" ? "dark" : "light";
    const apply = () => {
      flushSync(() => setThemeState(next));
      root.dataset.theme = next;
      try {
        window.localStorage.setItem(STORAGE_KEY, next);
      } catch {
        // Ignore storage failures
      }
    };
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (typeof document.startViewTransition !== "function" || reduced) {
      apply();
      return;
    }
    // Keyboard activation reports (0, 0): start from the top right, where the switches live.
    const fromPointer = origin && (origin.clientX !== 0 || origin.clientY !== 0);
    const x = fromPointer ? origin.clientX : window.innerWidth - 64;
    const y = fromPointer ? origin.clientY : 24;
    const radius = Math.hypot(
      Math.max(x, window.innerWidth - x),
      Math.max(y, window.innerHeight - y),
    );
    root.style.setProperty("--theme-x", `${x}px`);
    root.style.setProperty("--theme-y", `${y}px`);
    root.style.setProperty("--theme-r", `${Math.ceil(radius)}px`);
    document.startViewTransition(apply);
  }, []);

  return (
    <ThemeContext.Provider value={{ theme, setTheme, toggleTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
