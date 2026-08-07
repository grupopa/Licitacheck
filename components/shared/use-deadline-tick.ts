"use client";

import { useEffect, useState } from "react";

let globalTick = 0;
const globalListeners = new Set<() => void>();
let globalInterval: ReturnType<typeof setInterval> | null = null;

function startGlobalTimer() {
  if (globalInterval) return;
  globalInterval = setInterval(() => {
    globalTick++;
    for (const listener of globalListeners) {
      listener();
    }
  }, 60_000);
}

function stopGlobalTimer() {
  if (globalInterval && globalListeners.size === 0) {
    clearInterval(globalInterval);
    globalInterval = null;
  }
}

/**
 * Returns a tick counter that increments every 60s.
 * Uses a single shared global interval instead of one per component.
 */
export function useDeadlineTick(): number {
  const [tick, setTick] = useState(globalTick);

  useEffect(() => {
    const handler = () => setTick(globalTick);
    globalListeners.add(handler);
    startGlobalTimer();
    return () => {
      globalListeners.delete(handler);
      stopGlobalTimer();
    };
  }, []);

  return tick;
}