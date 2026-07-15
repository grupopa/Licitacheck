import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import {
  resolvePublicBiddingIdentity,
  type PublicBiddingIdentity
} from "@/src/lib/bidding/resolve-public-bidding-identity";
import {
  normalizeAgencyName,
  normalizeCnpj,
  normalizeModalityName,
  normalizeSearchText
} from "@/server/services/radar/opportunity-normalization";
import { generateRadarEmbeddingsBatch } from "@/server/services/embeddings/radar-embedding-pipeline";
import {
  formatPncpDate,
  parsePncpDateTime,
  buildPncpOpportunityUrl
} from "@/server/services/radar/radar-utils";
import {
  fetchRadarListingPageWithRetry
} from "@/server/services/radar/radar-pncp-client";
import {
  syncOpportunitiesFromAiLab
} from "@/server/services/radar/radar-ai-lab-sync";
import {
  radarIndexSyncStateKey,
  radarIndexSyncPageSize,
  radarIndexSyncMaxPagesDefault,
  radarIndexSyncBatchSizeDefault,
  radarIndexFreshnessMsDefault,
  radarOpenLookaheadDaysDefault,
  radarPncpSearchSupplementEnabledDefault,
  radarPncpSearchSupplementMaxPagesDefault,
  radarPncpSearchSupplementPageSizeDefault,
  defaultModalityIds
} from "@/server/services/radar/radar-constants";
import type {
  PncpSearchItem,
  PncpSearchResponse
} from "@/server/services/radar/radar-server-types";

const radarLogger = logger.child({
  scope: "radar-index-sync"
});

let radarIndexSyncPromise: Promise<void> | null = null;
let lastRadarIndexStatusCacheAt = 0;
let lastRadarIndexSyncTriggerAt = 0;
let lastRadarIndexStatusCache:
  | {
      totalRows: number;
      lastSuccessAt: Date | null;
      hasSuccessfulSync: boolean;
      isFresh: boolean;
    }
  | null = null;

export function isRadarIndexSyncInFlight() {
  return Boolean(radarIndexSyncPromise);
}

export async function syncRadarOpportunityIndex(options?: {
  reason?: string;
  maxPages?: number;
  force?: boolean;
  incremental?: boolean;
}) {
  if (radarIndexSyncPromise) {
    return radarIndexSyncPromise;
  }

  const shouldForce = options?.force === true;
  const isIncremental = options?.incremental === true;
  if (!shouldForce && !isIncremental) {
    const status = await getRadarIndexStatusCached();
    if (status.totalRows > 0 && status.lastSuccessAt && status.isFresh) {
      return;
    }
  }

  // Timeout de segurança: 15 minutos (incremental) ou 30 minutos (full)
  const timeoutMs = isIncremental ? 15 * 60 * 1000 : 30 * 60 * 1000;
  
  const syncPromise = Promise.race([
    runRadarOpportunityIndexSync(options ?? {}),
    new Promise<void>((_, reject) => 
      setTimeout(() => reject(new Error(`Sync timeout após ${timeoutMs}ms`)), timeoutMs)
    )
  ])
    .catch(async (error) => {
      radarLogger.error("Radar sync failed or timed out.", { 
        error: error instanceof Error ? error.message : String(error),
        reason: options?.reason,
        incremental: isIncremental
      });
      
      // Marca como erro no estado
      await prisma.radarSyncState.update({
        where: { key: radarIndexSyncStateKey },
        data: {
          status: "ERROR",
          message: `Sync falhou: ${error instanceof Error ? error.message : "Erro desconhecido"}`,
          lastErrorAt: new Date()
        }
      }).catch(() => undefined);
      
      throw error;
    })
    .finally(() => {
      radarIndexSyncPromise = null;
      lastRadarIndexStatusCache = null;
      lastRadarIndexStatusCacheAt = 0;
    });
  radarIndexSyncPromise = syncPromise;

  return syncPromise;
}

export function triggerRadarIndexSyncInBackground(reason: string) {
  const now = Date.now();
  const minIntervalMs = 1000 * 60 * 2;

  if (radarIndexSyncPromise) {
    return;
  }

  if (now - lastRadarIndexSyncTriggerAt < minIntervalMs) {
    return;
  }

  lastRadarIndexSyncTriggerAt = now;
  void syncRadarOpportunityIndex({
    reason
  }).catch((error) => {
    radarLogger.warn("Radar index background sync failed.", { reason, error });
  });
}

