/**
 * Radar Cache Service — Search and prefetch cache management.
 *
 * Extracted from radar-opportunity-service.ts (M5C).
 * Manages in-memory search cache, persistent cache, and prefetch cache.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  radarSearchCacheTtlMs,
  radarSearchCacheMaxEntries,
  radarPersistentCacheOpenTtlMs,
  radarPersistentCachePublishedTtlMs,
  radarPersistentCacheVersion,
  radarPrefetchCacheTtlMs,
  radarPrefetchCacheMaxEntries,
  radarPrefetchMaxDocuments,
} from "@/server/services/radar/radar-constants";
import type {
  RadarSearchResult,
  RadarPrefetchEntry,
  PncpSearchItem,
} from "@/server/services/radar/radar-server-types";

const radarLogger = logger.child({ scope: "radar-cache-service" });

// ─── In-Memory Search Cache ─────────────────────────────────────────────────

const radarSearchCache = new Map<string, { expiresAt: number; result: RadarSearchResult }>();

export function readSearchCache(key: string): RadarSearchResult | null {
  const entry = radarSearchCache.get(key);
  if (!entry) { radarLogger.info("search cache miss", { key }); return null; }
  if (entry.expiresAt <= Date.now()) {
    radarSearchCache.delete(key);
    radarLogger.info("search cache expired", { key });
    return null;
  }
  radarLogger.debug("search cache hit", { key, items: entry.result.items.length });
  return entry.result;
}

export function writeSearchCache(key: string, result: RadarSearchResult): void {
  radarSearchCache.set(key, { expiresAt: Date.now() + radarSearchCacheTtlMs, result });
  pruneSearchCache();
}

export function getSearchCacheSize(): number {
  return radarSearchCache.size;
}

function pruneSearchCache(): void {
  const now = Date.now();
  for (const [key, entry] of radarSearchCache.entries()) {
    if (entry.expiresAt <= now) radarSearchCache.delete(key);
  }
  if (radarSearchCache.size <= radarSearchCacheMaxEntries) return;
  const overflow = radarSearchCache.size - radarSearchCacheMaxEntries;
  for (const key of [...radarSearchCache.keys()].slice(0, overflow)) {
    radarSearchCache.delete(key);
  }
}

// ─── In-Memory Prefetch Cache ───────────────────────────────────────────────

const radarPrefetchCache = new Map<string, { expiresAt: number; value: RadarPrefetchEntry }>();
const radarPrefetchInflight = new Map<string, Promise<RadarPrefetchEntry | null>>();

export function readPrefetchCache(numeroControlePncp: string): RadarPrefetchEntry | null {
  prunePrefetchCache();
  const control = numeroControlePncp.trim();
  const cached = radarPrefetchCache.get(control);
  if (!cached) { radarLogger.info("prefetch cache miss", { numeroControlePncp: control }); return null; }
  if (cached.expiresAt <= Date.now()) {
    radarPrefetchCache.delete(control);
    radarLogger.info("prefetch cache expired", { numeroControlePncp: control });
    return null;
  }
  radarLogger.debug("prefetch cache hit", { numeroControlePncp: control });
  return cached.value;
}

export function writePrefetchCache(entry: RadarPrefetchEntry): void {
  prunePrefetchCache();
  radarPrefetchCache.set(entry.numeroControlePncp, {
    expiresAt: Date.now() + radarPrefetchCacheTtlMs,
    value: entry,
  });
}

export function getPrefetchInflight(
  key: string
): Promise<RadarPrefetchEntry | null> | undefined {
  return radarPrefetchInflight.get(key);
}

export function setPrefetchInflight(
  key: string,
  promise: Promise<RadarPrefetchEntry | null>
): void {
  radarPrefetchInflight.set(key, promise);
}

export function deletePrefetchInflight(key: string): void {
  radarPrefetchInflight.delete(key);
}

function prunePrefetchCache(): void {
  const now = Date.now();
  for (const [key, entry] of radarPrefetchCache.entries()) {
    if (entry.expiresAt <= now) radarPrefetchCache.delete(key);
  }
  if (radarPrefetchCache.size <= radarPrefetchCacheMaxEntries) return;
  const overflow = radarPrefetchCache.size - radarPrefetchCacheMaxEntries;
  for (const key of [...radarPrefetchCache.keys()].slice(0, overflow)) {
    radarPrefetchCache.delete(key);
  }
}

// ─── In-Memory City Code Cache ──────────────────────────────────────────────

const radarCityCodeCache = new Map<string, { code: number | null; expiresAt: number }>();
const radarCityCodeCacheTtlMs = 1000 * 60 * 60 * 24;

export function readCityCodeCache(key: string): number | null {
  const entry = radarCityCodeCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) radarCityCodeCache.delete(key);
    return null;
  }
  return entry.code;
}

export function writeCityCodeCache(key: string, code: number | null): void {
  radarCityCodeCache.set(key, { code, expiresAt: Date.now() + radarCityCodeCacheTtlMs });
}

// ─── In-Memory Stats Cache ──────────────────────────────────────────────────

const radarStatsCache = new Map<string, {
  expiresAt: number;
  openCount: number;
  closingSoonCount: number;
  highValueAgg: { _sum: { valorTotalEstimado: number | null }; _count: { _all: number } };
}>();
const radarStatsCacheTtlMs = 60_000;

export function readStatsCache(key: string) {
  const entry = radarStatsCache.get(key);
  if (!entry || entry.expiresAt <= Date.now()) {
    if (entry) radarStatsCache.delete(key);
    return null;
  }
  return entry;
}

export function writeStatsCache(key: string, value: {
  openCount: number;
  closingSoonCount: number;
  highValueAgg: { _sum: { valorTotalEstimado: number | null }; _count: { _all: number } };
}): void {
  radarStatsCache.set(key, { ...value, expiresAt: Date.now() + radarStatsCacheTtlMs });
}

// ─── Persistent Cache (Prisma) ─────────────────────────────────────────────

let lastRadarPersistentCachePruneAt = 0;

export async function readPersistentCache(
  cacheKey: string,
  options?: { allowExpired?: boolean; maxAgeMs?: number }
): Promise<PncpSearchItem[]> {
  const record = await prisma.radarSearchCache.findUnique({
    where: { cacheKey },
    select: { payload: true, expiresAt: true, updatedAt: true },
  });

  if (!record) return [];
  if (!options?.allowExpired && record.expiresAt <= new Date()) return [];
  if (
    Number.isFinite(Number(options?.maxAgeMs)) &&
    Number(options?.maxAgeMs) > 0 &&
    Date.now() - record.updatedAt.getTime() > Number(options?.maxAgeMs)
  ) {
    return [];
  }
  if (!Array.isArray(record.payload)) return [];

  return record.payload
    .filter((item): item is PncpSearchItem => {
      if (!item || typeof item !== "object") return false;
      const value = item as PncpSearchItem;
      return typeof value.numeroControlePNCP === "string" && value.numeroControlePNCP.length > 0;
    })
    .map((item) => item);
}

export async function writePersistentCache(input: {
  cacheKey: string;
  ufScope: string;
  modalityScope: string;
  daysBack: number;
  items: PncpSearchItem[];
  onlyOpen: boolean;
}): Promise<void> {
  const ttlMs = input.onlyOpen ? radarPersistentCacheOpenTtlMs : radarPersistentCachePublishedTtlMs;
  const expiresAt = new Date(Date.now() + ttlMs);
  await prisma.radarSearchCache.upsert({
    where: { cacheKey: input.cacheKey },
    update: {
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt,
    },
    create: {
      cacheKey: input.cacheKey,
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt,
    },
  });
}

export async function prunePersistentCacheIfNeeded(): Promise<void> {
  const now = Date.now();
  if (now - lastRadarPersistentCachePruneAt < 1000 * 60 * 2) return;
  lastRadarPersistentCachePruneAt = now;
  await prisma.radarSearchCache.deleteMany({
    where: { expiresAt: { lte: new Date() } },
  });
}
