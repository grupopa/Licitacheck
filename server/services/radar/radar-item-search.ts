import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";

const radarItemLogger = logger.child({ scope: "radar-item-search" });

export async function searchRadarItemsByCatalogCode(params: {
  catalogCode: string;
  catalogType: "CATMAT" | "CATSER";
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  daysBack: number;
  limit: number;
}): Promise<string[]> {
  const codeField = params.catalogType === "CATMAT" ? "catmatCode" : "catserCode";
  const now = new Date();
  const daysBackStart = new Date(now);
  daysBackStart.setDate(daysBackStart.getDate() - params.daysBack);

  try {
    const matches = await prisma.radarOpportunityItem.findMany({
      where: {
        OR: [
          { [codeField]: params.catalogCode },
          { catalogCode: params.catalogCode },
          ...(params.catalogType === "CATMAT"
            ? [{ catmatCode: params.catalogCode }]
            : [{ catserCode: params.catalogCode }])
        ],
        opportunity: {
          ...(params.somenteAbertas
            ? {
                OR: [
                  { dataEncerramentoProposta: { gte: now } },
                  {
                    AND: [
                      { dataEncerramentoProposta: null },
                      { dataAberturaProposta: { gte: now } }
                    ]
                  },
                  {
                    AND: [
                      { dataEncerramentoProposta: null },
                      { dataAberturaProposta: null }
                    ]
                  }
                ]
              }
            : {}),
          ...(params.selectedUfs.length > 0 ? { uf: { in: params.selectedUfs } } : {}),
          ...(params.selectedModalityIds.length > 0
            ? { modalidadeId: { in: params.selectedModalityIds } }
            : {}),
          OR: [
            { dataPublicacaoPncp: { gte: daysBackStart } },
            { dataAberturaProposta: { gte: daysBackStart } },
            { dataEncerramentoProposta: { gte: daysBackStart } }
          ]
        }
      },
      select: {
        opportunityId: true
      },
      distinct: ["opportunityId"],
      take: params.limit
    });

    radarItemLogger.info("radar_item_catalog_search_results", {
      catalogCode: params.catalogCode,
      catalogType: params.catalogType,
      matchCount: matches.length
    });

    return matches.map((m) => m.opportunityId);
  } catch (error) {
    radarItemLogger.warn("radar_item_catalog_search_failed", {
      catalogCode: params.catalogCode,
      catalogType: params.catalogType,
      error
    });
    return [];
  }
}

export async function fetchRadarIndexByControlNumbers(
  controlNumbers: string[]
): Promise<Array<Prisma.RadarOpportunityIndexGetPayload<Record<string, never>>>> {
  if (controlNumbers.length === 0) {
    return [];
  }

  try {
    return await prisma.radarOpportunityIndex.findMany({
      where: {
        numeroControlePncp: { in: controlNumbers }
      }
    });
  } catch (error) {
    radarItemLogger.warn("radar_fetch_by_control_numbers_failed", {
      count: controlNumbers.length,
      error
    });
    return [];
  }
}

export async function searchRadarItemsByKeywords(params: {
  tokens: string[];
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  daysBack: number;
  limit: number;
}): Promise<string[]> {
  const filteredTokens = params.tokens.filter((t) => t.length >= 3);
  if (filteredTokens.length === 0) {
    return [];
  }

  const now = new Date();
  const daysBackStart = new Date(now);
  daysBackStart.setDate(daysBackStart.getDate() - params.daysBack);

  try {
    const descriptionConditions = filteredTokens.map((token) => ({
      normalizedDescription: { contains: token }
    }));

    const matches = await prisma.radarOpportunityItem.findMany({
      where: {
        AND: descriptionConditions,
        opportunity: {
          ...(params.somenteAbertas
            ? {
                OR: [
                  { dataEncerramentoProposta: { gte: now } },
                  {
                    AND: [
                      { dataEncerramentoProposta: null },
                      { dataAberturaProposta: { gte: now } }
                    ]
                  },
                  {
                    AND: [
                      { dataEncerramentoProposta: null },
                      { dataAberturaProposta: null }
                    ]
                  }
                ]
              }
            : {}),
          ...(params.selectedUfs.length > 0 ? { uf: { in: params.selectedUfs } } : {}),
          ...(params.selectedModalityIds.length > 0
            ? { modalidadeId: { in: params.selectedModalityIds } }
            : {}),
          OR: [
            { dataPublicacaoPncp: { gte: daysBackStart } },
            { dataAberturaProposta: { gte: daysBackStart } },
            { dataEncerramentoProposta: { gte: daysBackStart } }
          ]
        }
      },
      select: {
        opportunityId: true
      },
      distinct: ["opportunityId"],
      take: params.limit
    });

    radarItemLogger.info("radar_item_keyword_search_results", {
      tokens: filteredTokens,
      matchCount: matches.length
    });

    return matches.map((m) => m.opportunityId);
  } catch (error) {
    radarItemLogger.warn("radar_item_keyword_search_failed", {
      tokens: filteredTokens,
      error
    });
    return [];
  }
}

export function parseIntegerLike(value: string | number | null | undefined) {
  if (typeof value === "number") {
    if (!Number.isFinite(value)) return null;
    return Math.trunc(value);
  }
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized) return null;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return null;
  return Math.trunc(parsed);
}

export function parseNumberLike(value: string | number | null | undefined) {
  if (typeof value === "number") {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized) return null;
  const parsed = Number(normalized.replace(/\./g, "").replace(",", "."));
  if (!Number.isFinite(parsed)) return null;
  return parsed;
}
