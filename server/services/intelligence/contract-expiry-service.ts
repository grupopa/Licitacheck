/**
 * Contract Expiry Service - Radar de Vencimentos ("Foso de Contratos")
 * 
 * Identifica contratos próximos do vencimento para oportunidades de renovação.
 * Inspirado no LicitaPilot (Espanha).
 */

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

const expiryLogger = logger.child({ scope: "contract-expiry" });

export interface ExpiringContract {
  numeroControlePncp: string;
  cnpjOrgao: string;
  nomeOrgao: string;
  uf: string;
  municipio?: string;
  objeto: string;
  valorContrato: number;
  dataInicioVigencia: Date;
  dataFimVigencia: Date;
  diasParaVencer: number;
  fornecedorAtual?: {
    cnpj: string;
    nome: string;
  };
  categoriaRisco: "CRITICO" | "ATENCAO" | "PLANEJAMENTO";
  probabilidadeRenovacao: number; // 0-100
  motivoRisco?: string;
}

export interface ExpiryFilters {
  uf?: string;
  cnpjOrgao?: string;
  sector?: string; // palavras-chave no objeto
  minValue?: number;
  maxValue?: number;
  daysAhead?: number; // default: 180 dias
  riskCategory?: "CRITICO" | "ATENCAO" | "PLANEJAMENTO";
  limit?: number;
  offset?: number;
}

export interface ExpiryStats {
  total: number;
  criticos: number; // < 30 dias
  atencao: number;  // 30-90 dias
  planejamento: number; // 90-180 dias
  valorTotal: number;
  mediaValor: number;
  ufMaisAfetada: string;
  setorMaisAfetado: string;
}

/**
 * Lista contratos próximos do vencimento
 */
