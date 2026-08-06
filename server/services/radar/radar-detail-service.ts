import { enrichOpportunityItems } from "@/server/services/radar/item-enrichment-service";
import {
  OpportunityItemDataQuality,
  Prisma
} from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { searchCatalogSuggestions } from "@/server/services/catalog/catalog-service";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { stripHtmlToText } from "@/lib/text";
import { normalizeOpportunityObject } from "@/lib/opportunity-object";
import {
  resolvePublicBiddingIdentity
} from "@/server/domain/bidding/resolve-bidding-identity";
import { AppError } from "@/server/errors/app-error";
import {
  fetchJson
} from "@/server/infra/providers/shared/http-client";
import {
  persistPncpAttachments,
  readPncpAttachmentCollection,
  type PncpAttachmentCollection,
  type PncpPersistedAttachment
} from "@/server/services/radar/pncp-attachments-store";
import {
  buildPncpOpportunityUrl,
  parseNumeroControlePncp,
  parsePncpDateTime,
  sanitizePublicStatus
} from "@/server/services/radar/radar-utils";
import {
  radarDetailMaxItemResultsLookups,
  radarDetailItemsTimeoutMs,
  radarDetailFilesTimeoutMs,
  radarDetailItemResultsTimeoutMs,
  radarDetailCacheTtlMs,
  radarDetailCacheMaxEntries,
  radarItemResultsCacheTtlMs,
  radarItemResultsCacheMaxEntries
} from "@/server/services/radar/radar-constants";
import type {
  PncpFileReference,
  PncpPurchaseDetail,
  PncpPurchaseItem,
  PncpPurchaseItemResult,
  RadarOpportunity,
  RadarOpportunityDetail,
  RadarOpportunityDetailItem,
  RadarOpportunityDetailSummary,
  RadarOpportunityDocumentLink,
  RadarOpportunityItemReference
} from "@/server/services/radar/radar-server-types";

const radarLogger = logger.child({
  scope: "radar-detail-service"
});

const radarDetailCache = new Map<string, { expiresAt: number; result: RadarOpportunityDetail }>();
const radarItemResultsCache = new Map<
  string,
  { expiresAt: number; results: PncpPurchaseItemResult[] }
>();
const radarCatalogInferenceCache = new Map<
  string,
  Promise<{ type: "CATMAT" | "CATSER"; code: number; score: number } | null>
>();
const radarCatalogInferenceLimit = 12;
const radarCatalogInferenceMinScore = 72;

function pruneRadarDetailCache() {
  const now = Date.now();

  for (const [key, entry] of radarDetailCache.entries()) {
    if (entry.expiresAt <= now) {
      radarDetailCache.delete(key);
    }
  }

  if (radarDetailCache.size <= radarDetailCacheMaxEntries) {
    return;
  }

  const overflow = radarDetailCache.size - radarDetailCacheMaxEntries;
  const keysToDrop = [...radarDetailCache.keys()].slice(0, overflow);

  for (const key of keysToDrop) {
    radarDetailCache.delete(key);
  }
}

function readRadarDetailCache(controlNumber: string) {
  pruneRadarDetailCache();
  const cached = radarDetailCache.get(controlNumber);

  if (!cached || cached.expiresAt <= Date.now()) {
    radarDetailCache.delete(controlNumber);
    return null;
  }

  return cached.result;
}

function writeRadarDetailCache(controlNumber: string, result: RadarOpportunityDetail) {
  pruneRadarDetailCache();
  radarDetailCache.set(controlNumber, {
    expiresAt: Date.now() + radarDetailCacheTtlMs,
    result
  });
}

function pruneRadarItemResultsCache() {
  const now = Date.now();

  for (const [key, entry] of radarItemResultsCache.entries()) {
    if (entry.expiresAt <= now) {
      radarItemResultsCache.delete(key);
    }
  }

  if (radarItemResultsCache.size <= radarItemResultsCacheMaxEntries) {
    return;
  }

  const overflow = radarItemResultsCache.size - radarItemResultsCacheMaxEntries;
  const keysToDrop = [...radarItemResultsCache.keys()].slice(0, overflow);

  for (const key of keysToDrop) {
    radarItemResultsCache.delete(key);
  }
}

function readRadarItemResultsCache(cacheKey: string) {
  pruneRadarItemResultsCache();
  const cached = radarItemResultsCache.get(cacheKey);

  if (!cached || cached.expiresAt <= Date.now()) {
    radarItemResultsCache.delete(cacheKey);
    return null;
  }

  return cached.results;
}

function writeRadarItemResultsCache(cacheKey: string, results: PncpPurchaseItemResult[]) {
  pruneRadarItemResultsCache();
  radarItemResultsCache.set(cacheKey, {
    expiresAt: Date.now() + radarItemResultsCacheTtlMs,
    results
  });
}

export function parseLooseNumber(value: unknown) {
  if (typeof value === "number" && Number.isFinite(value)) {
    return value;
  }

  if (typeof value !== "string") {
    return null;
  }

  const compact = value.trim().replace(/\s+/g, "");

  if (!compact) {
    return null;
  }

  const normalized = compact
    .replace(/[Rr]\$/g, "")
    .replace(/[^0-9,.\-]/g, "");

  if (!normalized) {
    return null;
  }

  const hasComma = normalized.includes(",");
  const hasDot = normalized.includes(".");
  let candidate = normalized;

  if (hasComma && hasDot) {
    candidate = normalized.replace(/\./g, "").replace(",", ".");
  } else if (hasComma) {
    candidate = normalized.replace(",", ".");
  } else {
    candidate = normalized;
  }

  const parsed = Number(candidate);

  if (!Number.isFinite(parsed)) {
    return null;
  }

  return parsed;
}

export function normalizeTextOrNull(value: unknown) {
  const raw =
    typeof value === "string"
      ? value
      : typeof value === "number" || typeof value === "boolean"
        ? String(value)
        : "";
  const clean = stripHtmlToText(raw).replace(/\s+/g, " ").trim();
  return clean || null;
}

export function withTimeout<T>(promise: Promise<T>, timeoutMs: number, fallback: T): Promise<T> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(fallback), timeoutMs);

    promise
      .then((value) => resolve(value))
      .catch(() => resolve(fallback))
      .finally(() => clearTimeout(timer));
  });
}

