/**
 * Coleta de estatísticas de oportunidades para páginas de SEO programático.
 *
 * Fonte: RadarOpportunityIndex (banco local). NÃO usa AI Lab.
 */

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

export interface SeoOpportunityStats {
  total: number;
  valorTotalEstimado: number;
  principaisOrgaos: string[];
  principaisModalidades: string[];
  ultimaAtualizacao: string;
}

const EMPTY_STATS: SeoOpportunityStats = {
  total: 0,
  valorTotalEstimado: 0,
  principaisOrgaos: [],
  principaisModalidades: [],
  ultimaAtualizacao: new Date().toISOString()
};

export async function getSeoOpportunityStats(input: {
  uf?: string;
  query?: string;
}): Promise<SeoOpportunityStats> {
  try {
    const where: any = {};
    if (input.uf) {
      where.uf = input.uf;
    }
    if (input.query) {
      where.queryTextNormalized = { contains: input.query.toLowerCase() };
    }

    const [total, aggs] = await Promise.all([
      prisma.radarOpportunityIndex.count({ where }),
      prisma.radarOpportunityIndex.aggregate({
        where,
        _sum: { valorTotalEstimado: true },
        _count: { _all: true }
      })
    ]);

    // Sample 100 rows to infer top orgs/modalities
    const samples = await prisma.radarOpportunityIndex.findMany({
      where,
      select: { agency: true, modalidadeNome: true },
      orderBy: { dataPublicacaoPncp: "desc" },
      take: 100
    });

    const orgCounts = new Map<string, number>();
    const modCounts = new Map<string, number>();
    for (const s of samples) {
      const org = (s.agency ?? "").trim();
      const mod = (s.modalidadeNome ?? "").trim();
      if (org) orgCounts.set(org, (orgCounts.get(org) ?? 0) + 1);
      if (mod) modCounts.set(mod, (modCounts.get(mod) ?? 0) + 1);
    }

    const sortByCount = (m: Map<string, number>) =>
      Array.from(m.entries())
        .sort((a, b) => b[1] - a[1])
        .slice(0, 5)
        .map(([k]) => k);

    return {
      total,
      valorTotalEstimado: Number(aggs._sum.valorTotalEstimado ?? 0),
      principaisOrgaos: sortByCount(orgCounts),
      principaisModalidades: sortByCount(modCounts),
      ultimaAtualizacao: new Date().toISOString()
    };
  } catch (error) {
    logger.warn("seo-opportunity-stats: falha ao buscar estatísticas", {
      error: error instanceof Error ? error.message : String(error)
    });
    return EMPTY_STATS;
  }
}
