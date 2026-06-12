/**
 * Radar AI Lab Sync
 *
 * Sync service that consumes the AI LAB Radar API instead of
 * calling PNCP directly. Replaces the direct scraping pipeline
 * with API-based data ingestion.
 */
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import {
  searchRadarOpportunities,
  searchRadarContracts,
  searchRadarPca,
  isCapabilityEnabled,
} from "@/server/integrations/ai-lab";
import type { RadarOpportunity } from "@/server/integrations/ai-lab";
import {
  normalizeAgencyName,
  normalizeSearchText,
} from "@/server/services/radar/opportunity-normalization";

const syncLogger = logger.child({ scope: "radar-ai-lab-sync" });

export interface AiLabSyncResult {
  opportunitiesFetched: number;
  opportunitiesSaved: number;
  contractsFetched: number;
  contractsSaved: number;
  pcaItemsFetched: number;
  pcaItemsSaved: number;
  errors: string[];
  executionMs: number;
}

export async function syncOpportunitiesFromAiLab(input?: {
  uf?: string;
  limit?: number;
}): Promise<{ fetched: number; saved: number }> {
  if (!isCapabilityEnabled("radar")) {
    syncLogger.info("Radar capability disabled. Skipping AI Lab opportunity sync.");
    return { fetched: 0, saved: 0 };
  }

  let fetched = 0;
  let saved = 0;

  try {
    const result = await searchRadarOpportunities({
      limit: input?.limit ?? 100,
      uf: input?.uf,
    });

    if (!result.editais?.length) return { fetched: 0, saved: 0 };

    fetched = result.editais.length;

    for (const edital of result.editais) {
      try {
        await upsertRadarOpportunityFromAiLab(edital);
        saved++;
      } catch (err) {
        if ((err as any)?.code === "P2002") continue;
        syncLogger.warn("Failed to upsert opportunity from AI Lab.", {
          id: edital.id,
          source: edital.source,
          error: (err as Error).message,
        });
      }
    }
  } catch (err) {
    syncLogger.error("AI Lab opportunity sync failed.", { error: (err as Error).message });
  }

  return { fetched, saved };
}

export async function syncContractsFromAiLab(input?: {
  cnpjOrgao?: string;
  limit?: number;
}): Promise<{ fetched: number; saved: number }> {
  if (!isCapabilityEnabled("radar")) {
    return { fetched: 0, saved: 0 };
  }

  let fetched = 0;
  let saved = 0;

  try {
    const result = await searchRadarContracts({
      limit: input?.limit ?? 50,
      cnpjOrgao: input?.cnpjOrgao,
    });

    if (!result.contracts?.length) return { fetched: 0, saved: 0 };

    fetched = result.contracts.length;

    for (const contract of result.contracts) {
      try {
        await upsertContractFromAiLab(contract);
        saved++;
      } catch (err) {
        if ((err as any)?.code === "P2002") continue;
        syncLogger.warn("Failed to upsert contract from AI Lab.", {
          id: contract.id,
          error: (err as Error).message,
        });
      }
    }
  } catch (err) {
    syncLogger.error("AI Lab contract sync failed.", { error: (err as Error).message });
  }

  return { fetched, saved };
}

export async function syncPcaFromAiLab(input?: {
  cnpjOrgao?: string;
  limit?: number;
}): Promise<{ fetched: number; saved: number }> {
  if (!isCapabilityEnabled("radar")) {
    return { fetched: 0, saved: 0 };
  }

  let fetched = 0;
  let saved = 0;

  try {
    const result = await searchRadarPca({
      limit: input?.limit ?? 50,
      cnpjOrgao: input?.cnpjOrgao,
    });

    if (!result.pcaItems?.length) return { fetched: 0, saved: 0 };

    fetched = result.pcaItems.length;

    for (const item of result.pcaItems) {
      try {
        await upsertPcaItemFromAiLab(item);
        saved++;
      } catch (err) {
        if ((err as any)?.code === "P2002") continue;
        syncLogger.warn("Failed to upsert PCA item from AI Lab.", {
          id: item.id,
          error: (err as Error).message,
        });
      }
    }
  } catch (err) {
    syncLogger.error("AI Lab PCA sync failed.", { error: (err as Error).message });
  }

  return { fetched, saved };
}

export async function fullRadarSyncFromAiLab(): Promise<AiLabSyncResult> {
  const startTime = Date.now();
  const errors: string[] = [];

  let opportunitiesFetched = 0;
  let opportunitiesSaved = 0;
  let contractsFetched = 0;
  let contractsSaved = 0;
  let pcaItemsFetched = 0;
  let pcaItemsSaved = 0;

  try {
    const oppResult = await syncOpportunitiesFromAiLab({ limit: 500 });
    opportunitiesFetched = oppResult.fetched;
    opportunitiesSaved = oppResult.saved;
  } catch (err) {
    errors.push(`Opportunities: ${(err as Error).message}`);
  }

  try {
    const contractResult = await syncContractsFromAiLab({ limit: 100 });
    contractsFetched = contractResult.fetched;
    contractsSaved = contractResult.saved;
  } catch (err) {
    errors.push(`Contracts: ${(err as Error).message}`);
  }

  try {
    const pcaResult = await syncPcaFromAiLab({ limit: 100 });
    pcaItemsFetched = pcaResult.fetched;
    pcaItemsSaved = pcaResult.saved;
  } catch (err) {
    errors.push(`PCA: ${(err as Error).message}`);
  }

  syncLogger.info("AI Lab radar sync completed.", {
    opportunitiesFetched, opportunitiesSaved,
    contractsFetched, contractsSaved,
    pcaItemsFetched, pcaItemsSaved,
    errors: errors.length,
    executionMs: Date.now() - startTime,
  });

  return {
    opportunitiesFetched, opportunitiesSaved,
    contractsFetched, contractsSaved,
    pcaItemsFetched, pcaItemsSaved,
    errors,
    executionMs: Date.now() - startTime,
  };
}

