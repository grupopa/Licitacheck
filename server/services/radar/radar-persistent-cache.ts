import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import {
  radarPersistentCacheOpenTtlMs,
  radarPersistentCachePublishedTtlMs
} from "@/server/services/radar/radar-constants";
import type { PncpSearchItem } from "@/server/services/radar/radar-server-types";

const radarCacheLogger = logger.child({ scope: "radar-persistent-cache" });

let lastRadarPersistentCachePruneAt = 0;

export function buildRadarPersistentScope(input: {
  ufScope: string;
  modalityScope: string;
  daysBack: number;
  onlyOpen: boolean;
}) {
  const scopeToken = buildScopeToken(input);
  return `radar:${scopeToken}:${input.daysBack}:${input.onlyOpen ? "open" : "all"}`;
}

function buildScopeToken(input: { ufScope: string; modalityScope: string }) {
  const uf = input.ufScope || "BR";
  const mod = input.modalityScope || "ALL";
  return `${uf}:${mod}`;
}

export async function readRadarPersistentCache(
  cacheKey: string,
  options?: {
    allowExpired?: boolean;
    maxAgeMs?: number;
  }
) {
  const record = await prisma.radarSearchCache.findUnique({
    where: {
      cacheKey
    },
    select: {
      payload: true,
      expiresAt: true,
      updatedAt: true,
      itemCount: true
    }
  });

  if (!record) {
    return [] as PncpSearchItem[];
  }

  if (record.itemCount <= 0) {
    void prisma.radarSearchCache.delete({ where: { cacheKey } }).catch(() => undefined);
    return [] as PncpSearchItem[];
  }

  if (!options?.allowExpired && record.expiresAt <= new Date()) {
    return [] as PncpSearchItem[];
  }

  if (
    Number.isFinite(Number(options?.maxAgeMs)) &&
    Number(options?.maxAgeMs) > 0 &&
    Date.now() - record.updatedAt.getTime() > Number(options?.maxAgeMs)
  ) {
    return [] as PncpSearchItem[];
  }

  if (!Array.isArray(record.payload)) {
    return [] as PncpSearchItem[];
  }

  return record.payload
    .filter((item): item is PncpSearchItem => {
      if (!item || typeof item !== "object") {
        return false;
      }
      const value = item as PncpSearchItem;
      return typeof value.numeroControlePNCP === "string" && value.numeroControlePNCP.length > 0;
    })
    .map((item) => item);
}

export async function writeRadarPersistentCache(input: {
  cacheKey: string;
  ufScope: string;
  modalityScope: string;
  daysBack: number;
  items: PncpSearchItem[];
  onlyOpen: boolean;
}) {
  if (input.items.length === 0) {
    return;
  }

  const ttlMs = input.onlyOpen ? radarPersistentCacheOpenTtlMs : radarPersistentCachePublishedTtlMs;
  const expiresAt = new Date(Date.now() + ttlMs);
  await prisma.radarSearchCache.upsert({
    where: {
      cacheKey: input.cacheKey
    },
    update: {
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt
    },
    create: {
      cacheKey: input.cacheKey,
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt
    }
  });
}

export async function pruneRadarPersistentCacheIfNeeded() {
  const now = Date.now();
  if (now - lastRadarPersistentCachePruneAt < 1000 * 60 * 2) {
    return;
  }

  lastRadarPersistentCachePruneAt = now;
  await prisma.radarSearchCache.deleteMany({
    where: {
      expiresAt: {
        lte: new Date()
      }
    }
  });
}
