type CacheEntry<T> = {
  expiresAt: number;
  value: T;
};

type RouteMemoryCacheOptions = {
  maxEntries: number;
};

type SharedRouteCacheGetOptions<T> = {
  memoryCache: ReturnType<typeof createRouteMemoryCache<T>>;
  key: string;
};

type SharedRouteCacheSetOptions<T> = {
  memoryCache: ReturnType<typeof createRouteMemoryCache<T>>;
  key: string;
  value: T;
  ttlMs: number;
};

const redisRestUrl = process.env.UPSTASH_REDIS_REST_URL?.replace(/\/+$/, "");
const redisRestToken = process.env.UPSTASH_REDIS_REST_TOKEN;
const redisEnabled = Boolean(redisRestUrl && redisRestToken);

export function createRouteMemoryCache<T>(options: RouteMemoryCacheOptions) {
  const cache = new Map<string, CacheEntry<T>>();

  function prune(now = Date.now()) {
    for (const [key, entry] of cache) {
      if (entry.expiresAt <= now) {
        cache.delete(key);
      }
    }

    while (cache.size > options.maxEntries) {
      const oldestKey = cache.keys().next().value as string | undefined;
      if (!oldestKey) {
        break;
      }

      cache.delete(oldestKey);
    }
  }

  return {
    get(key: string) {
      const entry = cache.get(key);
      if (!entry) {
        return null;
      }

      if (entry.expiresAt <= Date.now()) {
        cache.delete(key);
        return null;
      }

      return entry.value;
    },
    set(key: string, value: T, ttlMs: number) {
      cache.set(key, {
        value,
        expiresAt: Date.now() + ttlMs
      });
      prune();
    },
    delete(key: string) {
      cache.delete(key);
    },
    clearExpired() {
      prune();
    }
  };
}

export async function getSharedRouteCache<T>(options: SharedRouteCacheGetOptions<T>) {
  const localHit = options.memoryCache.get(options.key);
  if (localHit) {
    return {
      value: localHit,
      layer: "memory" as const
    };
  }

  const redisHit = await readRedisCache<T>(options.key);
  if (!redisHit) {
    return null;
  }

  options.memoryCache.set(options.key, redisHit.value, redisHit.ttlMs);

  return {
    value: redisHit.value,
    layer: "redis" as const
  };
}

export async function setSharedRouteCache<T>(options: SharedRouteCacheSetOptions<T>) {
  options.memoryCache.set(options.key, options.value, options.ttlMs);
  await writeRedisCache(options.key, options.value, options.ttlMs);
}

export function isSharedRouteCacheConfigured() {
  return redisEnabled;
}

async function readRedisCache<T>(key: string) {
  if (!redisEnabled) {
    return null;
  }

  try {
    const response = await fetch(`${redisRestUrl}/get/${encodeURIComponent(key)}`, {
      headers: {
        Authorization: `Bearer ${redisRestToken}`
      },
      cache: "no-store"
    });

    if (!response.ok) {
      return null;
    }

    const data = (await response.json()) as { result?: string | null };
    if (!data.result) {
      return null;
    }

    const parsed = JSON.parse(data.result) as { expiresAt: number; value: T };
    const ttlMs = parsed.expiresAt - Date.now();
    if (ttlMs <= 0) {
      return null;
    }

    return {
      value: parsed.value,
      ttlMs
    };
  } catch {
    return null;
  }
}

async function writeRedisCache<T>(key: string, value: T, ttlMs: number) {
  if (!redisEnabled) {
    return;
  }

  try {
    const seconds = Math.max(1, Math.ceil(ttlMs / 1000));
    await fetch(`${redisRestUrl}/pipeline`, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${redisRestToken}`,
        "Content-Type": "application/json"
      },
      body: JSON.stringify([
        [
          "SET",
          key,
          JSON.stringify({
          expiresAt: Date.now() + ttlMs,
          value
          }),
          "EX",
          seconds
        ]
      ]),
      cache: "no-store"
    });
  } catch {
    // Shared cache is best-effort; the in-process cache still covers the request path.
  }
}

export function createRequestCacheKey(input: {
  scope: string;
  userId?: string | null;
  url: string;
}) {
  const parsed = new URL(input.url);
  const params = Array.from(parsed.searchParams.entries()).sort(([leftKey, leftValue], [rightKey, rightValue]) => {
    const keyCompare = leftKey.localeCompare(rightKey);
    return keyCompare !== 0 ? keyCompare : leftValue.localeCompare(rightValue);
  });

  return JSON.stringify({
    scope: input.scope,
    userId: input.userId ?? null,
    pathname: parsed.pathname,
    params
  });
}
