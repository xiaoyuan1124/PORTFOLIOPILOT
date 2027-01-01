"use client";

import { useEffect, useRef, useState } from "react";
import { NATIVE_RESUME_EVENT } from "./native-runtime-bridge";

const DEFAULT_RESUME_REVALIDATE_MS = 60_000;

export function useResumeRefreshKey(minIntervalMs = DEFAULT_RESUME_REVALIDATE_MS, foregroundIntervalMs?: number) {
  const [refreshKey, setRefreshKey] = useState(0);
  const lastResumeAt = useRef<number | null>(null);

  useEffect(() => {
    lastResumeAt.current = Date.now();

    function refresh() {
      setRefreshKey((value) => value + 1);
    }

    function refreshIfStale() {
      const now = Date.now();
      const previous = lastResumeAt.current ?? now;
      if (now - previous < minIntervalMs) return;
      lastResumeAt.current = now;
      refresh();
    }

    function onVisibilityChange() {
      if (document.visibilityState !== "visible") return;
      refreshIfStale();
    }

    function onOnline() {
      lastResumeAt.current = Date.now();
      refresh();
    }

    // Only opt-in callers poll. Never wake a hidden or offline page.
    const interval = foregroundIntervalMs===undefined?undefined:window.setInterval(()=>{
      if(document.visibilityState==="visible"&&navigator.onLine!==false)refreshIfStale();
    },Math.max(minIntervalMs,foregroundIntervalMs));

    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("online", onOnline);
    window.addEventListener(NATIVE_RESUME_EVENT, refreshIfStale);

    return () => {
      if(interval!==undefined)window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("online", onOnline);
      window.removeEventListener(NATIVE_RESUME_EVENT, refreshIfStale);
    };
  }, [minIntervalMs, foregroundIntervalMs]);

  return refreshKey;
}
