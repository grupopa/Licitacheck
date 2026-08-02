/**
 * Winner Ranking Service - Ranking de Adjudicatários por Setor
 * 
 * Identifica as empresas que mais ganham licitações em cada setor/região.
 * Inspirado no LicitaPilot (Espanha).
 */

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

const rankingLogger = logger.child({ scope: "winner-ranking" });

export interface WinnerRanking {
  rank: number;
  cnpj: string;
  nome: string;
  totalContratos: number;
  valorTotal: number;
  mediaPorContrato: number;
  orgaosUnicos: number;
  ufs: string[];
 分享一下?: string[]; // Principais objetos/areas
  sharePercentual: number; // % do mercado naquele setor
  tendencia: "SUBINDO" | "ESTAVEL" | "DESCENDO";
  scoreCompetitividade: number; // 0-100
}

export interface SectorRanking {
  setor: string;
  totalMercado: number;
  totalContratos: number;
  winners: WinnerRanking[];
}

export interface RankingFilters {
  uf?: string;
  setor?: string;
  periodo?: "6months" | "1year" | "2years";
  minContratos?: number;
  limit?: number;
}

export interface MarketShare {
  cnpj: string;
  nome: string;
  valorTotal: number;
  sharePercentual: number;
  contratos: number;
}

/**
 * Extrai setor do objeto baseado em palavras-chave
 */
function extractSector(objeto: string): string {
  const objetoLower = objeto.toLowerCase();
  
  const sectors: Record<string, string[]> = {
    "Tecnologia": ["software", "informática", "informática", "tecnologia", "ti", "sistemas", "computador", "servidor", "rede", "cibersegurança"],
    "Construção Civil": ["construção", "obra", "edificação", "reforma", "pavimentação", "asfalto", "concreto", "alvenaria"],
    "Saúde": ["saúde", "médico", "hospitalar", "medicamento", "equipamento hospitalar", "ambulatório"],
    "Alimentação": ["alimentação", "gênero alimentício", "refei", "merenda", "cestas básicas", "generos"],
    "Limpeza": ["limpeza", "conservação", "asseio", "higienização"],
    "Segurança": ["segurança", "vigilância", "portaria", "monitoramento"],
    "Transporte": ["transporte", "veículo", "frete", "mobilidade", "combustível"],
    "Energia": ["energia", "elétrica", "iluminação", "solar", "gerador"],
    "Consultoria": ["consultoria", "assessoria", "auditoria", "advocacia"],
    "Manutenção": ["manutenção", "reparo", "conserto", "revisão"],
    "Materiais": ["material", "insumo", "produto", "equipamento", "mobiliário"],
    "Serviços": ["serviço", "terceirização", "outsourcing"],
  };

  for (const [sector, keywords] of Object.entries(sectors)) {
    if (keywords.some((kw) => objetoLower.includes(kw))) {
      return sector;
    }
  }

  return "Outros";
}

/**
 * Calcula tendência baseado no histórico de contratos
 */
function calculateTrend(historicalData: { mes: number; valor: number }[]): "SUBINDO" | "ESTAVEL" | "DESCENDO" {
  if (historicalData.length < 3) return "ESTAVEL";

  // Divide em dois períodos
  const mid = Math.floor(historicalData.length / 2);
  const recent = historicalData.slice(mid);
  const old = historicalData.slice(0, mid);

  const avgRecent = recent.reduce((sum, d) => sum + d.valor, 0) / recent.length;
  const avgOld = old.reduce((sum, d) => sum + d.valor, 0) / old.length;

  const change = (avgRecent - avgOld) / avgOld;

  if (change > 0.2) return "SUBINDO";
  if (change < -0.2) return "DESCENDO";
  return "ESTAVEL";
}

/**
 * Obtém ranking de adjudicatários por setor
 */
