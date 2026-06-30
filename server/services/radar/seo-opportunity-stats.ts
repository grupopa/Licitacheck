/**
 * Coleta de estatísticas de oportunidades para páginas de SEO programático.
 *
 * Todas as funções aqui são "safe": se o AI Lab falhar ou a API key não
 * estiver configurada, retornam zeros em vez de lançar erro. Isso é
 * essencial porque as páginas de SEO usam ISR e não podem quebrar o build
 * nem o render quando a fonte de dados está indisponível.
 */

import { searchRadarOpportunities } from "@/server/integrations/ai-lab";
import { logger } from "@/server/logging/logger";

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

function topByFrequency(values: Array<string | null | undefined>, limit: number): string[] {
  const counts = new Map<string, number>();
  for (const raw of values) {
    const value = (raw ?? "").trim();
    if (!value) continue;
    counts.set(value, (counts.get(value) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, limit)
    .map(([value]) => value);
}

/**
 * Busca estatísticas agregadas para um conjunto de filtros (UF e/ou query de setor).
 * Nunca lança — em caso de falha, retorna EMPTY_STATS e loga um warning.
 */
export async function getSeoOpportunityStats(input: {
  uf?: string;
  query?: string;
}): Promise<SeoOpportunityStats> {
  try {
    // Amostra de 100 itens basta para inferir órgãos/modalidades principais;
    // `total` vem do agregado da API, não do tamanho da amostra.
    const result = await searchRadarOpportunities({
      uf: input.uf,
      query: input.query,
      limit: 100,
      offset: 0
    });

    const editais = result.editais ?? [];
    const valorTotalEstimado = editais.reduce(
      (sum, item) => sum + (item.valorTotalEstimado ?? 0),
      0
    );

    return {
      total: result.total ?? editais.length,
      valorTotalEstimado,
      principaisOrgaos: topByFrequency(
        editais.map((item) => item.orgao),
        5
      ),
      principaisModalidades: topByFrequency(
        editais.map((item) => item.modalidade),
        5
      ),
      ultimaAtualizacao: new Date().toISOString()
    };
  } catch (error) {
    logger.warn("seo-opportunity-stats: falha ao buscar estatísticas, retornando vazio", {
      uf: input.uf,
      query: input.query,
      error: error instanceof Error ? error.message : String(error)
    });
    return { ...EMPTY_STATS, ultimaAtualizacao: new Date().toISOString() };
  }
}
