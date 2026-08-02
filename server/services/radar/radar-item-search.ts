import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { extractBigrams } from "./radar-search-helpers";

const radarItemLogger = logger.child({ scope: "radar-item-search" });

export async function searchRadarItemsByCatalogCode(params: {
  catalogCode: string;
  catalogType: "CATMAT" | "CATSER";
  catalogDescription?: string;
  catalogTerms?: string[];
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  daysBack: number;
  limit: number;
}): Promise<string[]> {
  const codeField = params.catalogType === "CATMAT" ? "catmatCode" : "catserCode";
  const now = new Date();
  const daysBackStart = params.daysBack > 0 ? (() => { const d = new Date(now); d.setDate(d.getDate() - params.daysBack); return d; })() : null;

  const opportunityScope = buildOpportunityScopeFilter({
    somenteAbertas: params.somenteAbertas,
    selectedUfs: params.selectedUfs,
    selectedModalityIds: params.selectedModalityIds,
    daysBackStart,
    now
  });

  const allMatchedIds = new Set<string>();

  // 1. Busca por código exato (se o item tiver catmatCode/catserCode preenchido)
  try {
    const codeMatches = await prisma.radarOpportunityItem.findMany({
      where: {
        OR: [
          { [codeField]: params.catalogCode },
          { catalogCode: params.catalogCode },
          ...(params.catalogType === "CATMAT"
            ? [{ catmatCode: params.catalogCode }]
            : [{ catserCode: params.catalogCode }])
        ],
        opportunity: opportunityScope
      },
      select: { opportunityId: true },
      distinct: ["opportunityId"],
      take: params.limit
    });

    for (const m of codeMatches) {
      allMatchedIds.add(m.opportunityId);
    }
  } catch (error) {
    radarItemLogger.warn("radar_item_catalog_code_search_failed", {
      catalogCode: params.catalogCode,
      error
    });
  }

  // 2. Busca por palavras-chave da descrição do catálogo nos itens
  // Isso é o que realmente funciona na prática, porque os itens
  // raramente têm o campo de código preenchido
  if (allMatchedIds.size < params.limit) {
    const descriptionTokens = extractCatalogSearchTokens(
      params.catalogDescription,
      params.catalogTerms
    );

    if (descriptionTokens.length > 0) {
      const remainingLimit = params.limit - allMatchedIds.size;
      try {
        // Busca por bigrams primeiro (mais preciso)
        const bigrams = extractBigrams(descriptionTokens);
        const bigramMatches = bigrams.length > 0
          ? await prisma.radarOpportunityItem.findMany({
              where: {
                AND: bigrams.map((b) => ({ normalizedDescription: { contains: b } })),
                opportunity: opportunityScope,
                ...(allMatchedIds.size > 0
                  ? { opportunityId: { notIn: [...allMatchedIds] } }
                  : {})
              },
              select: { opportunityId: true },
              distinct: ["opportunityId"],
              take: remainingLimit
            })
          : [];

        for (const m of bigramMatches) {
          allMatchedIds.add(m.opportunityId);
        }

        // Depois busca por tokens individuais (AND)
        const tokenRemainingLimit = params.limit - allMatchedIds.size;
        if (tokenRemainingLimit > 0 && descriptionTokens.length >= 2) {
          // Usa os 2-3 termos mais relevantes (não stopwords) com AND
          const coreTokens = descriptionTokens.slice(0, 3);
          const tokenMatches = await prisma.radarOpportunityItem.findMany({
            where: {
              AND: coreTokens.map((t) => ({
                normalizedDescription: { contains: t }
              })),
              opportunity: opportunityScope,
              ...(allMatchedIds.size > 0
                ? { opportunityId: { notIn: [...allMatchedIds] } }
                : {})
            },
            select: { opportunityId: true },
            distinct: ["opportunityId"],
            take: tokenRemainingLimit
          });

          for (const m of tokenMatches) {
            allMatchedIds.add(m.opportunityId);
          }
        }

        // Se ainda poucos, tenta com apenas 1 token principal
        const singleTokenRemainingLimit = params.limit - allMatchedIds.size;
        if (singleTokenRemainingLimit > 0 && allMatchedIds.size < 5 && descriptionTokens.length >= 1) {
          const mainToken = descriptionTokens[0];
          const singleMatches = await prisma.radarOpportunityItem.findMany({
            where: {
              normalizedDescription: { contains: mainToken },
              opportunity: opportunityScope,
              ...(allMatchedIds.size > 0
                ? { opportunityId: { notIn: [...allMatchedIds] } }
                : {})
            },
            select: { opportunityId: true },
            distinct: ["opportunityId"],
            take: singleTokenRemainingLimit
          });

          for (const m of singleMatches) {
            allMatchedIds.add(m.opportunityId);
          }
        }
      } catch (error) {
        radarItemLogger.warn("radar_item_catalog_keyword_search_failed", {
          catalogCode: params.catalogCode,
          descriptionTokens,
          error
        });
      }
    }
  }

  radarItemLogger.info("radar_item_catalog_search_results", {
    catalogCode: params.catalogCode,
    catalogType: params.catalogType,
    matchCount: allMatchedIds.size
  });

  return [...allMatchedIds];
}

/**
 * Extrai tokens de busca relevantes da descrição do catálogo.
 * Remove stopwords e termos muito genéricos.
 */