export async function getExpiringContracts(
  filters: ExpiryFilters
): Promise<{ contracts: ExpiringContract[]; total: number; stats: ExpiryStats }> {
  const daysAhead = filters.daysAhead || 180;
  const limit = filters.limit || 50;
  const offset = filters.offset || 0;

  try {
    expiryLogger.info("Buscando contratos próximos do vencimento", { filters });

    const now = new Date();
    const futureDate = new Date();
    futureDate.setDate(now.getDate() + daysAhead);

    // Monta query - usando pncpProposalEndAt como proxy para data de vencimento
    const where: any = {
      pncpProposalEndAt: {
        gte: now,
        lte: futureDate,
      },
    };

    if (filters.uf) {
      where.uf = filters.uf;
    }

    if (filters.cnpjOrgao) {
      where.cnpjOrgao = filters.cnpjOrgao;
    }

    if (filters.sector) {
      where.objeto = {
        contains: filters.sector,
        mode: "insensitive",
      };
    }

    if (filters.minValue || filters.maxValue) {
      where.valorContrato = {};
      if (filters.minValue) where.valorContrato.gte = filters.minValue;
      if (filters.maxValue) where.valorContrato.lte = filters.maxValue;
    }

    // Busca contratos (assumindo que temos model Contract ou similar)
    // Como não temos model específico, vamos buscar em RadarOpportunityIndex
    // que tem informações de contratos homologados
    
    const opportunities = await prisma.radarOpportunityIndex.findMany({
      where: {
        ...where,
        situacaoCompraNome: {
          in: ["Homologada", "Adjudicada", "Contratada"],
        },
      },
      orderBy: {
        pncpProposalEndAt: "asc",
      },
      take: limit,
      skip: offset,
      select: {
        numeroControlePncp: true,
        cnpj: true,
        agency: true,
        uf: true,
        city: true,
        objetoCompra: true,
        valorTotalEstimado: true,
        dataAberturaProposta: true,
        dataEncerramentoProposta: true,
        pncpRawData: true,
      },
    });

    const total = await prisma.radarOpportunityIndex.count({ where });

    // Transforma em ExpiringContract
    const contracts: ExpiringContract[] = opportunities.map((opp) => {
      const dataFim = opp.dataEncerramentoProposta || new Date();
      const diasParaVencer = Math.floor(
        (dataFim.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
      );

      let categoriaRisco: "CRITICO" | "ATENCAO" | "PLANEJAMENTO";
      if (diasParaVencer <= 30) categoriaRisco = "CRITICO";
      else if (diasParaVencer <= 90) categoriaRisco = "ATENCAO";
      else categoriaRisco = "PLANEJAMENTO";

      // Calcula probabilidade de renovação baseado em histórico
      const probabilidadeRenovacao = calculateRenewalProbability({
        diasParaVencer,
        valorContrato: opp.valorTotalEstimado || 0,
        objeto: opp.objetoCompra || "",
      });

      return {
        numeroControlePncp: opp.numeroControlePncp,
        cnpjOrgao: opp.cnpj || "",
        nomeOrgao: opp.agency || "",
        uf: opp.uf || "",
        municipio: opp.city || undefined,
        objeto: opp.objetoCompra || "",
        valorContrato: opp.valorTotalEstimado || 0,
        dataInicioVigencia: opp.dataAberturaProposta || new Date(),
        dataFimVigencia: dataFim,
        diasParaVencer,
        categoriaRisco,
        probabilidadeRenovacao,
        motivoRisco: getRiskReason(diasParaVencer, categoriaRisco),
      };
    });

    // Filtra por categoria de risco se especificado
    const filteredContracts = filters.riskCategory
      ? contracts.filter((c) => c.categoriaRisco === filters.riskCategory)
      : contracts;

    // Calcula estatísticas
    const stats = calculateStats(contracts);

    expiryLogger.info("Contratos encontrados", {
      total,
      returned: filteredContracts.length,
      stats,
    });

    return {
      contracts: filteredContracts,
      total,
      stats,
    };
  } catch (error) {
    expiryLogger.error("Erro ao buscar contratos vencendo", { error });
    throw error;
  }
}

/**
 * Calcula probabilidade de renovação do contrato
 */
function calculateRenewalProbability(params: {
  diasParaVencer: number;
  valorContrato: number;
  objeto: string;
}): number {
  let probability = 50; // baseline

  // Contratos próximos do vencimento têm maior chance
  if (params.diasParaVencer < 30) probability += 30;
  else if (params.diasParaVencer < 60) probability += 20;
  else if (params.diasParaVencer < 90) probability += 10;

  // Contratos de alto valor tendem a renovar
  if (params.valorContrato > 1_000_000) probability += 15;
  else if (params.valorContrato > 500_000) probability += 10;
  else if (params.valorContrato > 100_000) probability += 5;

  // Serviços essenciais têm alta probabilidade
  const essentialServices = [
    "limpeza",
    "segurança",
    "vigilância",
    "alimentação",
    "transporte",
    "manutenção",
    "energia",
    "água",
    "telefonia",
    "internet",
  ];

  const objetoLower = params.objeto.toLowerCase();
  if (essentialServices.some((s) => objetoLower.includes(s))) {
    probability += 20;
  }

  return Math.min(100, Math.max(0, probability));
}

/**
 * Retorna motivo do risco
 */
function getRiskReason(diasParaVencer: number, categoria: string): string | undefined {
  if (categoria === "CRITICO") {
    return `Vencimento iminente em ${diasParaVencer} dias. Órgão precisa iniciar processo de renovação urgente.`;
  }
  if (categoria === "ATENCAO") {
    return `Vencimento em ${diasParaVencer} dias. Janela ideal para contato comercial.`;
  }
  return undefined;
}

/**
 * Calcula estatísticas gerais
 */
function calculateStats(contracts: ExpiringContract[]): ExpiryStats {
  const criticos = contracts.filter((c) => c.categoriaRisco === "CRITICO").length;
  const atencao = contracts.filter((c) => c.categoriaRisco === "ATENCAO").length;
  const planejamento = contracts.filter((c) => c.categoriaRisco === "PLANEJAMENTO").length;

  const valorTotal = contracts.reduce((sum, c) => sum + c.valorContrato, 0);
  const mediaValor = contracts.length > 0 ? valorTotal / contracts.length : 0;

  // UF mais afetada
  const ufCounts = contracts.reduce((acc, c) => {
    acc[c.uf] = (acc[c.uf] || 0) + 1;
    return acc;
  }, {} as Record<string, number>);

  const ufMaisAfetada = Object.entries(ufCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "N/A";

  // Setor mais afetado (palavras-chave mais comuns)
  const palavrasChave = [
    "limpeza",
    "segurança",
    "alimentação",
    "transporte",
    "ti",
    "infraestrutura",
    "saúde",
    "educação",
  ];
  const setorCounts = palavrasChave.reduce((acc, palavra) => {
    acc[palavra] = contracts.filter((c) =>
      c.objeto.toLowerCase().includes(palavra)
    ).length;
    return acc;
  }, {} as Record<string, number>);

  const setorMaisAfetado = Object.entries(setorCounts).sort((a, b) => b[1] - a[1])[0]?.[0] || "N/A";

  return {
    total: contracts.length,
    criticos,
    atencao,
    planejamento,
    valorTotal,
    mediaValor,
    ufMaisAfetada,
    setorMaisAfetado,
  };
}

/**
 * Exporta contratos para CSV
 */
export async function exportExpiringContractsToCSV(filters: ExpiryFilters): Promise<string> {
  const { contracts } = await getExpiringContracts({ ...filters, limit: 1000 });

  const headers = [
    "Número Controle PNCP",
    "Órgão",
    "UF",
    "Município",
    "Objeto",
    "Valor (R$)",
    "Data Fim Vigência",
    "Dias para Vencer",
    "Categoria Risco",
    "Probabilidade Renovação (%)",
    "Fornecedor Atual",
  ];

  const rows = contracts.map((c) => [
    c.numeroControlePncp,
    c.nomeOrgao,
    c.uf,
    c.municipio || "",
    c.objeto,
    c.valorContrato.toFixed(2),
    c.dataFimVigencia.toISOString().split("T")[0],
    c.diasParaVencer.toString(),
    c.categoriaRisco,
    c.probabilidadeRenovacao.toString(),
    c.fornecedorAtual?.nome || "N/A",
  ]);

  const csv = [headers, ...rows].map((row) => row.map((cell) => `"${cell}"`).join(",")).join("\n");

  return csv;
}