async function runRadarOpportunityIndexSync(options: { reason?: string; maxPages?: number; incremental?: boolean }) {
  const isIncremental = options.incremental === true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();

  // ── AI Lab sync first (primary source) ─────────────────────────────
  try {
    const aiLabResult = await syncOpportunitiesFromAiLab({
      limit: isIncremental ? 500 : 5000,
    });
    radarLogger.info("AI Lab sync completed.", {
      fetched: aiLabResult.fetched,
      saved: aiLabResult.saved,
    });
  } catch (err) {
    radarLogger.warn("AI Lab sync failed, falling back to PNCP.", {
      error: (err as Error).message,
    });
  }

  const syncMaxPages = resolveRadarIndexSyncMaxPages(options.maxPages ?? (isIncremental ? 5 : undefined));
  const syncBatchSize = resolveRadarIndexSyncBatchSize();
  const endDateReference = new Date(startedAt);
  endDateReference.setDate(endDateReference.getDate() + resolveRadarOpenLookaheadDays());
  const endDate = formatPncpDate(endDateReference);
  const sourceKind = "proposta-open";
  let successfulPages = 0;
  let failedPages = 0;
  let totalItems = 0;
  let totalPages = 1;
  let startPage = 1;

  await prisma.radarSyncState.upsert({
    where: {
      key: radarIndexSyncStateKey
    },
    update: {
      status: "RUNNING",
      message: `Sincronizacao iniciada (${options.reason ?? "manual"}).`,
      lastAttemptAt: startedAt
    },
    create: {
      key: radarIndexSyncStateKey,
      status: "RUNNING",
      message: `Sincronizacao iniciada (${options.reason ?? "manual"}).`,
      lastAttemptAt: startedAt
    }
  });

  const fetchPage = async (page: number) => {
    // A API do PNCP exige codigoModalidadeContratacao — iterar por modalidades principais
    const modalidades = [6, 8, 4, 5, 1, 2, 3]; // pregão, dispensa, concorrência, leilão, etc.
    const allItems: PncpSearchItem[] = [];
    let totalPaginas = 1;

    for (const modalityId of modalidades) {
      try {
        const response = await fetchRadarListingPageWithRetry({
          somenteAbertas: true,
          uf: null,
          modalityId,
          cityIbgeCode: null,
          startDate: endDate,
          endDate,
          page,
          pageSize: radarIndexSyncPageSize,
          codigoModoDisputa: null,
          cnpj: null,
          codigoUnidadeAdministrativa: null,
          idUsuario: null
        });

        const items = response.data ?? [];
        allItems.push(...items);
        const responseTotalPages = Number(response.totalPaginas);
        if (Number.isFinite(responseTotalPages) && responseTotalPages > totalPaginas) {
          totalPaginas = responseTotalPages;
        }
      } catch (error) {
        radarLogger.warn("Sync fetch failed for modality.", { modalityId, page, error });
      }
    }

    return {
      data: allItems,
      totalPaginas,
      totalRegistros: allItems.length
    } as PncpSearchResponse;
  };

  try {
    const firstPage = await fetchPage(1);
    const firstData = firstPage.data ?? [];
    const firstTotalPages = Number(firstPage.totalPaginas);
    totalPages =
      Number.isFinite(firstTotalPages) && firstTotalPages > 0
        ? Math.trunc(firstTotalPages)
        : 1;
    startPage = Math.max(1, totalPages - syncMaxPages + 1);

    if (startPage === 1) {
      await upsertRadarOpportunityIndexBatch(firstData, {
        sourceKind,
        capturedAt: startedAt
      });

      successfulPages += 1;
      totalItems += firstData.length;
    }
  } catch (error) {
    failedPages += 1;
    await prisma.radarSyncState.upsert({
      where: {
        key: radarIndexSyncStateKey
      },
      update: {
        status: "ERROR",
        message: "Falha ao sincronizar pagina inicial do indice.",
        lastErrorAt: new Date(),
        lastAttemptAt: startedAt
      },
      create: {
        key: radarIndexSyncStateKey,
        status: "ERROR",
        message: "Falha ao sincronizar pagina inicial do indice.",
        lastErrorAt: new Date(),
        lastAttemptAt: startedAt
      }
    });

    throw error;
  }

  const firstPageInLoop = startPage === 1 ? 2 : startPage;
  for (let page = firstPageInLoop; page <= totalPages; page += syncBatchSize) {
    const batch = Array.from(
      { length: Math.min(syncBatchSize, totalPages - page + 1) },
      (_, index) => page + index
    );

    const responses = await Promise.all(
      batch.map((currentPage) =>
        fetchPage(currentPage)
          .then((response) => ({
            page: currentPage,
            response
          }))
          .catch((error) => {
            radarLogger.warn("Radar index sync page failed.", {
              page: currentPage,
              error
            });

            return {
              page: currentPage,
              response: null as PncpSearchResponse | null
            };
          })
      )
    );

    for (const { page: currentPage, response } of responses) {
      if (!response) {
        failedPages += 1;
        continue;
      }

      const data = response.data ?? [];
      try {
        await upsertRadarOpportunityIndexBatch(data, {
          sourceKind,
          capturedAt: startedAt
        });
        successfulPages += 1;
        totalItems += data.length;
      } catch (error) {
        failedPages += 1;
        radarLogger.warn("Radar index sync upsert failed.", {
          page: currentPage,
          error
        });
      }
    }
  }

  const completedAt = new Date();
  const fullyCompleted = !isIncremental && failedPages === 0 && successfulPages > 0 && totalPages <= syncMaxPages;
  const hasSuccessfulSync = successfulPages > 0;
  const syncStatus = failedPages === 0 ? "READY" : "PARTIAL";

  if (fullyCompleted) {
    await prisma.radarOpportunityIndex.deleteMany({
      where: {
        sourceKind,
        sourceCapturedAt: { lt: startedAt }
      }
    });
  }

  const finalCount = await prisma.radarOpportunityIndex.count();
  const syncMessage =
    `${isIncremental ? "Incremental" : "Sincronizacao"} concluida.` +
    ` paginasOK=${successfulPages} paginasErro=${failedPages}` +
    ` totalItens=${totalItems} inicio=${startedAtIso} faixa=${startPage}-${totalPages}`;

  await prisma.$transaction([
    prisma.radarSyncState.upsert({
      where: { key: radarIndexSyncStateKey },
      update: {
        status: syncStatus,
        message: syncMessage,
        lastIncrementalSyncAt: completedAt,
        lastFullSyncAt: fullyCompleted ? completedAt : undefined,
        lastSuccessAt: hasSuccessfulSync ? completedAt : undefined,
        lastAttemptAt: startedAt
      },
      create: {
        key: radarIndexSyncStateKey,
        status: syncStatus,
        message: syncMessage,
        lastIncrementalSyncAt: completedAt,
        lastFullSyncAt: fullyCompleted ? completedAt : null,
        lastSuccessAt: hasSuccessfulSync ? completedAt : null,
        lastAttemptAt: startedAt
      }
    }),
    prisma.radarIndexMeta.upsert({
      where: { id: "singleton" },
      update: { totalRows: finalCount },
      create: { id: "singleton", totalRows: finalCount }
    })
  ]);
}

