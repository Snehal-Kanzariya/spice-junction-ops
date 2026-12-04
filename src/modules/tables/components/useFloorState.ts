"use client";

import { useCallback, useEffect, useState } from "react";
import { api } from "@/lib/client-api";
import type { FloorState } from "../types";

const POLL_MS = 4000;

/**
 * Loads the floor and keeps it fresh: every action returns the new floor state
 * (instant update on this tablet) and a light poll picks up changes made on
 * other devices.
 */
export function useFloorState() {
  const [floor, setFloor] = useState<FloorState | null>(null);
  const [loadError, setLoadError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    const r = await api<FloorState>("/api/floor");
    if (r.ok) {
      setFloor(r.data);
      setLoadError(null);
    } else {
      setLoadError(r.message);
    }
  }, []);

  useEffect(() => {
    refresh();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, POLL_MS);
    const onVisible = () => document.visibilityState === "visible" && refresh();
    document.addEventListener("visibilitychange", onVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [refresh]);

  return { floor, setFloor, loadError, refresh };
}

/** Re-renders every `ms` so elapsed times stay current. */
export function useNow(ms = 30000) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