// ─── Persistence Helpers ─────────────────────────────────────────────────────

async function upsertRadarOpportunityFromAiLab(edital: RadarOpportunity) {
  const pncpId = edital.numeroControlePNCP ?? `ai-lab:${edital.id}`;
  const agencyNormalized = normalizeAgencyName(edital.razaoSocialOrgao ?? "");
  const queryText = normalizeSearchText(edital.objetoCompra ?? "");

  await prisma.radarOpportunityIndex.upsert({
    where: { numeroControlePncp: pncpId },
    create: {
      numeroControlePncp: pncpId,
      source: (edital.source as any) || "PNCP",
      cnpj: edital.cnpjOrgao ?? null,
      agency: edital.razaoSocialOrgao ?? null,
      agencyNormalized,
      uf: edital.uf ?? "DF",
      city: edital.municipio ?? null,
      modalidadeNome: edital.modalidade ?? null,
      valorTotalEstimado: edital.valorEstimado ?? null,
      dataPublicacaoPncp: edital.dataPublicacao
        ? new Date(edital.dataPublicacao)
        : null,
      dataAberturaProposta: edital.dataAberturaProposta
        ? new Date(edital.dataAberturaProposta)
        : null,
      linkSistemaOrigem: edital.linkSistemaOrigem ?? null,
      objetoCompra: edital.objetoCompra?.slice(0, 1000) ?? null,
      queryTextNormalized: queryText?.slice(0, 2600) ?? null,
      sourceKind: "ai-lab-radar",
      sourceCapturedAt: new Date(),
      processingStage: "BASIC",
    },
    update: {
      objetoCompra: edital.objetoCompra?.slice(0, 1000) ?? undefined,
      queryTextNormalized: queryText?.slice(0, 2600) ?? undefined,
      valorTotalEstimado: edital.valorEstimado ?? undefined,
      sourceCapturedAt: new Date(),
    },
  });
}

async function upsertContractFromAiLab(contract: {
  id: string;
  numeroControlePNCP: string;
  numeroContrato: string;
  cnpjOrgao: string;
  razaoSocialOrgao: string;
  cnpjFornecedor: string;
  razaoSocialFornecedor: string;
  objetoContrato: string;
  valorGlobal: number;
  dataAssinatura: string;
  dataFimVigencia: string;
  uf: string;
}) {
  const pncpId = contract.numeroControlePNCP || `contract:${contract.id}`;
  const queryText = normalizeSearchText(contract.objetoContrato ?? "");

  await prisma.radarOpportunityIndex.upsert({
    where: { numeroControlePncp: pncpId },
    create: {
      numeroControlePncp: pncpId,
      source: "PNCP",
      cnpj: contract.cnpjOrgao ?? null,
      agency: contract.razaoSocialOrgao ?? null,
      agencyNormalized: normalizeAgencyName(contract.razaoSocialOrgao ?? ""),
      uf: contract.uf ?? "DF",
      objetoCompra: contract.objetoContrato?.slice(0, 1000) ?? null,
      queryTextNormalized: queryText?.slice(0, 2600) ?? null,
      valorTotalEstimado: contract.valorGlobal ?? null,
      dataPublicacaoPncp: contract.dataAssinatura
        ? new Date(contract.dataAssinatura)
        : null,
      sourceKind: "ai-lab-contract",
      sourceCapturedAt: new Date(),
      processingStage: "BASIC",
    },
    update: {
      objetoCompra: contract.objetoContrato?.slice(0, 1000) ?? undefined,
      queryTextNormalized: queryText?.slice(0, 2600) ?? undefined,
      valorTotalEstimado: contract.valorGlobal ?? undefined,
      sourceCapturedAt: new Date(),
    },
  });
}

async function upsertPcaItemFromAiLab(item: {
  id: string;
  codigoItemPca: string;
  cnpjOrgao: string;
  razaoSocialOrgao: string;
  anoElaboracao: number;
  descricaoItem: string;
  quantidadeEstimada: number;
  valorEstimado: number;
  dataEstimadaCompra: string | null;
  uf: string;
}) {
  const pncpId = `pca:${item.codigoItemPca}`;
  const queryText = normalizeSearchText(item.descricaoItem ?? "");

  await prisma.radarOpportunityIndex.upsert({
    where: { numeroControlePncp: pncpId },
    create: {
      numeroControlePncp: pncpId,
      source: "PNCP",
      cnpj: item.cnpjOrgao ?? null,
      agency: item.razaoSocialOrgao ?? null,
      agencyNormalized: normalizeAgencyName(item.razaoSocialOrgao ?? ""),
      uf: item.uf ?? "DF",
      objetoCompra: item.descricaoItem?.slice(0, 1000) ?? null,
      queryTextNormalized: queryText?.slice(0, 2600) ?? null,
      valorTotalEstimado: item.valorEstimado ?? null,
      dataPublicacaoPncp: item.dataEstimadaCompra
        ? new Date(item.dataEstimadaCompra)
        : null,
      sourceKind: "ai-lab-pca",
      sourceCapturedAt: new Date(),
      processingStage: "BASIC",
    },
    update: {
      objetoCompra: item.descricaoItem?.slice(0, 1000) ?? undefined,
      queryTextNormalized: queryText?.slice(0, 2600) ?? undefined,
      valorTotalEstimado: item.valorEstimado ?? undefined,
      sourceCapturedAt: new Date(),
    },
  });
}