export async function upsertRadarOpportunityIndexBatch(
  items: PncpSearchItem[],
  options: {
    sourceKind: string;
    capturedAt: Date;
  }
) {
  const deduped = dedupeByControlNumber(items);
  if (deduped.length === 0) {
    return;
  }

  const chunkSize = 40;

  for (let index = 0; index < deduped.length; index += chunkSize) {
    const chunk = deduped.slice(index, index + chunkSize);
    await prisma.$transaction(
      chunk.map((item) => {
        const mapped = mapPncpItemToRadarIndexRecord(item, options);
        const updateData: Record<string, unknown> = { ...mapped.data };
        delete updateData.portalStatus;
        delete updateData.portalSourceName;
        delete updateData.portalSourceUrl;
        delete updateData.portalRawMetadata;
        delete updateData.portalEnrichedAt;
        delete updateData.enrichmentCandidate;
        delete updateData.enrichmentError;
        delete updateData.processingStage;
        delete updateData.lastProcessedAt;
        delete updateData.enrichmentAttemptCount;
        delete updateData.nextEnrichmentAttemptAt;
        delete updateData.lastEnrichmentDurationMs;
        return prisma.radarOpportunityIndex.upsert({
          where: {
            numeroControlePncp: mapped.numeroControlePncp
          },
          update: updateData as Prisma.RadarOpportunityIndexUpdateInput,
          create: {
            numeroControlePncp: mapped.numeroControlePncp,
            ...mapped.data
          }
        });
      })
    );

    void generateRadarEmbeddingsBatch(
      chunk.map((item) => ({
        numeroControlePncp: item.numeroControlePNCP.trim(),
        objetoCompra: item.objetoCompra ?? null,
        agency: item.orgaoEntidade?.razaoSocial ?? item.unidadeOrgao?.nomeUnidade ?? null,
        modalidadeNome: item.modalidadeNome ?? null,
        uf: item.unidadeOrgao?.ufSigla ?? null
      }))
    ).catch(() => undefined);
  }
}

