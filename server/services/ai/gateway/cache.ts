import crypto from "crypto";
import { logger } from "@/server/infra/logging/logger";

const cacheLogger = logger.child({ scope: "ai-cache" });

type CacheEntry = {
  content: string;
  citations: unknown[];
  model: string;
  provider: string;
  tokensIn: number;
  tokensOut: number;
  costCents: number;
  storedAt: number;
};

const memoryCache = new Map<string, CacheEntry>();
const CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_SIZE = 500;

export function computeCacheKey(input: unknown, kind: string): string {
  const payload = JSON.stringify({ input, kind });
  return crypto.createHash("sha256").update(payload).digest("hex");
}

export function getCached(key: string): CacheEntry | null {
  const entry = memoryCache.get(key);
  if (!entry) return null;

  if (Date.now() - entry.storedAt > CACHE_TTL_MS) {
    memoryCache.delete(key);
    return null;
  }

  cacheLogger.debug("Cache hit", { key: key.slice(0, 8) });
  return entry;
}

export function setCache(key: string, entry: CacheEntry): void {
  if (memoryCache.size >= MAX_CACHE_SIZE) {
    const oldestKey = memoryCache.keys().next().value;
    if (oldestKey) memoryCache.delete(oldestKey);
  }

  memoryCache.set(key, { ...entry, storedAt: Date.now() });
}

export function invalidateCache(key: string): void {
  memoryCache.delete(key);
}

export function clearCache(): void {
  memoryCache.clear();
}

export function getCacheStats(): { size: number; hitRate: number } {
  return { size: memoryCache.size, hitRate: 0 };
}