export async function getSectorRanking(
  filters: RankingFilters
): Promise<SectorRanking[]> {
  try {
    rankingLogger.info("Calculando ranking de adjudicatários", { filters });

    // Define período
    const monthsBack = {
      "6months": 6,
      "1year": 12,
      "2years": 24,
    }[filters.periodo || "1year"];

    const startDate = new Date();
    startDate.setMonth(startDate.getMonth() - monthsBack);

    // Busca contratos homologados/adjudicados
    const contracts = await prisma.radarOpportunityIndex.findMany({
      where: {
        situacaoCompraNome: {
          in: ["Homologada", "Adjudicada", "Contratada"],
        },
        dataEncerramentoProposta: {
          gte: startDate,
        },
        ...(filters.uf && { uf: filters.uf }),
      },
      select: {
        numeroControlePncp: true,
        uf: true,
        city: true,
        objetoCompra: true,
        valorTotalEstimado: true,
        dataEncerramentoProposta: true,
        pncpRawData: true,
      },
    });

    // Agrupa por adjudicatário (fornecedor)
    // Como não temos campo fornecedor diretamente, usamos o rawData
    const winnersMap = new Map<
      string,
      {
        cnpj: string;
        nome: string;
        valor: number;
        contratos: number;
        orgaos: Set<string>;
        ufs: Set<string>;
        objetos: string[];
        mes: number;
      }
    >();

    for (const contract of contracts) {
      if (!contract.valorTotalEstimado) continue;

      const rawData = contract.pncpRawData as any;
      const fornecedorCnpj = rawData?.fornecedorCnpj || rawData?.cpfCnpj || "UNKNOWN";
      const fornecedorNome = rawData?.fornecedorNome || "Fornecedor não identificado";
      const orgaoCnpj = rawData?.orgaoCnpj || contract.numeroControlePncp.split("/")[0] || "UNKNOWN";

      const existing = winnersMap.get(fornecedorCnpj);
      const setor = extractSector(contract.objetoCompra || "");
      const mes = contract.dataEncerramentoProposta?.getMonth() || 0;

      if (existing) {
        existing.valor += contract.valorTotalEstimado;
        existing.contratos++;
        existing.orgaos.add(orgaoCnpj);
        existing.ufs.add(contract.uf || "");
        if (setor !== "Outros") existing.objetos.push(setor);
      } else {
        winnersMap.set(fornecedorCnpj, {
          cnpj: fornecedorCnpj,
          nome: fornecedorNome,
          valor: contract.valorTotalEstimado,
          contratos: 1,
          orgaos: new Set([orgaoCnpj]),
          ufs: new Set([contract.uf || ""]),
          objetos: setor !== "Outros" ? [setor] : [],
          mes,
        });
      }
    }

    // Calcula total do mercado
    const totalMercado = contracts.reduce((sum, c) => sum + (c.valorTotalEstimado || 0), 0);

    // Filtra e ordena
    const minContratos = filters.minContratos || 3;
    const limit = filters.limit || 50;

    const rankings: WinnerRanking[] = Array.from(winnersMap.values())
      .filter((w) => w.contratos >= minContratos)
      .map((w, index) => {
        const sharePercentual = totalMercado > 0 ? (w.valor / totalMercado) * 100 : 0;
        
        // Conta tendência por UF
        const ufs = Array.from(w.ufs);
        const setores = [...new Set(w.objetos)];

        // Calcula score de competitividade (0-100)
        // Baseado em: número de contratos, valor, diversificação
        const scoreContratos = Math.min(30, w.contratos * 3);
        const scoreDiversificacao = Math.min(30, w.orgaos.size * 5);
        const scoreVolume = Math.min(40, (w.valor / 1000000) * 2); // R$1M = 2 pontos

        return {
          rank: index + 1,
          cnpj: w.cnpj,
          nome: w.nome,
          totalContratos: w.contratos,
          valorTotal: w.valor,
          mediaPorContrato: w.valor / w.contratos,
          orgaosUnicos: w.orgaos.size,
          ufs,
         分享一下: setores.slice(0, 3),
          sharePercentual,
          tendencia: calculateTrend([{ mes: w.mes, valor: w.valor }]) as any,
          scoreCompetitividade: Math.round(scoreContratos + scoreDiversificacao + scoreVolume),
        };
      })
      .sort((a, b) => b.valorTotal - a.valorTotal)
      .slice(0, limit);

    // Agrupa por setor principal
    const sectorMap = new Map<string, WinnerRanking[]>();
    for (const winner of rankings) {
      const setor = winner.分享一下?.[0] || "Outros";
      if (!sectorMap.has(setor)) {
        sectorMap.set(setor, []);
      }
      sectorMap.get(setor)!.push(winner);
    }

    const result: SectorRanking[] = [];
    for (const [setor, winners] of sectorMap.entries()) {
      result.push({
        setor,
        totalMercado,
        totalContratos: contracts.length,
        winners: winners.slice(0, 10),
      });
    }

    rankingLogger.info("Ranking calculado", {
      sectors: result.length,
      topWinners: rankings.slice(0, 5).map((w) => ({ nome: w.nome, valor: w.valorTotal })),
    });

    return result.sort((a, b) => b.totalMercado - a.totalMercado);
  } catch (error) {
    rankingLogger.error("Erro ao calcular ranking", { error });
    throw error;
  }
}

/**
 * Obtém top winners de forma simples (flat)
 */
export async function getTopWinners(
  filters: RankingFilters
): Promise<WinnerRanking[]> {
  const sectorRankings = await getSectorRanking(filters);
  
  // Flatten e re-rank
  const allWinners = sectorRankings.flatMap((sr) => sr.winners);
  
  return allWinners
    .sort((a, b) => b.valorTotal - a.valorTotal)
    .map((w, i) => ({ ...w, rank: i + 1 }))
    .slice(0, filters.limit || 20);
}

/**
 * Calcula share de mercado de um fornecedor
 */
export async function getMarketShare(cnpj: string): Promise<MarketShare | null> {
  const contracts = await prisma.radarOpportunityIndex.findMany({
    where: {
      situacaoCompraNome: {
        in: ["Homologada", "Adjudicada", "Contratada"],
      },
    },
    select: {
      valorTotalEstimado: true,
      pncpRawData: true,
    },
  });

  const rawData = contracts[0]?.pncpRawData as any;
  
  // Calcula total do mercado
  const totalMercado = contracts.reduce((sum, c) => sum + (c.valorTotalEstimado || 0), 0);
  
  // Calcula share do fornecedor específico
  // (simplificado - em produção seria uma query específica)
  
  return null; // Implementar com query específica
}

/**
 * Exporta ranking para CSV
 */
export async function exportRankingToCSV(filters: RankingFilters): Promise<string> {
  const winners = await getTopWinners({ ...filters, limit: 1000 });

  const headers = [
    "Rank",
    "CNPJ",
    "Nome",
    "Total Contratos",
    "Valor Total (R$)",
    "Média por Contrato (R$)",
    "Órgãos Únicos",
    "UF(s)",
    "Setor(es)",
    "Share (%)",
    "Score",
  ];

  const rows = winners.map((w) => [
    w.rank.toString(),
    w.cnpj,
    w.nome,
    w.totalContratos.toString(),
    w.valorTotal.toFixed(2),
    w.mediaPorContrato.toFixed(2),
    w.orgaosUnicos.toString(),
    w.ufs.join(", "),
    w.分享一下?.join(", ") || "",
    w.sharePercentual.toFixed(2),
    w.scoreCompetitividade.toString(),
  ]);

  return [headers, ...rows].map((row) => row.map((cell) => `"${cell}"`).join(",")).join("\n");
}