function mapPncpItemToRadarIndexRecord(
  item: PncpSearchItem,
  options: {
    sourceKind: string;
    capturedAt: Date;
  }
) {
  const numeroControlePncp = item.numeroControlePNCP.trim();
  const agency = sanitizeShortText(
    item.orgaoEntidade?.razaoSocial ?? item.unidadeOrgao?.nomeUnidade ?? null,
    260
  );
  const city = sanitizeShortText(item.unidadeOrgao?.municipioNome ?? null, 160);
  const uf = sanitizeShortText(item.unidadeOrgao?.ufSigla?.toUpperCase() ?? null, 2);
  const modalidadeNome = sanitizeShortText(item.modalidadeNome ?? null, 120);
  const situacaoCompraNome = sanitizeShortText(item.situacaoCompraNome ?? null, 120);
  const cnpjDigits = normalizeCnpj(String(item.orgaoEntidade?.cnpj ?? ""));
  const codigoUnidade = sanitizeShortText(item.unidadeOrgao?.codigoUnidade ?? null, 40);
  const publicIdentity = resolvePublicIdentityFromPncpItem(item);
  const publicIdentityData = mapIdentityToRadarPersistence(publicIdentity);
  const queryText = [
    item.numeroControlePNCP,
    item.numeroCompra,
    item.processo,
    item.objetoCompra,
    agency,
    city,
    uf,
    modalidadeNome
  ]
    .filter(Boolean)
    .join(" ");

  return {
    numeroControlePncp,
    data: {
      anoCompra: Number.isFinite(item.anoCompra) ? item.anoCompra : null,
      sequencialCompra: Number.isFinite(item.sequencialCompra) ? item.sequencialCompra : null,
      procurementNumber: sanitizeShortText(item.numeroCompra ?? null, 120),
      ...publicIdentityData,
      pncpEstimatedValue:
        typeof item.valorTotalEstimado === "number" && Number.isFinite(item.valorTotalEstimado)
          ? item.valorTotalEstimado
          : null,
      pncpProposalStartAt: parsePncpDateTime(item.dataAberturaProposta),
      pncpProposalEndAt: parsePncpDateTime(item.dataEncerramentoProposta),
      pncpDisputeMode: sanitizeShortText(item.modoDisputaNome ?? null, 80),
      pncpPriceRegistration: null,
      processo: sanitizeShortText(item.processo ?? null, 120),
      source: "PNCP" as const,
      confidence: "HIGH" as const,
      sourceUrl: buildPncpOpportunityUrl(numeroControlePncp),
      sourceRawText: sanitizeLongText(item.objetoCompra ?? null, 5000),
      externalProcessNumber: sanitizeShortText(item.processo ?? item.numeroCompra ?? null, 120),
      externalPortalName: "PNCP",
      editalAvailable: true,
      possibleDuplicateOf: null,
      duplicateCandidate: false,
      duplicateReason: null,
      duplicateScore: null,
      portalStatus: "PENDING" as const,
      portalSourceName: null,
      portalSourceUrl: null,
      portalRawMetadata: Prisma.JsonNull,
      portalEnrichedAt: null,
      enrichmentCandidate: Prisma.JsonNull,
      enrichmentError: null,
      processingStage: "BASIC" as const,
      lastProcessedAt: options.capturedAt,
      enrichmentAttemptCount: 0,
      nextEnrichmentAttemptAt: null,
      lastEnrichmentDurationMs: null,
      objetoCompra: sanitizeLongText(item.objetoCompra ?? null, 5000),
      queryTextNormalized: normalizeLooseText(queryText)?.slice(0, 4000) ?? null,
      agency,
      agencyNormalized: normalizeAgencyName(agency),
      cnpj: cnpjDigits,
      uf,
      city,
      cityNormalized: normalizeLooseText(city),
      codigoIbge: sanitizeShortText(String(item.unidadeOrgao?.codigoIbge ?? "") || null, 12),
      codigoUnidadeAdministrativa: codigoUnidade,
      modalidadeNome,
      modalidadeNormalized: normalizeModalityName(modalidadeNome),
      modalidadeId:
        typeof item.modalidadeId === "number" && Number.isFinite(item.modalidadeId)
          ? Math.trunc(item.modalidadeId)
          : null,
      modoDisputaNome: sanitizeShortText(item.modoDisputaNome ?? null, 80),
      modoDisputaId:
        typeof item.modoDisputaId === "number" && Number.isFinite(item.modoDisputaId)
          ? Math.trunc(item.modoDisputaId)
          : null,
      situacaoCompraNome,
      situacaoNormalized: normalizeLooseText(situacaoCompraNome),
      valorTotalEstimado:
        typeof item.valorTotalEstimado === "number" && Number.isFinite(item.valorTotalEstimado)
          ? item.valorTotalEstimado
          : null,
      dataPublicacaoPncp: parsePncpDateTime(item.dataPublicacaoPncp),
      dataAberturaProposta: parsePncpDateTime(item.dataAberturaProposta),
      dataEncerramentoProposta: parsePncpDateTime(item.dataEncerramentoProposta),
      linkSistemaOrigem: sanitizeShortText(item.linkSistemaOrigem ?? null, 1000),
      linkProcessoEletronico: sanitizeShortText(item.linkProcessoEletronico ?? null, 1000),
      sourceKind: options.sourceKind,
      sourceUpdatedAt: parsePncpDateTime(item.dataAtualizacaoGlobal ?? item.dataAtualizacao),
      sourceCapturedAt: options.capturedAt
    }
  };
}

