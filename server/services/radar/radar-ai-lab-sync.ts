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
import { derivePortalNameFromUrl } from "@/server/services/radar/opportunity-portal";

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

export async function fullRadarSyncFromAiLab(input?: {
  limit?: number;
}): Promise<AiLabSyncResult> {
  const startTime = Date.now();
  const errors: string[] = [];
  // Default: 500 for full sync, 200 for incremental (override via input.limit)
  const oppLimit = input?.limit ?? 500;
  const contractLimit = input?.limit ? Math.floor(input.limit / 5) : 100;
  const pcaLimit = input?.limit ? Math.floor(input.limit / 5) : 100;

  let opportunitiesFetched = 0;
  let opportunitiesSaved = 0;
  let contractsFetched = 0;
  let contractsSaved = 0;
  let pcaItemsFetched = 0;
  let pcaItemsSaved = 0;

  try {
    const oppResult = await syncOpportunitiesFromAiLab({ limit: oppLimit });
    opportunitiesFetched = oppResult.fetched;
    opportunitiesSaved = oppResult.saved;
  } catch (err) {
    errors.push(`Opportunities: ${(err as Error).message}`);
  }

  try {
    const contractResult = await syncContractsFromAiLab({ limit: contractLimit });
    contractsFetched = contractResult.fetched;
    contractsSaved = contractResult.saved;
  } catch (err) {
    errors.push(`Contracts: ${(err as Error).message}`);
  }

  try {
    const pcaResult = await syncPcaFromAiLab({ limit: pcaLimit });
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
    oppLimit, contractLimit, pcaLimit,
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

export async function upsertRadarOpportunityFromAiLab(edital: RadarOpportunity) {
  const pncpId = edital.numeroControlePNCP ?? `ai-lab:${edital.id}`;
  const agencyName = edital.orgao ?? null;
  const agencyNormalized = normalizeAgencyName(agencyName ?? "");

  // Try to extract CNPJ from rawData if available
  let cnpj: string | null = null;
  if (edital.cnpj) {
    cnpj = edital.cnpj;
  } else if (edital.rawData && typeof edital.rawData === 'object') {
    const rawData = edital.rawData as Record<string, unknown>;
    const orgaoEntidade = rawData.orgaoEntidade as Record<string, unknown> | undefined;
    if (orgaoEntidade?.cnpj) {
      cnpj = String(orgaoEntidade.cnpj);
    }
  }

  // Use linkProcesso or linkSistemaOrigem
  const sourceUrl = edital.linkProcesso ?? edital.linkSistemaOrigem ?? null;
  const queryText = normalizeSearchText(edital.objeto ?? "");
  const portalName = derivePortalNameFromUrl(sourceUrl);

  await prisma.radarOpportunityIndex.upsert({
    where: { numeroControlePncp: pncpId },
    create: {
      numeroControlePncp: pncpId,
      source: (edital.source as any) || "PNCP",
      cnpj,
      agency: agencyName,
      agencyNormalized,
      uf: edital.uf ?? "DF",
      city: edital.municipio ?? null,
      modalidadeNome: edital.modalidade ?? null,
      valorTotalEstimado: edital.valorTotalEstimado ?? null,
      dataPublicacaoPncp: edital.dataPublicacao
        ? new Date(edital.dataPublicacao)
        : null,
      dataAberturaProposta: edital.dataAberturaProposta
        ? new Date(edital.dataAberturaProposta)
        : null,
      linkSistemaOrigem: sourceUrl,
      externalPortalName: portalName,
      portalSourceName: portalName,
      objetoCompra: edital.objeto?.slice(0, 1000) ?? null,
      queryTextNormalized: queryText?.slice(0, 2600) ?? null,
      sourceKind: "ai-lab-radar",
      sourceCapturedAt: new Date(),
      processingStage: "BASIC",
    },
    update: {
      objetoCompra: edital.objeto?.slice(0, 1000) ?? undefined,
      queryTextNormalized: queryText?.slice(0, 2600) ?? undefined,
      valorTotalEstimado: edital.valorTotalEstimado ?? undefined,
      linkSistemaOrigem: sourceUrl ?? undefined,
      externalPortalName: portalName ?? undefined,
      portalSourceName: portalName ?? undefined,
      sourceCapturedAt: new Date(),
    },
  });
}

/**
 * Batch upsert AI Lab search results into radarOpportunityIndex.
 * Called from the AI Lab search route in the background so that
 * detail page can find the record when user clicks "Detalhes".
 */
export async function persistAiLabSearchResultsToIndex(
  items: Array<{
    numeroControlePncp: string;
    cnpj?: string | null;
    source?: string;
    agency?: string;
    uf?: string | null;
    city?: string | null;
    modality?: string | null;
    estimatedValue?: number | null;
    publishedAt?: string | null;
    openingAt?: string | null;
    closingAt?: string | null;
    objectRaw?: string | null;
    sourceUrl?: string | null;
    externalProcessNumber?: string | null;
  }>
): Promise<{ saved: number; errors: number }> {
  let saved = 0;
  let errors = 0;

  const chunkSize = 40;
  for (let i = 0; i < items.length; i += chunkSize) {
    const chunk = items.slice(i, i + chunkSize);
    try {
      await prisma.$transaction(
        chunk.map((item) => {
          const pncpId = item.numeroControlePncp;
          const agencyNormalized = normalizeAgencyName(item.agency ?? "");
          const queryText = normalizeSearchText(item.objectRaw ?? "");
          const portalName = derivePortalNameFromUrl(item.sourceUrl);

          return prisma.radarOpportunityIndex.upsert({
            where: { numeroControlePncp: pncpId },
            create: {
              numeroControlePncp: pncpId,
              source: (item.source as any) || "PNCP",
              cnpj: item.cnpj ?? null,
              agency: item.agency ?? null,
              agencyNormalized,
              uf: item.uf ?? "DF",
              city: item.city ?? null,
              modalidadeNome: item.modality ?? null,
              valorTotalEstimado: item.estimatedValue ?? null,
              dataPublicacaoPncp: item.publishedAt ? new Date(item.publishedAt) : null,
              dataAberturaProposta: item.openingAt ? new Date(item.openingAt) : null,
              dataEncerramentoProposta: item.closingAt ? new Date(item.closingAt) : null,
              linkSistemaOrigem: item.sourceUrl ?? null,
              externalPortalName: portalName,
              portalSourceName: portalName,
              objetoCompra: item.objectRaw?.slice(0, 1000) ?? null,
              queryTextNormalized: queryText?.slice(0, 2600) ?? null,
              sourceKind: "ai-lab-search",
              sourceCapturedAt: new Date(),
              processingStage: "BASIC",
            },
            update: {
              objetoCompra: item.objectRaw?.slice(0, 1000) ?? undefined,
              queryTextNormalized: queryText?.slice(0, 2600) ?? undefined,
              valorTotalEstimado: item.estimatedValue ?? undefined,
              linkSistemaOrigem: item.sourceUrl ?? undefined,
              sourceCapturedAt: new Date(),
            },
          });
        })
      );
      saved += chunk.length;
    } catch {
      errors += chunk.length;
    }
  }

  return { saved, errors };
}

/**
 * derivePortalNameFromUrl is imported at the top of this file from
 * "@/server/services/radar/opportunity-portal".
 */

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
