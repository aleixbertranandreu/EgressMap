"use client";

import { useCallback, useEffect, useState } from "react";
import { useViewerLocation } from "@/lib/api/hooks";

export interface ResolvedViewer {
  coords: [number, number];
  label: string;
  approximate: boolean;
  /** True when local dev has no public IP and browser geolocation could refine the point. */
  canRequestExact: boolean;
}

/** Fallback city coordinates by IANA time zone when the API runs behind a private local IP. */
const TIMEZONE_COORDS: Record<string, { coords: [number, number]; label: string }> = {
  "Europe/Madrid": { coords: [-3.7, 40.42], label: "Spain (time zone approx.)" },
  "Atlantic/Canary": { coords: [-15.43, 28.12], label: "Canary Islands (time zone approx.)" },
  "Europe/Lisbon": { coords: [-9.14, 38.72], label: "Portugal (time zone approx.)" },
  "Europe/Paris": { coords: [2.35, 48.86], label: "France (time zone approx.)" },
  "Europe/Berlin": { coords: [13.4, 52.52], label: "Germany (time zone approx.)" },
  "Europe/Amsterdam": { coords: [4.9, 52.37], label: "Netherlands (time zone approx.)" },
  "Europe/Brussels": { coords: [4.35, 50.85], label: "Belgium (time zone approx.)" },
  "Europe/Rome": { coords: [12.5, 41.9], label: "Italy (time zone approx.)" },
  "Europe/London": { coords: [-0.13, 51.51], label: "United Kingdom (time zone approx.)" },
  "Europe/Dublin": { coords: [-6.26, 53.35], label: "Ireland (time zone approx.)" },
  "Europe/Zurich": { coords: [8.54, 47.37], label: "Switzerland (time zone approx.)" },
  "Europe/Vienna": { coords: [16.37, 48.21], label: "Austria (time zone approx.)" },
  "Europe/Stockholm": { coords: [18.07, 59.33], label: "Sweden (time zone approx.)" },
  "Europe/Warsaw": { coords: [21.01, 52.23], label: "Poland (time zone approx.)" },
  "America/New_York": { coords: [-74.01, 40.71], label: "US East (time zone approx.)" },
  "America/Los_Angeles": { coords: [-118.24, 34.05], label: "US West (time zone approx.)" },
};

function timezoneFallback(): { coords: [number, number]; label: string } {
  try {
    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    if (tz && TIMEZONE_COORDS[tz]) return TIMEZONE_COORDS[tz];
    if (tz?.startsWith("Europe/")) {
      const city = tz.split("/")[1]?.replaceAll("_", " ") ?? "Europe";
      return { coords: [9.0, 48.0], label: `${city} (time zone approx.)` };
    }
  } catch {
    // Ignore Intl errors in restricted runtimes
  }
  return { coords: [6.0, 47.0], label: "Your device (approx.)" };
}

/**
 * Resolves the visitor's starting point on the globe without nagging for browser permissions:
 * 1. In production, `GET /analytics/viewer` geolocates the caller's public IP via RIPEstat.
 * 2. On localhost/Docker (private IP), uses browser geolocation silently if already granted,
 *    otherwise falls back to an honest time-zone approximation with an optional opt-in trigger.
 */
const ASKED_KEY = "egressmap_location_asked";

export function useDeviceLocation(): {
  viewer: ResolvedViewer | null;
  requestExactLocation: () => void;
  /** Ask for the browser location the first time a site is traced, never again after that. */
  askOnce: () => void;
} {
  const apiViewer = useViewerLocation().data;
  const [browserCoords, setBrowserCoords] = useState<[number, number] | null>(null);
  const [permissionDenied, setPermissionDenied] = useState(false);

  const fetchBrowserCoords = useCallback(() => {
    if (typeof navigator === "undefined" || !("geolocation" in navigator)) {
      setPermissionDenied(true);
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setBrowserCoords([pos.coords.longitude, pos.coords.latitude]);
      },
      () => {
        setPermissionDenied(true);
      },
      { maximumAge: 600_000, timeout: 5_000 },
    );
  }, []);

  const askOnce = useCallback(() => {
    if (browserCoords || permissionDenied) return;
    try {
      if (window.localStorage.getItem(ASKED_KEY)) return;
      window.localStorage.setItem(ASKED_KEY, "1");
    } catch {
      return;
    }
    fetchBrowserCoords();
  }, [browserCoords, permissionDenied, fetchBrowserCoords]);

  // Read browser geolocation on load only if permission was already granted (never pop up here).
  useEffect(() => {
    if (typeof navigator === "undefined" || !("permissions" in navigator)) return;
    let active = true;
    void navigator.permissions
      .query({ name: "geolocation" })
      .then((status) => {
        if (!active) return;
        if (status.state === "granted") {
          fetchBrowserCoords();
        } else if (status.state === "denied") {
          setPermissionDenied(true);
        }
      })
      .catch(() => {
        // Browsers that don't support permissions.query("geolocation") stay on fallback until clicked
      });
    return () => {
      active = false;
    };
  }, [fetchBrowserCoords]);

  if (browserCoords) {
    return {
      viewer: {
        coords: browserCoords,
        label: "Browser location",
        approximate: false,
        canRequestExact: false,
      },
      requestExactLocation: fetchBrowserCoords,
      askOnce,
    };
  }

  if (apiViewer?.coords) {
    const place = [apiViewer.city, apiViewer.country].filter(Boolean).join(", ");
    return {
      viewer: {
        coords: apiViewer.coords,
        label: place
          ? `${place}${apiViewer.source === "network" ? ", your network" : apiViewer.approximate ? " (approx.)" : ""}`
          : "Your device",
        approximate: apiViewer.approximate,
        canRequestExact: !permissionDenied,
      },
      requestExactLocation: fetchBrowserCoords,
      askOnce,
    };
  }

  if (!apiViewer) {
    return { viewer: null, requestExactLocation: fetchBrowserCoords, askOnce };
  }

  const fb = timezoneFallback();
  return {
    viewer: {
      coords: fb.coords,
      label: fb.label,
      approximate: true,
      canRequestExact: !permissionDenied,
    },
    requestExactLocation: fetchBrowserCoords,
    askOnce,
  };
}