export async function getRadarIndexStatusCached(options?: { bypassCache?: boolean }): Promise<{
  totalRows: number;
  lastSuccessAt: Date | null;
  hasSuccessfulSync: boolean;
  isFresh: boolean;
}> {
  const now = Date.now();
  const statusCacheTtlMs = 20_000;

  if (
    !options?.bypassCache &&
    lastRadarIndexStatusCache &&
    now - lastRadarIndexStatusCacheAt <= statusCacheTtlMs
  ) {
    return lastRadarIndexStatusCache;
  }

  const [meta, syncState] = await prisma.$transaction([
    prisma.radarIndexMeta.findUnique({ where: { id: "singleton" }, select: { totalRows: true } }),
    prisma.radarSyncState.findUnique({
      where: { key: radarIndexSyncStateKey },
      select: { lastSuccessAt: true, lastFullSyncAt: true, lastIncrementalSyncAt: true }
    })
  ]);
  let totalRows = meta?.totalRows ?? 0;
  if (totalRows === 0 && !meta) {
    totalRows = await prisma.radarOpportunityIndex.count();
    if (totalRows > 0) {
      void prisma.radarIndexMeta
        .upsert({ where: { id: "singleton" }, update: { totalRows }, create: { id: "singleton", totalRows } })
        .catch(() => undefined);
    }
  }

  const lastSuccessAt =
    syncState?.lastSuccessAt ??
    syncState?.lastFullSyncAt ??
    syncState?.lastIncrementalSyncAt ??
    null;
  const freshnessMs = resolveRadarIndexFreshnessMs();
  const isFresh = lastSuccessAt ? now - lastSuccessAt.getTime() <= freshnessMs : false;

  lastRadarIndexStatusCache = {
    totalRows,
    lastSuccessAt,
    hasSuccessfulSync: Boolean(lastSuccessAt),
    isFresh
  };
  lastRadarIndexStatusCacheAt = now;

  return lastRadarIndexStatusCache;
}

export function resolveRadarIndexFreshnessMs() {
  const rawMinutes = Number(process.env.RADAR_INDEX_STALE_MINUTES ?? "20");
  if (!Number.isFinite(rawMinutes) || rawMinutes < 5 || rawMinutes > 24 * 60) {
    return radarIndexFreshnessMsDefault;
  }

  return Math.trunc(rawMinutes) * 60_000;
}