function extractCatalogSearchTokens(
  description: string | null | undefined,
  equivalentTerms: string[] | null | undefined
): string[] {
  const stopwords = new Set([
    "de", "do", "da", "dos", "das", "em", "para", "por", "com", "sem",
    "sobre", "uma", "uns", "umas", "que", "ou", "nao", "tipo", "nome",
    "temporaria", "temporario", "cessao", "direitos", "aquisicao",
    "contratacao", "prestacao", "outros", "outras", "outro", "outra",
    "material", "materiais", "fornecimento", "execucao", "objeto",
    "servico", "servicos", "item", "itens"
  ]);

  const tokens = new Set<string>();

  // Extrai da descrição
  if (description) {
    const descTokens = description
      .toLowerCase()
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .split(/[\s,;\-\/\(\)]+/)
      .filter(t => t.length >= 4 && !stopwords.has(t));
    for (const t of descTokens) {
      tokens.add(t);
    }
  }

  // Adiciona termos equivalentes
  if (equivalentTerms) {
    for (const term of equivalentTerms) {
      const normalized = term
        .toLowerCase()
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .trim();
      if (normalized.length >= 4 && !stopwords.has(normalized)) {
        tokens.add(normalized);
      }
    }
  }

  return [...tokens].slice(0, 8);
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

export type RadarItemKeywordMatch = {
  opportunityId: string;
  matchedAsPhrase: boolean;
};

function buildOpportunityDateFilter(
  somenteAbertas: boolean,
  now: Date,
  daysBackStart: Date | null
) {
  return {
    ...(somenteAbertas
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
    ...(daysBackStart
      ? {
          OR: [
            { dataPublicacaoPncp: { gte: daysBackStart } },
            { dataAberturaProposta: { gte: daysBackStart } },
            { dataEncerramentoProposta: { gte: daysBackStart } }
          ]
        }
      : {})
  };
}

function buildOpportunityScopeFilter(params: {
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  daysBackStart: Date | null;
  now: Date;
}) {
  return {
    ...(params.selectedUfs.length > 0 ? { uf: { in: params.selectedUfs } } : {}),
    ...(params.selectedModalityIds.length > 0
      ? { modalidadeId: { in: params.selectedModalityIds } }
      : {}),
    ...buildOpportunityDateFilter(params.somenteAbertas, params.now, params.daysBackStart)
  };
}

export async function searchRadarItemsByKeywords(params: {
  tokens: string[];
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  daysBack: number;
  limit: number;
}): Promise<RadarItemKeywordMatch[]> {
  const filteredTokens = params.tokens.filter((t) => t.length >= 3);
  if (filteredTokens.length === 0) {
    return [];
  }

  const now = new Date();
  const daysBackStart = params.daysBack > 0 ? (() => { const d = new Date(now); d.setDate(d.getDate() - params.daysBack); return d; })() : null;

  // Phrase priority: bigram matches (adjacent tokens) rank above loose token AND.
  // "outorga de poco" → bigram "outorga poco" must match, not just any "outorga".
  const bigrams = extractBigrams(filteredTokens);
  const opportunityScope = buildOpportunityScopeFilter({
    somenteAbertas: params.somenteAbertas,
    selectedUfs: params.selectedUfs,
    selectedModalityIds: params.selectedModalityIds,
    daysBackStart,
    now
  });

  try {
    const phraseMatches =
      bigrams.length > 0
        ? await prisma.radarOpportunityItem.findMany({
            where: {
              AND: bigrams.map((b) => ({ normalizedDescription: { contains: b } })),
              opportunity: opportunityScope
            },
            select: { opportunityId: true },
            distinct: ["opportunityId"],
            take: params.limit
          })
        : [];

    const phraseIds = new Set(phraseMatches.map((m) => m.opportunityId));
    const remainingLimit = params.limit - phraseIds.size;

    const tokenMatches =
      remainingLimit > 0
        ? await prisma.radarOpportunityItem.findMany({
            where: {
              AND: filteredTokens.map((t) => ({
                normalizedDescription: { contains: t }
              })),
              opportunity: {
                ...opportunityScope,
                ...(phraseIds.size > 0 ? { id: { notIn: [...phraseIds] } } : {})
              }
            },
            select: { opportunityId: true },
            distinct: ["opportunityId"],
            take: remainingLimit
          })
        : [];

    radarItemLogger.info("radar_item_keyword_search_results", {
      tokens: filteredTokens,
      bigrams,
      phraseMatchCount: phraseMatches.length,
      tokenMatchCount: tokenMatches.length
    });

    return [
      ...phraseMatches.map(
        (m): RadarItemKeywordMatch => ({
          opportunityId: m.opportunityId,
          matchedAsPhrase: true
        })
      ),
      ...tokenMatches.map(
        (m): RadarItemKeywordMatch => ({
          opportunityId: m.opportunityId,
          matchedAsPhrase: false
        })
      )
    ];
  } catch (error) {
    radarItemLogger.warn("radar_item_keyword_search_failed", {
      tokens: filteredTokens,
      error
    });
    return [];
  }
}

/**
 * Backwards-compatible string[] wrapper. New callers should consume
 * {@link RadarItemKeywordMatch} to preserve phrase-match signal.
 */
export async function searchRadarItemsByKeywordsAsIds(
  params: Parameters<typeof searchRadarItemsByKeywords>[0]
): Promise<string[]> {
  const matches = await searchRadarItemsByKeywords(params);
  return matches.map((m) => m.opportunityId);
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
