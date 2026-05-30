type CacheEntry<T> = {
  value: T;
  expiresAt: number;
};

export interface LruCache<T> {
  get(key: string): T | null;
  set(key: string, value: T, ttlMs?: number): void;
  delete(key: string): void;
  has(key: string): boolean;
  size(): number;
  clear(): void;
}

export function createLruCache<T>(options: {
  maxEntries: number;
  defaultTtlMs: number;
}): LruCache<T> {
  const cache = new Map<string, CacheEntry<T>>();

  function prune() {
    const now = Date.now();
    for (const [key, entry] of cache) {
      if (entry.expiresAt <= now) {
        cache.delete(key);
      }
    }

    if (cache.size > options.maxEntries) {
      const excess = cache.size - options.maxEntries;
      const keys = cache.keys();
      for (let i = 0; i < excess; i++) {
        const next = keys.next();
        if (!next.done) {
          cache.delete(next.value);
        }
      }
    }
  }

  return {
    get(key: string): T | null {
      const entry = cache.get(key);
      if (!entry) {
        return null;
      }

      if (entry.expiresAt <= Date.now()) {
        cache.delete(key);
        return null;
      }

      cache.delete(key);
      cache.set(key, entry);

      return entry.value;
    },

    set(key: string, value: T, ttlMs?: number) {
      cache.set(key, {
        value,
        expiresAt: Date.now() + (ttlMs ?? options.defaultTtlMs)
      });
      prune();
    },

    delete(key: string) {
      cache.delete(key);
    },

    has(key: string): boolean {
      const entry = cache.get(key);
      if (!entry) return false;
      if (entry.expiresAt <= Date.now()) {
        cache.delete(key);
        return false;
      }
      return true;
    },

    size() {
      return cache.size;
    },

    clear() {
      cache.clear();
    }
  };
}