export function resolveRadarOpenLookaheadDays() {
  const rawDays = Number(process.env.RADAR_OPEN_LOOKAHEAD_DAYS ?? String(radarOpenLookaheadDaysDefault));
  if (!Number.isFinite(rawDays) || rawDays < 7 || rawDays > 1_460) {
    return radarOpenLookaheadDaysDefault;
  }

  return Math.trunc(rawDays);
}

export function resolveRadarIndexSyncMaxPages(customMaxPages?: number) {
  const envMax = Number(process.env.RADAR_INDEX_SYNC_MAX_PAGES ?? "");
  const fallback =
    Number.isFinite(envMax) && envMax >= 10 && envMax <= 3_000
      ? Math.trunc(envMax)
      : radarIndexSyncMaxPagesDefault;
  const requested = Number(customMaxPages);

  if (!Number.isFinite(requested) || requested < 10 || requested > 3_000) {
    return fallback;
  }

  return Math.trunc(requested);
}

export function resolveRadarIndexSyncBatchSize() {
  const envBatch = Number(process.env.RADAR_INDEX_SYNC_BATCH_SIZE ?? "");
  if (!Number.isFinite(envBatch) || envBatch < 1 || envBatch > 12) {
    return radarIndexSyncBatchSizeDefault;
  }

  return Math.trunc(envBatch);
}

export function isRadarPncpSearchSupplementEnabled() {
  const raw = (process.env.RADAR_PNCP_SEARCH_ENABLED ?? "").trim().toLowerCase();
  if (!raw) {
    return radarPncpSearchSupplementEnabledDefault;
  }

  const normalized = raw
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");

  if (["0", "false", "off", "no", "nao"].includes(normalized)) {
    return false;
  }

  return true;
}

export function resolveRadarPncpSearchSupplementMaxPages() {
  const rawMaxPages = Number(process.env.RADAR_PNCP_SEARCH_MAX_PAGES ?? "");
  if (!Number.isFinite(rawMaxPages) || rawMaxPages < 1 || rawMaxPages > 20) {
    return radarPncpSearchSupplementMaxPagesDefault;
  }

  return Math.trunc(rawMaxPages);
}

export function resolveRadarPncpSearchSupplementPageSize() {
  const rawPageSize = Number(process.env.RADAR_PNCP_SEARCH_PAGE_SIZE ?? "");
  if (!Number.isFinite(rawPageSize) || rawPageSize < 10 || rawPageSize > 100) {
    return radarPncpSearchSupplementPageSizeDefault;
  }

  return Math.trunc(rawPageSize);
}

function sanitizeShortText(value: string | null, maxLength: number) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  if (!trimmed) {
    return null;
  }

  return trimmed.slice(0, maxLength);
}

function sanitizeLongText(value: string | null, maxLength: number) {
  if (!value) {
    return null;
  }

  const compact = value.replace(/\s+/g, " ").trim();
  if (!compact) {
    return null;
  }

  return compact.slice(0, maxLength);
}

function normalizeLooseText(value: string | undefined | null) {
  return normalizeSearchText(value);
}

function dedupeByControlNumber(items: PncpSearchItem[]) {
  const map = new Map<string, PncpSearchItem>();

  for (const item of items) {
    if (!item.numeroControlePNCP) {
      continue;
    }

    map.set(item.numeroControlePNCP, item);
  }

  return [...map.values()];
}

function resolvePublicIdentityFromPncpItem(item: PncpSearchItem) {
  return resolvePublicBiddingIdentity({
    pncpApiData: item as unknown as Record<string, unknown>,
    objectText: item.objetoCompra,
    modalidadeNome: item.modalidadeNome,
    modalidadeId: item.modalidadeId,
    numeroCompra: item.numeroCompra,
    anoCompra: item.anoCompra,
    sequencialCompra: item.sequencialCompra,
    numeroControlePNCP: item.numeroControlePNCP
  });
}

function mapIdentityToRadarPersistence(identity: PublicBiddingIdentity) {
  return {
    publicBiddingLabel: identity.publicBiddingLabel,
    publicBiddingNumber: identity.publicBiddingNumber,
    publicBiddingYear: identity.publicBiddingYear,
    publicBiddingModality: identity.publicBiddingModality,
    publicBiddingType: identity.publicBiddingType,
    publicBiddingIdentitySource: identity.source,
    publicBiddingIdentityConfidence: identity.confidence,
    pncpControlNumber: identity.pncpControlNumber
  };
}
