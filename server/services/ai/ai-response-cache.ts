type CacheEntry = {
  value: unknown;
  expiresAt: number;
};

const responseCache = new Map<string, CacheEntry>();
const inFlight = new Map<string, Promise<unknown>>();
const MIN_PRUNE_INTERVAL_MS = 5_000;
let lastPruneAt = 0;

function pruneExpired(input?: {
  now?: number;
  force?: boolean;
}) {
  const now = input?.now ?? Date.now();
  if (!input?.force && now - lastPruneAt < MIN_PRUNE_INTERVAL_MS) {
    return;
  }

  lastPruneAt = now;
  for (const [key, entry] of responseCache.entries()) {
    if (entry.expiresAt <= now) {
      responseCache.delete(key);
    }
  }
}

function pruneOverflow(maxEntries: number) {
  while (responseCache.size > maxEntries) {
    const oldestKey = responseCache.keys().next().value;

    if (!oldestKey) {
      break;
    }

    responseCache.delete(oldestKey);
  }
}

export function readAiResponseCache<T>(key: string): T | null {
  const now = Date.now();
  const entry = responseCache.get(key);

  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= now) {
    responseCache.delete(key);
    return null;
  }

  // Touch key to keep LRU order for overflow pruning.
  responseCache.delete(key);
  responseCache.set(key, entry);

  return entry.value as T;
}

export function writeAiResponseCache<T>(input: {
  key: string;
  value: T;
  ttlSeconds: number;
  maxEntries: number;
}) {
  const ttlMs = Math.max(1, input.ttlSeconds) * 1000;
  const now = Date.now();

  if (responseCache.has(input.key)) {
    responseCache.delete(input.key);
  }
  responseCache.set(input.key, {
    value: input.value,
    expiresAt: now + ttlMs
  });

  pruneExpired({
    now
  });
  pruneOverflow(Math.max(10, input.maxEntries));
}

export async function runWithAiInFlightDedup<T>(
  key: string,
  factory: () => Promise<T>
): Promise<{ value: T; reusedInFlight: boolean }> {
  const existing = inFlight.get(key) as Promise<T> | undefined;

  if (existing) {
    return {
      value: await existing,
      reusedInFlight: true
    };
  }

  const pending = factory().finally(() => {
    inFlight.delete(key);
  });

  inFlight.set(key, pending as Promise<unknown>);

  return {
    value: await pending,
    reusedInFlight: false
  };
}

export function getAiResponseCacheStats() {
  pruneExpired({
    force: true
  });

  return {
    entries: responseCache.size,
    inFlight: inFlight.size
  };
}
