"use client";

import { useEffect, useState } from "react";

// Module-level singleton: one shared interval notifies all subscribers.
const TICK_INTERVAL_MS = 60_000;
const subscribers = new Set<() => void>();
let timerId: ReturnType<typeof setInterval> | null = null;

function startGlobalTick(): void {
  if (timerId !== null) return;
  timerId = setInterval(() => {
    for (const notify of subscribers) notify();
  }, TICK_INTERVAL_MS);
}

function stopGlobalTick(): void {
  if (timerId === null) return;
  clearInterval(timerId);
  timerId = null;
}

/**
 * Global tick hook — triggers a re-render every minute so that
 * countdown labels across all cards stay in sync with a single shared
 * interval rather than one interval per component instance.
 */
export function useDeadlineTick(): void {
  const [, setTick] = useState(0);

  useEffect(() => {
    const notify = () => setTick((t) => t + 1);
    subscribers.add(notify);
    startGlobalTick();
    return () => {
      subscribers.delete(notify);
      if (subscribers.size === 0) stopGlobalTick();
    };
  }, []);
}