export function resolvePncpFileSequencialDocumento(file: Pick<PncpFileReference, "url" | "sequencialDocumento">) {
  if (typeof file.sequencialDocumento === "number" && Number.isFinite(file.sequencialDocumento)) {
    return file.sequencialDocumento;
  }

  const normalizedUrl = file.url.trim();
  const match = normalizedUrl.match(/\/arquivos\/(\d+)(?:$|[?#/])/i) ?? normalizedUrl.match(/\/arquivos\/(\d+)$/i);
  if (!match) {
    return undefined;
  }

  const parsed = Number(match[1]);
  return Number.isFinite(parsed) ? parsed : undefined;
}

export function filterPncpFilesBySequencial(files: PncpFileReference[], sequencialArquivo?: number) {
  if (typeof sequencialArquivo !== "number") {
    return files;
  }

  return files.filter((file) => resolvePncpFileSequencialDocumento(file) === sequencialArquivo);
}

export function mapPersistedAttachmentToPncpFileReference(
  attachment: PncpPersistedAttachment
): PncpFileReference {
  const persistedSequencialDocumento = Number(attachment.id.split(":").at(-1)) || undefined;

  return {
    url: attachment.downloadUrl,
    titulo: attachment.sanitizedName,
    tipoDocumentoNome: attachment.documentType ?? undefined,
    tipoDocumentoId: attachment.documentTypeId ?? undefined,
    sequencialDocumento: resolvePncpFileSequencialDocumento({
      url: attachment.downloadUrl,
      sequencialDocumento: persistedSequencialDocumento
    })
  };
}

const pncpItemsCache = new Map<string, { expiresAt: number; items: PncpPurchaseItem[] }>();
const pncpItemsCacheTtlMs = 5 * 60 * 1000; // 5 minutes
const pncpItemsCacheMaxEntries = 200;

function prunePncpItemsCache() {
  if (pncpItemsCache.size <= pncpItemsCacheMaxEntries) return;
  const now = Date.now();
  for (const [key, entry] of pncpItemsCache) {
    if (entry.expiresAt <= now) pncpItemsCache.delete(key);
  }
  if (pncpItemsCache.size > pncpItemsCacheMaxEntries) {
    const keys = Array.from(pncpItemsCache.keys());
    for (let i = 0; i < keys.length - pncpItemsCacheMaxEntries; i++) {
      pncpItemsCache.delete(keys[i]);
    }
  }
}

export async function fetchPncpPurchaseItems(parsedControl: {
  cnpj: string;
  sequencial: string | number;
  ano: string | number;
}) {
  const cacheKey = `${parsedControl.cnpj}:${parsedControl.ano}:${parsedControl.sequencial}`;
  const cached = pncpItemsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.items;
  }

  try {
    const items = await fetchJson<PncpPurchaseItem[]>(
      `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/itens`,
      {
        provider: "pncp-radar-items",
        timeoutMs: 10_000
      }
    );
    pncpItemsCache.set(cacheKey, { expiresAt: Date.now() + pncpItemsCacheTtlMs, items });
    prunePncpItemsCache();
    return items;
  } catch (error) {
    radarLogger.warn("PNCP items endpoint failed for radar detail page.", {
      parsedControl,
      error
    });

    return [];
  }
}

export async function fetchPncpPurchaseItemResults(
  parsedControl: {
    cnpj: string;
    sequencial: string | number;
    ano: string | number;
  },
  itemNumber: number
) {
  const cacheKey = `${parsedControl.cnpj}:${parsedControl.ano}:${parsedControl.sequencial}:${itemNumber}`;
  const cached = readRadarItemResultsCache(cacheKey);

  if (cached) {
    return cached;
  }

  try {
    const results = await fetchJson<PncpPurchaseItemResult[]>(
      `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/itens/${itemNumber}/resultados`,
      {
        provider: "pncp-radar-item-results",
        timeoutMs: 10_000
      }
    );

    writeRadarItemResultsCache(cacheKey, results);
    return results;
  } catch (error) {
    radarLogger.warn("PNCP item results endpoint failed for radar detail page.", {
      parsedControl,
      itemNumber,
      error
    });

    return [];
  }
}

export async function fetchPncpPurchaseFiles(parsedControl: {
  cnpj: string;
  sequencial: string | number;
  ano: string | number;
}) {
  try {
    const files = await fetchJson<PncpFileReference[]>(
      `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/arquivos`,
      {
        provider: "pncp-radar-files",
        timeoutMs: 12_000
      }
    );

    return Array.isArray(files)
      ? files.map((file) => ({
          ...file,
          sequencialDocumento: resolvePncpFileSequencialDocumento(file)
        }))
      : [];
  } catch (error) {
    radarLogger.warn("PNCP files endpoint failed for radar detail page.", {
      parsedControl,
      error
    });

    return [];
  }
}

export async function getRadarOpportunityByControl(
  numeroControlePncp: string
): Promise<RadarOpportunityDetail> {
  const control = numeroControlePncp.trim();
  const cachedDetail = readRadarDetailCache(control);

  if (cachedDetail) {
    return cachedDetail;
  }

  const parsedControl = parseNumeroControlePncp(control);

  let detail: PncpPurchaseDetail | null = null;
  const warnings: string[] = [];
  const existingAttachmentCollectionPromise = readPncpAttachmentCollection(control).catch(() => null);
  const itemsPromise = withTimeout(
    parsedControl ? fetchPncpPurchaseItems(parsedControl) : Promise.resolve([] as PncpPurchaseItem[]),
    radarDetailItemsTimeoutMs,
    [] as PncpPurchaseItem[]
  );
  const filesPromise = withTimeout(
    parsedControl ? fetchPncpPurchaseFiles(parsedControl) : Promise.resolve([] as PncpFileReference[]),
    radarDetailFilesTimeoutMs,
    [] as PncpFileReference[]
  );

  const detailPromise = parsedControl
    ? fetchJson<PncpPurchaseDetail>(
        `https://pncp.gov.br/api/consulta/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}`,
        {
          provider: "pncp-radar",
          timeoutMs: 10_000
        }
      ).catch((error) => {
        radarLogger.warn("PNCP detail endpoint failed for radar detail page. Will try fallbacks.", {
          numeroControlePncp: control,
          error
        });
        return null as PncpPurchaseDetail | null;
      })
    : Promise.resolve(null);

  const indexedPromise = prisma.radarOpportunityIndex.findUnique({
    where: { numeroControlePncp: control },
    select: {
      numeroControlePncp: true,
      anoCompra: true,
      sequencialCompra: true,
      procurementNumber: true,
      processo: true,
      objetoCompra: true,
      modalidadeNome: true,
      valorTotalEstimado: true,
      dataPublicacaoPncp: true,
      dataAberturaProposta: true,
      dataEncerramentoProposta: true,
      situacaoCompraNome: true,
      linkSistemaOrigem: true,
      linkProcessoEletronico: true,
      cnpj: true,
      agency: true,
      uf: true,
      city: true
    }
  }).catch(() => null);

  const [detailFromApi, indexed] = await Promise.all([detailPromise, indexedPromise]);

  // Prefer the local index (fast, always available) over the external API (fragile).
  if (indexed) {
    const effectiveParsedControl = parsedControl ?? {
      cnpj: indexed.cnpj ?? control,
      ano: String(indexed.anoCompra ?? ""),
      sequencial: String(indexed.sequencialCompra ?? "")
    };
    detail = mapIndexedOpportunityToPurchaseDetail(indexed, effectiveParsedControl);

    // Backfill de valor estimado (sigiloso na listagem mas presente no detalhe).
    // Quando o índice está null e o PNCP devolveu um valor real no detalhe,
    // usamos o valor do detalhe e o persistimos de volta ao índice para próximas
    // listagens não precisarem refazer essa busca.
    if (detailFromApi && detail) {
      const apiValue = typeof detailFromApi.valorTotalEstimado === "number"
        && Number.isFinite(detailFromApi.valorTotalEstimado)
          ? detailFromApi.valorTotalEstimado
          : null;

      if (apiValue != null && detail.valorTotalEstimado == null) {
        detail.valorTotalEstimado = apiValue;
      }

      // Backfill de encerramento caso o índice esteja null
      if (detailFromApi.dataEncerramentoProposta && detail.dataEncerramentoProposta == null) {
        detail.dataEncerramentoProposta = detailFromApi.dataEncerramentoProposta;
      }
    }
  }

  // Only hit the PNCP API if the index has nothing.
  if (!detail) {
    detail = detailFromApi;
  }

  if (!detail && parsedControl) {
    try {
      const searchUrl = `https://pncp.gov.br/api/consulta/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}?sequencialCompra=${parsedControl.sequencial}&tamanhoPagina=1`;
      const searchResult = await fetchJson<{ items?: PncpPurchaseDetail[] }>(searchUrl, {
        provider: "pncp-radar-search",
        timeoutMs: 10_000
      });
      if (searchResult?.items?.[0]) {
        detail = searchResult.items[0];
        radarLogger.info("PNCP detail recovered via search fallback.", {
          numeroControlePncp: control
        });
      }
    } catch (fallbackError) {
      radarLogger.warn("PNCP search fallback also failed.", {
        numeroControlePncp: control,
        fallbackError
      });
    }
  }

  // Fallback: try to construct a minimal detail from the index data that may
  // have been persisted by the AI Lab search route in the background.
  if (!detail) {
    try {
      const fallbackIndexed = await prisma.radarOpportunityIndex.findUnique({
        where: { numeroControlePncp: control },
        select: {
          numeroControlePncp: true,
          anoCompra: true,
          sequencialCompra: true,
          procurementNumber: true,
          processo: true,
          objetoCompra: true,
          modalidadeNome: true,
          valorTotalEstimado: true,
          dataPublicacaoPncp: true,
          dataAberturaProposta: true,
          dataEncerramentoProposta: true,
          situacaoCompraNome: true,
          linkSistemaOrigem: true,
          linkProcessoEletronico: true,
          cnpj: true,
          agency: true,
          uf: true,
          city: true
        }
      });
      if (fallbackIndexed) {
        const effectiveParsedControl = parsedControl ?? {
          cnpj: fallbackIndexed.cnpj ?? control,
          ano: String(fallbackIndexed.anoCompra ?? ""),
          sequencial: String(fallbackIndexed.sequencialCompra ?? "")
        };
        detail = mapIndexedOpportunityToPurchaseDetail(fallbackIndexed, effectiveParsedControl);
        warnings.push("Detalhes construidos a partir do indice local. Fontes externas indisponiveis no momento.");
        radarLogger.info("Detail recovered from index fallback.", {
          numeroControlePncp: control
        });
      }
    } catch (fallbackIndexError) {
      radarLogger.warn("Index fallback also failed.", {
        numeroControlePncp: control,
        fallbackIndexError
      });
    }
  }

  if (!detail) {
    throw new AppError({
      message: "Nao foi possivel localizar os detalhes desta licitacao no PNCP.",
      code: "RADAR_OPPORTUNITY_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const [items, files, existingAttachmentCollection] = await Promise.all([
    itemsPromise,
    filesPromise,
    existingAttachmentCollectionPromise
  ]);
  radarLogger.info("attachmentsListedFromPortal", {
    editalId: control,
    attachmentsListedFromPortal: files.length,
    urls: files.map((file) => file.url).slice(0, 20)
  });
  const existingAttachmentUrls = new Set(
    (existingAttachmentCollection?.attachments ?? []).map((attachment) => attachment.downloadUrl)
  );
  const hasFreshAttachmentList = files.length > 0;
  const hasNewAttachmentFromPortal = files.some((file) => file.url && !existingAttachmentUrls.has(file.url));
  const needsPersist = hasFreshAttachmentList && (!existingAttachmentCollection || hasNewAttachmentFromPortal);
  const attachmentCollection = needsPersist
    ? await persistPncpAttachments({
        editalId: control,
        files
      }).catch(() => existingAttachmentCollection)
    : existingAttachmentCollection;

  if (items.length === 0) {
    warnings.push("Itens detalhados ainda indisponiveis ou lentos no PNCP. O resumo inicial foi carregado primeiro.");
  }

  if ((attachmentCollection?.attachments.length ?? 0) === 0 && files.length === 0) {
    warnings.push("Documentos do edital ainda indisponiveis ou lentos no PNCP neste momento.");
  }

  const itemNumbersToFetchResults = [...new Set(
    items
      .filter((item) => item.temResultado === true)
      .map((item) => parseLooseNumber(item.numeroItem))
      .filter((value): value is number => value !== null)
      .map((value) => Math.trunc(value))
  )]
    .filter((item) => {
      return Number.isFinite(item) && item > 0;
    })
    .slice(0, radarDetailMaxItemResultsLookups);

  const itemResultsByItemNumber = new Map<number, PncpPurchaseItemResult[]>();

  if (parsedControl && itemNumbersToFetchResults.length > 0) {
    const allResults = await withTimeout(
      Promise.all(
        itemNumbersToFetchResults.map(async (itemNumber) => ({
          itemNumber,
          results: await fetchPncpPurchaseItemResults(parsedControl, itemNumber)
        }))
      ),
      radarDetailItemResultsTimeoutMs,
      [] as Array<{ itemNumber: number; results: PncpPurchaseItemResult[] }>
    );

    for (const entry of allResults) {
      itemResultsByItemNumber.set(entry.itemNumber, entry.results);
    }
  }

  if (itemNumbersToFetchResults.length > 0 && itemResultsByItemNumber.size === 0) {
    warnings.push("Resultados por item ainda não responderam no tempo esperado. A página carregou sem esperar essa etapa.");
  }

  const result = mapPurchaseDetailToRadarOpportunityDetail(detail, {
    objectSummaryLimit: 5000,
    fallbackControl: control,
    items,
    itemResultsByItemNumber,
    files,
    attachmentCollection,
    warnings
  });

  const [portalMetadata, normalizedPortalItems] = await Promise.all([
    prisma.radarOpportunityIndex
    .findUnique({
      where: { numeroControlePncp: control },
      select: {
        portalStatus: true,
        portalSourceName: true,
        portalSourceUrl: true,
        portalRawMetadata: true,
        portalEnrichedAt: true,
        enrichmentCandidate: true,
        enrichmentError: true,
        normalizedItemCount: true,
        normalizedItemsEstimatedTotalValue: true,
        normalizedItemsQuality: true,
        processingStage: true,
        lastProcessedAt: true
      }
    })
    .catch(() => null),
    prisma.radarOpportunityItem
      .findMany({
        where: {
          opportunityId: control,
          source: "PORTAL"
        },
        orderBy: [{ itemNumber: "asc" }, { createdAt: "asc" }],
        take: 200
      })
      .catch(() => [])
  ]);

  if (portalMetadata) {
    result.portalStatus = portalMetadata.portalStatus;
    result.portalSourceName = portalMetadata.portalSourceName;
    result.portalSourceUrl = portalMetadata.portalSourceUrl;
    result.portalRawMetadata = portalMetadata.portalRawMetadata;
    result.portalEnrichedAt = portalMetadata.portalEnrichedAt?.toISOString() ?? null;
    result.enrichmentCandidate = portalMetadata.enrichmentCandidate;
    result.enrichmentError = portalMetadata.enrichmentError;
    result.normalizedItemCount = portalMetadata.normalizedItemCount;
    result.normalizedItemsEstimatedTotalValue = portalMetadata.normalizedItemsEstimatedTotalValue;
    result.normalizedItemsQuality = portalMetadata.normalizedItemsQuality;
    result.processingStage = portalMetadata.processingStage;
    result.lastProcessedAt = portalMetadata.lastProcessedAt?.toISOString() ?? null;
    result.documents = mergePortalDocumentLinks(result.documents, portalMetadata.portalRawMetadata);
  }

  if (normalizedPortalItems.length > 0) {
    result.portalItems = normalizedPortalItems.map(mapNormalizedOpportunityItemToRadarDetailItem);
    result.portalItemSummary = buildRadarDetailSummary(result.portalItems);
  }

  void inferRadarCatalogCodes(result.items).then((enrichedItems) => {
    result.items = enrichedItems;
    writeRadarDetailCache(control, result);
  }).catch(() => undefined);

  void inferRadarCatalogCodes(result.portalItems).then((enrichedPortalItems) => {
    result.portalItems = enrichedPortalItems;
    writeRadarDetailCache(control, result);
  }).catch(() => undefined);

  // Backfill do índice com o valor estimado descoberto no detalhe PNCP,
  // para que futuras listagens não fiquem penduradas em "Valor sigiloso".
  const backfillUpdate: {
    valorTotalEstimado?: number;
    dataEncerramentoProposta?: Date;
  } = {};
  if (
    detail?.valorTotalEstimado != null
    && indexed?.valorTotalEstimado == null
    && typeof detail.valorTotalEstimado === "number"
    && Number.isFinite(detail.valorTotalEstimado)
  ) {
    backfillUpdate.valorTotalEstimado = detail.valorTotalEstimado;
  }
  if (
    detail?.dataEncerramentoProposta
    && indexed?.dataEncerramentoProposta == null
    && !Number.isNaN(new Date(detail.dataEncerramentoProposta).getTime())
  ) {
    backfillUpdate.dataEncerramentoProposta = new Date(detail.dataEncerramentoProposta);
  }

  void prisma.radarOpportunityIndex
    .update({
      where: {
        numeroControlePncp: control
      },
      data: {
        source: "PNCP",
        confidence: "HIGH",
        sourceUrl: result.sourceUrl,
        sourceRawText: result.sourceRawText,
        externalProcessNumber: result.externalProcessNumber,
        externalPortalName: result.externalPortalName,
        editalAvailable: result.editalAvailable,
        possibleDuplicateOf: null,
        duplicateCandidate: false,
        duplicateReason: null,
        duplicateScore: null,
        lastProcessedAt: new Date(),
        ...(Object.keys(backfillUpdate).length > 0 ? backfillUpdate : {})
      }
    })
    .catch(() => undefined);

  writeRadarDetailCache(control, result);
  return result;
}

function mapPncpFileToDocumentLink(file: PncpFileReference): RadarOpportunityDocumentLink | null {
  const safeUrl = normalizeSafeExternalUrl(file.url);

  if (!safeUrl) {
    return null;
  }

  const sequencialDocumento = resolvePncpFileSequencialDocumento(file);

  const title =
    normalizeTextOrNull(file.titulo) ??
    normalizeTextOrNull(file.tipoDocumentoNome) ??
    `Documento ${sequencialDocumento ?? ""}`.trim();

  return {
    title,
    type: normalizeTextOrNull(file.tipoDocumentoNome),
    url: safeUrl,
    sequencialArquivo: sequencialDocumento
  };
}

function mapPncpFilesToDocumentLinks(files: PncpFileReference[]) {
  const seenDocumentUrls = new Set<string>();

  return files
    .map((file) => mapPncpFileToDocumentLink(file))
    .filter((file): file is RadarOpportunityDocumentLink => file !== null)
    .filter((file) => {
      if (seenDocumentUrls.has(file.url)) {
        return false;
      }

      seenDocumentUrls.add(file.url);
      return true;
    });
}

function mapPersistedAttachmentsToDocumentLinks(attachments: PncpPersistedAttachment[]) {
  return attachments.map((attachment) => {
    const persistedSequencialDocumento = Number(attachment.id.split(":").at(-1)) || undefined;

    return {
      title: attachment.originalName,
      type: attachment.documentType,
      url: attachment.downloadUrl,
      sequencialArquivo: resolvePncpFileSequencialDocumento({
        url: attachment.downloadUrl,
        sequencialDocumento: persistedSequencialDocumento
      }),
      isPrimary: attachment.isPrimary,
      downloadStatus: attachment.downloadStatus,
      storageKey: attachment.storageKey
    };
  });
}

function mergePortalDocumentLinks(
  documents: RadarOpportunityDocumentLink[],
  portalRawMetadata: Prisma.JsonValue | null
) {
  const portalDocuments = extractPortalDocumentLinks(portalRawMetadata);
  if (portalDocuments.length === 0) {
    return documents;
  }

  const seenUrls = new Set(documents.map((document) => document.url));
  return [
    ...documents,
    ...portalDocuments.filter((document) => {
      if (seenUrls.has(document.url)) {
        return false;
      }
      seenUrls.add(document.url);
      return true;
    })
  ];
}

function extractPortalDocumentLinks(portalRawMetadata: Prisma.JsonValue | null): RadarOpportunityDocumentLink[] {
  if (!portalRawMetadata || typeof portalRawMetadata !== "object" || Array.isArray(portalRawMetadata)) {
    return [];
  }

  const metadata = portalRawMetadata as Record<string, unknown>;
  const documentRows = Array.isArray(metadata.documents) ? metadata.documents : [];
  const documentLinks = documentRows
    .map((row): RadarOpportunityDocumentLink | null => {
      if (!row || typeof row !== "object" || Array.isArray(row)) {
        return null;
      }
      const document = row as Record<string, unknown>;
      const url = typeof document.url === "string" ? normalizeSafeExternalUrl(document.url) : null;
      if (!url) {
        return null;
      }

      return {
        title:
          typeof document.nome === "string"
            ? document.nome
            : typeof document.tituloDocumento === "string"
              ? document.tituloDocumento
              : "Documento do portal",
        type: typeof document.tipo === "string" ? document.tipo : "Portal",
        url,
        isPrimary: /edital/i.test(`${document.tipo ?? ""} ${document.nome ?? ""} ${document.tituloDocumento ?? ""}`)
      } satisfies RadarOpportunityDocumentLink;
    })
    .filter((document): document is RadarOpportunityDocumentLink => document !== null);

  if (documentLinks.length > 0) {
    return documentLinks;
  }

  const editalLinks = Array.isArray(metadata.editalLinks) ? metadata.editalLinks : [];
  return editalLinks
    .map((url) => (typeof url === "string" ? normalizeSafeExternalUrl(url) : null))
    .filter((url): url is string => Boolean(url))
    .map((url, index) => ({
      title: index === 0 ? "Edital do portal" : `Anexo do portal ${index + 1}`,
      type: "Portal",
      url,
      isPrimary: index === 0
    }));
}

function mapNormalizedOpportunityItemToRadarDetailItem(item: {
  id: string;
  itemNumber: string | null;
  description: string;
  quantity: number | null;
  unit: string | null;
  estimatedUnitValue: number | null;
  estimatedTotalValue: number | null;
  catmatCode: string | null;
  catserCode: string | null;
  catalogCodeSource: string | null;
  catalogCodeConfidence: string | null;
  requirementFlags: Prisma.JsonValue;
  itemDataQuality: OpportunityItemDataQuality;
  rawMetadata: Prisma.JsonValue;
}): RadarOpportunityDetailItem {
  const parsedItemNumber = parseLooseNumber(item.itemNumber);
  const rawMeta = (item.rawMetadata ?? {}) as Record<string, unknown>;
  return {
    id: item.id,
    itemNumber: parsedItemNumber != null ? Math.trunc(parsedItemNumber) : null,
    description: item.description,
    additionalInfo: null,
    quantity: item.quantity,
    unit: item.unit,
    estimatedUnitValue: item.estimatedUnitValue,
    estimatedTotalValue: item.estimatedTotalValue,
    judgmentCriteria: null,
    status: null,
    hasPublishedResult: false,
    reference: null,
    requirementFlags: item.requirementFlags,
    itemDataQuality: item.itemDataQuality,
    catmatCode:
      (rawMeta.selectedCatmatCode as string | null) ??
      item.catmatCode ??
      (rawMeta.catmatCode as string | null) ??
      null,
    catserCode:
      (rawMeta.selectedCatserCode as string | null) ??
      item.catserCode ??
      (rawMeta.catserCode as string | null) ??
      null,
    catalogCodeSource:
      (rawMeta.catalogCodeSource as string | null) ??
      item.catalogCodeSource ??
      null,
    catalogCodeConfidence:
      (rawMeta.catalogCodeConfidence as string | null) ??
      item.catalogCodeConfidence ??
      null,
  };
}

export function buildOpportunityCaseName(item: {
  numeroControlePNCP: string;
  objetoCompra?: unknown;
  numeroCompra?: string;
  modalidadeNome?: string;
}) {
  const base = item.numeroCompra?.trim() ? item.numeroCompra.trim() : item.numeroControlePNCP.trim();
  const objectSnippet =
    typeof item.objetoCompra === "string" || typeof item.objetoCompra === "number" || typeof item.objetoCompra === "boolean"
      ? normalizeOpportunityObject(String(item.objetoCompra), {
          modality: item.modalidadeNome ?? null,
          publicBiddingLabel: item.numeroCompra ?? null
        }).summary
      : "";

  if (!objectSnippet) {
    return base;
  }

  return objectSnippet;
}

export function resolvePublicIdentityFromPurchaseDetail(
  detail: PncpPurchaseDetail,
  options?: {
    pncpVisibleTitle?: string | null;
    pncpHtml?: string | null;
  }
) {
  return resolvePublicBiddingIdentity({
    pncpApiData: detail as unknown as Record<string, unknown>,
    pncpVisibleTitle: options?.pncpVisibleTitle,
    pncpHtml: options?.pncpHtml,
    objectText: detail.objetoCompra,
    modalidadeNome: detail.modalidadeNome,
    modalidadeId: detail.modalidadeId,
    numeroCompra: detail.numeroCompra,
    anoCompra: detail.anoCompra,
    sequencialCompra: detail.sequencialCompra,
    numeroControlePNCP: detail.numeroControlePNCP,
    tipoInstrumentoConvocatorioNome: detail.tipoInstrumentoConvocatorioNome,
    tipoInstrumentoConvocatorioCodigo: detail.tipoInstrumentoConvocatorioCodigo
  });
}

export function mapPurchaseDetailToRadarOpportunity(
  detail: PncpPurchaseDetail,
  options?: {
    objectSummaryLimit?: number;
    fallbackControl?: string;
  }
): RadarOpportunity {
  const controlNumber = (detail.numeroControlePNCP ?? options?.fallbackControl ?? "").trim();
  const summaryLimit =
    Number.isFinite(Number(options?.objectSummaryLimit)) && Number(options?.objectSummaryLimit) > 0
      ? Math.trunc(Number(options?.objectSummaryLimit))
      : 500;
  const normalizedObject = normalizeOpportunityObject(detail.objetoCompra ?? "", {
    modality: detail.modalidadeNome,
    publicBiddingLabel: detail.numeroCompra ?? null
  });
  const publicIdentity = resolvePublicIdentityFromPurchaseDetail(detail);

  return {
    numeroControlePncp: controlNumber,
    source: "PNCP",
    confidence: "HIGH",
    procurementNumber: detail.numeroCompra ?? null,
    publicBiddingLabel: publicIdentity.publicBiddingLabel,
    publicBiddingNumber: publicIdentity.publicBiddingNumber,
    publicBiddingYear: publicIdentity.publicBiddingYear,
    publicBiddingModality: publicIdentity.publicBiddingModality,
    publicBiddingType: publicIdentity.publicBiddingType,
    publicBiddingIdentitySource: publicIdentity.source,
    publicBiddingIdentityConfidence: publicIdentity.confidence,
    pncpControlNumber: publicIdentity.pncpControlNumber ?? controlNumber,
    pncpVisibleTitle: null,
    caseName: buildOpportunityCaseName(detail),
    agency:
      detail.orgaoEntidade?.razaoSocial ?? detail.unidadeOrgao?.nomeUnidade ?? "Orgao nao informado",
    uf: detail.unidadeOrgao?.ufSigla ?? null,
    city: detail.unidadeOrgao?.municipioNome ?? null,
    modality: detail.modalidadeNome ?? null,
    objectRaw: normalizedObject.raw || null,
    objectClean: normalizedObject.clean,
    objectSummary: normalizedObject.summary.slice(0, summaryLimit),
    objectCategory: normalizedObject.category ?? null,
    objectSubtype: normalizedObject.subtype ?? null,
    objectRemovedPrefix: normalizedObject.removedPrefix ?? null,
    estimatedValue: typeof detail.valorTotalEstimado === "number" ? detail.valorTotalEstimado : null,
    publishedAt: detail.dataPublicacaoPncp ?? null,
    openingAt: detail.dataAberturaProposta ?? null,
    closingAt: detail.dataEncerramentoProposta ?? null,
    status: sanitizePublicStatus(detail.situacaoCompraNome),
    pncpUrl: buildPncpOpportunityUrl(controlNumber),
    sourceUrl: buildPncpOpportunityUrl(controlNumber),
    sourceRawText: normalizedObject.raw || null,
    externalProcessNumber: normalizeTextOrNull(detail.processo ?? detail.numeroCompra),
    externalPortalName: "PNCP",
    editalAvailable: true,
    possibleDuplicateOf: null,
    duplicateCandidate: false,
    duplicateReason: null,
    duplicateScore: null,
    portalStatus: "PENDING",
    portalSourceName: null,
    portalSourceUrl: null,
    portalRawMetadata: null,
    portalEnrichedAt: null,
    enrichmentCandidate: null,
    enrichmentError: null,
    normalizedItemCount: 0,
    normalizedItemsEstimatedTotalValue: null,
    normalizedItemsQuality: null,
    processingStage: "BASIC",
    lastProcessedAt: new Date().toISOString(),
    processUrl: normalizeSafeExternalUrl(detail.linkProcessoEletronico ?? detail.linkSistemaOrigem)
  };
}

function collectItemReference(
  results: PncpPurchaseItemResult[]
): RadarOpportunityItemReference | null {
  if (results.length === 0) {
    return null;
  }

  const unitValues = results
    .map((result) => parseLooseNumber(result.valorUnitarioHomologado))
    .filter((value): value is number => value !== null);
  const uniqueSuppliers = new Set(
    results
      .map((result) => (result.niFornecedor ?? result.nomeRazaoSocialFornecedor ?? "").trim())
      .filter((value) => value.length > 0)
  );
  const resultDates = results
    .map((result) => parsePncpDateTime(result.dataResultado))
    .filter((value): value is Date => value instanceof Date && !Number.isNaN(value.getTime()))
    .sort((left, right) => right.getTime() - left.getTime());

  const averageUnitValue =
    unitValues.length > 0
      ? Number(
          (unitValues.reduce((accumulator, current) => accumulator + current, 0) / unitValues.length).toFixed(2)
        )
      : null;

  return {
    resultCount: results.length,
    suppliersCount: uniqueSuppliers.size,
    averageUnitValue,
    minimumUnitValue: unitValues.length > 0 ? Math.min(...unitValues) : null,
    maximumUnitValue: unitValues.length > 0 ? Math.max(...unitValues) : null,
    latestResultAt: resultDates[0]?.toISOString() ?? null
  };
}

export function mapPurchaseItemToRadarDetailItem(
  item: PncpPurchaseItem,
  resultsByItemNumber: Map<number, PncpPurchaseItemResult[]>
): RadarOpportunityDetailItem | null {
  const itemNumberRaw = parseLooseNumber(item.numeroItem);
  const itemNumber = itemNumberRaw != null ? Math.trunc(itemNumberRaw) : null;
  const quantity = parseLooseNumber(item.quantidade);
  const estimatedUnitValue = parseLooseNumber(item.valorUnitarioEstimado);
  const parsedEstimatedTotalValue = parseLooseNumber(item.valorTotal);
  const fallbackTotalValue =
    quantity != null && estimatedUnitValue != null
      ? Number((quantity * estimatedUnitValue).toFixed(2))
      : null;
  const estimatedTotalValue = parsedEstimatedTotalValue ?? fallbackTotalValue;
  const reference = itemNumber != null ? collectItemReference(resultsByItemNumber.get(itemNumber) ?? []) : null;
  const description = normalizeTextOrNull(item.descricao);
  const catalogCode = normalizeTextOrNull(item.catalogoCodigoItem);
  const materialOuServico = normalizeTextOrNull(item.materialOuServico)?.toUpperCase() ?? null;
  const catmatCode = materialOuServico === "M" ? catalogCode : null;
  const catserCode = materialOuServico === "S" ? catalogCode : null;

  if (!description) {
    return null;
  }

  return {
    itemNumber,
    description,
    additionalInfo: normalizeTextOrNull(item.informacaoComplementar),
    quantity,
    unit: normalizeTextOrNull(item.unidadeMedida),
    estimatedUnitValue,
    estimatedTotalValue,
    judgmentCriteria: normalizeTextOrNull(item.criterioJulgamentoNome),
    status: normalizeTextOrNull(item.situacaoCompraItem),
    hasPublishedResult: item.temResultado === true || (reference?.resultCount ?? 0) > 0,
    reference,
    catmatCode,
    catserCode,
    catalogCodeSource: catalogCode ? "PNCP_ITEM" : null,
    catalogCodeConfidence: catalogCode ? "HIGH" : null
  };
}

function buildRadarCatalogInferenceQuery(item: Pick<RadarOpportunityDetailItem, "description" | "additionalInfo">) {
  return [item.description, item.additionalInfo]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join(" ")
    .replace(/\s+/g, " ")
    .trim();
}

function normalizeCatalogInferenceSelection(
  suggestions: Awaited<ReturnType<typeof searchCatalogSuggestions>>,
  preferredType: "CATMAT" | "CATSER" | null
) {
  const ranked = [...suggestions]
    .filter((suggestion) => suggestion.score >= radarCatalogInferenceMinScore)
    .sort((left, right) => right.score - left.score);

  if (ranked.length === 0) {
    return null;
  }

  if (preferredType) {
    const preferredMatch = ranked.find((suggestion) => suggestion.type === preferredType);
    if (preferredMatch) {
      return preferredMatch;
    }
  }

  return ranked[0] ?? null;
}

function determinePreferredCatalogType(item: Pick<RadarOpportunityDetailItem, "description" | "additionalInfo">) {
  const text = `${item.description} ${item.additionalInfo ?? ""}`.toLowerCase();
  if (/(\bservi[çc]o\b|\bassistencia\b|\bsuporte\b|\bmanutencao\b|\btreinamento\b)/i.test(text)) {
    return "CATSER" as const;
  }
  if (/(\bmaterial\b|\binsumo\b|\bequipamento\b|\bproduto\b|\baquisicao\b)/i.test(text)) {
    return "CATMAT" as const;
  }
  return null;
}

async function inferRadarCatalogCodeForItem(item: RadarOpportunityDetailItem) {
  if (item.catmatCode || item.catserCode) {
    return item;
  }

  const query = buildRadarCatalogInferenceQuery(item);
  if (query.length < 3) {
    return item;
  }

  const cacheKey = query.toLowerCase();
  let selectionPromise = radarCatalogInferenceCache.get(cacheKey);

  if (!selectionPromise) {
    selectionPromise = (async () => {
      const suggestions = await searchCatalogSuggestions(query, 6);
      return normalizeCatalogInferenceSelection(suggestions, determinePreferredCatalogType(item));
    })().catch((error) => {
      // Remove from cache on rejection so future calls can retry
      radarCatalogInferenceCache.delete(cacheKey);
      throw error;
    });
    radarCatalogInferenceCache.set(cacheKey, selectionPromise);
  }

  const selection = await selectionPromise;
  if (!selection) {
    return item;
  }

  return {
    ...item,
    catmatCode: selection.type === "CATMAT" ? String(selection.code) : null,
    catserCode: selection.type === "CATSER" ? String(selection.code) : null,
    catalogCodeSource: item.catalogCodeSource ?? "INFERRED",
    catalogCodeConfidence: selection.score >= 88 ? "HIGH" : selection.score >= 78 ? "MEDIUM" : "LOW"
  };
}

async function inferRadarCatalogCodes(items: RadarOpportunityDetailItem[]) {
  const indexes: number[] = [];

  for (let index = 0; index < items.length; index += 1) {
    if (items[index]?.catmatCode || items[index]?.catserCode) {
      continue;
    }

    indexes.push(index);
    if (indexes.length >= radarCatalogInferenceLimit) {
      break;
    }
  }

  if (indexes.length === 0) {
    return items;
  }

  const enrichedItems = [...items];
  const inferredEntries = await Promise.all(
    indexes.map(async (index) => {
      const item = enrichedItems[index];
      if (!item) {
        return null;
      }

      const inferredItem = await inferRadarCatalogCodeForItem(item);
      return inferredItem === item ? null : { index, inferredItem };
    })
  );

  for (const entry of inferredEntries) {
    if (!entry) {
      continue;
    }
    enrichedItems[entry.index] = entry.inferredItem;
  }

  return enrichedItems;
}

export function buildRadarDetailSummary(items: RadarOpportunityDetailItem[]): RadarOpportunityDetailSummary {
  const totalEstimatedValues = items
    .map((item) => item.estimatedTotalValue)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));
  const referenceAverageValues = items
    .map((item) => item.reference?.averageUnitValue ?? null)
    .filter((value): value is number => typeof value === "number" && Number.isFinite(value));

  return {
    itemsCount: items.length,
    totalEstimatedItemsValue:
      totalEstimatedValues.length > 0
        ? Number(totalEstimatedValues.reduce((accumulator, current) => accumulator + current, 0).toFixed(2))
        : null,
    itemsWithPublishedResult: items.filter((item) => item.hasPublishedResult).length,
    averageReferenceUnitValue:
      referenceAverageValues.length > 0
        ? Number(
            (
              referenceAverageValues.reduce((accumulator, current) => accumulator + current, 0) /
              referenceAverageValues.length
            ).toFixed(2)
          )
        : null,
    itemDataQuality: resolveRadarItemsQuality(items)
  };
}

function resolveRadarItemsQuality(items: Array<Pick<RadarOpportunityDetailItem, "description" | "quantity" | "unit" | "estimatedUnitValue" | "estimatedTotalValue" | "itemDataQuality">>) {
  const explicitQuality = items
    .map((item) => item.itemDataQuality ?? null)
    .filter((quality): quality is OpportunityItemDataQuality => quality !== null);
  if (explicitQuality.length > 0) {
    if (explicitQuality.filter((quality) => quality === "HIGH").length / explicitQuality.length >= 0.7) return "HIGH";
    if (explicitQuality.filter((quality) => quality !== "LOW").length / explicitQuality.length >= 0.7) return "MEDIUM";
    return "LOW";
  }

  if (items.length === 0) {
    return null;
  }

  const scored = items.map((item) => {
    const hasDescription = Boolean(item.description?.trim());
    const hasQuantity = typeof item.quantity === "number" && item.quantity > 0;
    const hasUnit = Boolean(item.unit?.trim());
    const hasValue =
      (typeof item.estimatedUnitValue === "number" && item.estimatedUnitValue > 0) ||
      (typeof item.estimatedTotalValue === "number" && item.estimatedTotalValue > 0);
    if (hasDescription && hasQuantity && hasUnit && hasValue) return "HIGH";
    if (hasDescription && (hasQuantity || hasUnit)) return "MEDIUM";
    return "LOW";
  });
  if (scored.filter((quality) => quality === "HIGH").length / scored.length >= 0.7) return "HIGH";
  if (scored.filter((quality) => quality !== "LOW").length / scored.length >= 0.7) return "MEDIUM";
  return "LOW";
}

export function mapPurchaseDetailToRadarOpportunityDetail(
  detail: PncpPurchaseDetail,
  options?: {
    objectSummaryLimit?: number;
    fallbackControl?: string;
    items?: PncpPurchaseItem[];
    itemResultsByItemNumber?: Map<number, PncpPurchaseItemResult[]>;
    files?: PncpFileReference[];
    attachmentCollection?: PncpAttachmentCollection | null;
    warnings?: string[];
  }
): RadarOpportunityDetail {
  const base = mapPurchaseDetailToRadarOpportunity(detail, options);
  const resultsByItemNumber = options?.itemResultsByItemNumber ?? new Map<number, PncpPurchaseItemResult[]>();
  const items = (options?.items ?? [])
    .map((item) => mapPurchaseItemToRadarDetailItem(item, resultsByItemNumber))
    .filter((item): item is RadarOpportunityDetailItem => item !== null)
    .sort((left, right) => {
      if (left.itemNumber == null && right.itemNumber == null) {
        return 0;
      }

      if (left.itemNumber == null) {
        return 1;
      }

      if (right.itemNumber == null) {
        return -1;
      }

      return left.itemNumber - right.itemNumber;
    });

  const documents = options?.attachmentCollection
    ? mapPersistedAttachmentsToDocumentLinks(options.attachmentCollection.attachments)
    : mapPncpFilesToDocumentLinks(options?.files ?? []);

  return {
    ...base,
    editalAvailable: documents.length > 0,
    items,
    portalItems: [],
    summary: buildRadarDetailSummary(items),
    portalItemSummary: buildRadarDetailSummary([]),
    documents,
    warnings: [...new Set((options?.warnings ?? []).filter((warning) => warning.trim().length > 0))]
  };
}

export function mapIndexedOpportunityToPurchaseDetail(
  item: {
    numeroControlePncp: string;
    anoCompra: number | null;
    sequencialCompra: number | null;
    procurementNumber: string | null;
    processo: string | null;
    objetoCompra: string | null;
    modalidadeNome: string | null;
    valorTotalEstimado: number | null;
    dataPublicacaoPncp: Date | null;
    dataAberturaProposta: Date | null;
    dataEncerramentoProposta: Date | null;
    situacaoCompraNome: string | null;
    linkSistemaOrigem: string | null;
    linkProcessoEletronico: string | null;
    cnpj: string | null;
    agency: string | null;
    uf: string | null;
    city: string | null;
  },
  parsedControl: {
    cnpj: string;
    sequencial: string | number;
    ano: string | number;
  }
): PncpPurchaseDetail {
  return {
    numeroControlePNCP: item.numeroControlePncp,
    anoCompra: item.anoCompra ?? Number(parsedControl.ano),
    sequencialCompra: item.sequencialCompra ?? Number(parsedControl.sequencial),
    numeroCompra: item.procurementNumber ?? undefined,
    processo: item.processo ?? undefined,
    objetoCompra: item.objetoCompra ?? undefined,
    modalidadeNome: item.modalidadeNome ?? undefined,
    valorTotalEstimado: item.valorTotalEstimado,
    dataPublicacaoPncp: item.dataPublicacaoPncp?.toISOString(),
    dataAberturaProposta: item.dataAberturaProposta?.toISOString(),
    dataEncerramentoProposta: item.dataEncerramentoProposta?.toISOString(),
    situacaoCompraNome: item.situacaoCompraNome ?? undefined,
    linkSistemaOrigem: item.linkSistemaOrigem,
    linkProcessoEletronico: item.linkProcessoEletronico,
    orgaoEntidade: {
      cnpj: item.cnpj ?? parsedControl.cnpj,
      razaoSocial: item.agency ?? undefined
    },
    unidadeOrgao: {
      ufSigla: item.uf ?? undefined,
      municipioNome: item.city ?? undefined,
      nomeUnidade: item.agency ?? undefined
    }
  };
}
