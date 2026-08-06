"use client";

import { useEffect, useState } from "react";

/**
 * Global tick hook — triggers a re-render every minute so that
 * countdown labels across all cards stay in sync without each card
 * managing its own interval.
 */
export function useDeadlineTick(intervalMs = 60_000): void {
  const [, setTick] = useState(0);

  useEffect(() => {
    const id = setInterval(() => setTick((t) => t + 1), intervalMs);
    return () => clearInterval(id);
  }, [intervalMs]);
}
