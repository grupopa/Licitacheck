import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { lookup } from "node:dns/promises";
import {
  mkdir,
  mkdtemp,
  readdir,
  readFile,
  rm,
  stat,
  writeFile
} from "node:fs/promises";
import { isIP } from "node:net";
import os from "node:os";
import path from "node:path";
import { path7za } from "7zip-bin";
import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { fetchJson } from "@/server/providers/shared/http-client";
import {
  createAnalysis,
  ingestDocumentFromBuffer,
  rerunAnalysis
} from "@/server/services/analysis-service";

const radarLogger = logger.child({
  scope: "radar-opportunity-service"
});

const defaultModalityIds = [4, 5, 6, 7, 8, 9, 13];
const maxDocumentsToDownload = 20;
const maxExtractedFilesPerArchive = 40;
const maxRemoteDownloadBytes = 12 * 1024 * 1024;
const maxExtractedArchiveBytes = 18 * 1024 * 1024;
const maxExtractedFileBytes = 8 * 1024 * 1024;
const remoteDownloadTimeoutMs = 12_000;
const archiveExtractionTimeoutMs = 25_000;
const radarPageFetchSize = 20;
const radarRetryPageSize = 12;
const radarPagesPerModality = 2;
const radarRequestTimeoutMs = 12_000;
const radarSearchCacheTtlMs = 180_000;
const radarPersistentCacheTtlMs = 1000 * 60 * 10;
const radarSearchCache = new Map<string, { expiresAt: number; result: RadarSearchResult }>();
const radarSearchCacheMaxEntries = 120;
const trustedResolvedHostCache = new Map<string, { allowed: boolean; expiresAt: number }>();
const trustedResolvedHostCacheTtlMs = 5 * 60 * 1000;
let lastRadarPersistentCachePruneAt = 0;

const pncpModalityMatchers: Array<{
  tokens: string[];
  modalityIds: number[];
}> = [
  {
    tokens: ["pregao"],
    modalityIds: [6, 7]
  },
  {
    tokens: ["concorrencia"],
    modalityIds: [4, 5]
  },
  {
    tokens: ["dispensa"],
    modalityIds: [8]
  },
  {
    tokens: ["inexigibilidade"],
    modalityIds: [9]
  },
  {
    tokens: ["leilao"],
    modalityIds: [13]
  },
  {
    tokens: ["concurso"],
    modalityIds: [3]
  },
  {
    tokens: ["dialogo competitivo"],
    modalityIds: [2]
  }
];

type RadarSearchInput = {
  query?: string;
  uf?: string;
  ufs?: string[];
  city?: string;
  modality?: string;
  modalities?: string[];
  daysBack: number;
  page: number;
  pageSize: number;
};

type PncpSearchResponse = {
  data?: PncpSearchItem[];
  totalRegistros?: number;
  totalPaginas?: number;
};

type PncpSearchItem = {
  numeroControlePNCP: string;
  anoCompra: number;
  sequencialCompra: number;
  numeroCompra?: string;
  processo?: string;
  objetoCompra?: string;
  modalidadeNome?: string;
  valorTotalEstimado?: number | null;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  linkSistemaOrigem?: string | null;
  linkProcessoEletronico?: string | null;
  situacaoCompraNome?: string;
  orgaoEntidade?: {
    cnpj?: string;
    razaoSocial?: string;
  };
  unidadeOrgao?: {
    ufSigla?: string;
    municipioNome?: string;
    nomeUnidade?: string;
  };
};

type PncpPurchaseDetail = {
  numeroControlePNCP: string;
  anoCompra: number;
  sequencialCompra: number;
  numeroCompra?: string;
  processo?: string;
  objetoCompra?: string;
  modalidadeNome?: string;
  valorTotalEstimado?: number | null;
  dataPublicacaoPncp?: string;
  dataAberturaProposta?: string;
  dataEncerramentoProposta?: string;
  linkSistemaOrigem?: string | null;
  linkProcessoEletronico?: string | null;
  orgaoEntidade?: {
    cnpj?: string;
    razaoSocial?: string;
  };
  unidadeOrgao?: {
    ufSigla?: string;
    municipioNome?: string;
    nomeUnidade?: string;
  };
};

type PncpFileReference = {
  url: string;
  titulo?: string;
  tipoDocumentoNome?: string;
  tipoDocumentoId?: number;
  sequencialDocumento?: number;
};

export type RadarOpportunity = {
  numeroControlePncp: string;
  procurementNumber: string | null;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectSummary: string;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  closingAt: string | null;
  status: string | null;
  pncpUrl: string;
  processUrl: string | null;
};

export type RadarSearchResult = {
  items: RadarOpportunity[];
  total: number;
  page: number;
  pageSize: number;
};

export type RadarImportResult = {
  analysisId: string;
  importedFiles: number;
  warnings: string[];
  pncpUrl: string;
};

export async function searchRadarOpportunities(
  input: RadarSearchInput
): Promise<RadarSearchResult> {
  pruneRadarSearchCache();
  const selectedModalityIds = resolveModalityIdsForRadarSearch(input);

  const cacheKey = JSON.stringify({
    query: (input.query ?? "").trim().toLowerCase(),
    uf: (input.uf ?? "").trim().toUpperCase(),
    ufs: (input.ufs ?? []).map((value) => value.trim().toUpperCase()).sort(),
    city: (input.city ?? "").trim().toLowerCase(),
    modality: (input.modality ?? "").trim().toLowerCase(),
    modalities: (input.modalities ?? [])
      .map((value) => normalizeLooseText(value))
      .sort(),
    modalityIds: selectedModalityIds,
    daysBack: input.daysBack,
    page: input.page,
    pageSize: input.pageSize
  });

  const cached = radarSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  try {
    await pruneRadarPersistentCacheIfNeeded();
  } catch (error) {
    radarLogger.warn("Radar persistent cache prune failed.", { error });
  }
  const persistentScope = buildRadarPersistentScope(input, selectedModalityIds);
  let scopedItems: PncpSearchItem[] = [];

  try {
    scopedItems = await readRadarPersistentCache(persistentScope.cacheKey);
  } catch (error) {
    radarLogger.warn("Radar persistent cache read failed.", {
      cacheKey: persistentScope.cacheKey,
      error
    });
  }

  if (scopedItems.length === 0) {
    const now = new Date();
    const startDate = new Date(now);
    startDate.setDate(startDate.getDate() - input.daysBack);
    const formattedStartDate = formatPncpDate(startDate);
    const formattedEndDate = formatPncpDate(now);
    let successfulRequests = 0;

    const pageRequests = selectedModalityIds.flatMap((modalityId) =>
      Array.from({ length: radarPagesPerModality }, (_, index) => ({
        modalityId,
        page: index + 1
      }))
    );

    const responses = await Promise.all(
      pageRequests.map(({ modalityId, page }) =>
        fetchRadarListingPageWithRetry({
          modalityId,
          startDate: formattedStartDate,
          endDate: formattedEndDate,
          page,
          pageSize: radarPageFetchSize
        })
          .then((response) => {
            successfulRequests += 1;
            return response;
          })
          .catch((error) => {
            radarLogger.warn("PNCP radar request failed for modality page.", {
              modalityId,
              page,
              error
            });
            return { data: [] } satisfies PncpSearchResponse;
          })
      )
    );

    const merged = responses.flatMap((response) => response.data ?? []);
    const deduped = dedupeByControlNumber(merged);
    scopedItems = deduped.filter((item) => matchesRadarScopeFilter(item, input));

    if (successfulRequests > 0) {
      try {
        await writeRadarPersistentCache({
          ...persistentScope,
          items: scopedItems
        });
      } catch (error) {
        radarLogger.warn("Radar persistent cache write failed.", {
          cacheKey: persistentScope.cacheKey,
          error
        });
      }
    } else {
      try {
        const staleItems = await readRadarPersistentCache(persistentScope.cacheKey, {
          allowExpired: true
        });

        if (staleItems.length > 0) {
          scopedItems = staleItems.filter((item) => matchesRadarScopeFilter(item, input));
          radarLogger.warn("Using stale radar cache due PNCP request failures.", {
            cacheKey: persistentScope.cacheKey,
            itemCount: scopedItems.length
          });
        }
      } catch (error) {
        radarLogger.warn("Radar stale cache fallback failed.", {
          cacheKey: persistentScope.cacheKey,
          error
        });
      }
    }
  }

  const nowTimestamp = Date.now();
  const filtered = scopedItems.filter(
    (item) => matchesRadarFilter(item, input) && isActiveRadarOpportunity(item, nowTimestamp)
  );
  const sorted = filtered.sort((left, right) => {
    const leftDate = new Date(left.dataPublicacaoPncp ?? 0).getTime();
    const rightDate = new Date(right.dataPublicacaoPncp ?? 0).getTime();
    return rightDate - leftDate;
  });

  const offset = (input.page - 1) * input.pageSize;
  const pageItems = sorted.slice(offset, offset + input.pageSize);

  const result = {
    items: pageItems.map(mapSearchItemToRadarCard),
    total: sorted.length,
    page: input.page,
    pageSize: input.pageSize
  };

  radarSearchCache.set(cacheKey, {
    expiresAt: Date.now() + radarSearchCacheTtlMs,
    result
  });

  return result;
}

function pruneRadarSearchCache() {
  const now = Date.now();

  for (const [key, entry] of radarSearchCache.entries()) {
    if (entry.expiresAt <= now) {
      radarSearchCache.delete(key);
    }
  }

  if (radarSearchCache.size <= radarSearchCacheMaxEntries) {
    return;
  }

  const overflow = radarSearchCache.size - radarSearchCacheMaxEntries;
  const keysToDrop = [...radarSearchCache.keys()].slice(0, overflow);

  for (const key of keysToDrop) {
    radarSearchCache.delete(key);
  }
}

function buildRadarPersistentScope(input: RadarSearchInput, modalityIds: number[]) {
  const ufScope = buildScopeToken(
    input.ufs?.length ? input.ufs : input.uf ? [input.uf] : [],
    (value) => value.trim().toUpperCase()
  );
  const modalityScope = buildScopeToken(modalityIds.map((value) => String(value)), (value) =>
    value.trim()
  );

  return {
    ufScope,
    modalityScope,
    daysBack: input.daysBack,
    cacheKey: `UF:${ufScope}|MOD:${modalityScope}|DAYS:${input.daysBack}`
  };
}

function buildScopeToken(values: string[], normalizer: (value: string) => string) {
  const normalized = [...new Set(values.map(normalizer).filter(Boolean))].sort();
  if (normalized.length === 0) {
    return "_ALL_";
  }

  return normalized.join(",");
}

function resolveModalityIdsForRadarSearch(input: RadarSearchInput) {
  const selectedModalities = [
    ...(input.modalities ?? []),
    ...(input.modality ? [input.modality] : [])
  ]
    .map((value) => normalizeLooseText(value).trim())
    .filter(Boolean);

  if (selectedModalities.length === 0) {
    return [...defaultModalityIds];
  }

  const resolved = new Set<number>();

  for (const selected of selectedModalities) {
    for (const matcher of pncpModalityMatchers) {
      const matches = matcher.tokens.some((token) => selected.includes(token));
      if (!matches) {
        continue;
      }

      for (const modalityId of matcher.modalityIds) {
        resolved.add(modalityId);
      }
    }
  }

  if (resolved.size === 0) {
    return [...defaultModalityIds];
  }

  return [...resolved].sort((left, right) => left - right);
}

function buildRadarPncpSearchUrl(input: {
  modalityId: number;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
}) {
  return `https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao` +
    `?dataInicial=${input.startDate}` +
    `&dataFinal=${input.endDate}` +
    `&pagina=${input.page}` +
    `&tamanhoPagina=${input.pageSize}` +
    `&codigoModalidadeContratacao=${input.modalityId}`;
}

async function fetchRadarListingPageWithRetry(input: {
  modalityId: number;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
}) {
  const pageSizes = [...new Set([input.pageSize, radarRetryPageSize])];
  let lastError: unknown = null;

  for (const pageSize of pageSizes) {
    try {
      return await fetchJson<PncpSearchResponse>(
        buildRadarPncpSearchUrl({
          ...input,
          pageSize
        }),
        {
          provider: "pncp-radar",
          timeoutMs: radarRequestTimeoutMs
        }
      );
    } catch (error) {
      lastError = error;
    }
  }

  throw lastError ?? new Error("PNCP radar listing failed.");
}

async function readRadarPersistentCache(
  cacheKey: string,
  options?: {
    allowExpired?: boolean;
  }
) {
  const record = await prisma.radarSearchCache.findUnique({
    where: {
      cacheKey
    },
    select: {
      payload: true,
      expiresAt: true
    }
  });

  if (!record) {
    return [] as PncpSearchItem[];
  }

  if (!options?.allowExpired && record.expiresAt <= new Date()) {
    return [] as PncpSearchItem[];
  }

  if (!Array.isArray(record.payload)) {
    return [] as PncpSearchItem[];
  }

  return record.payload
    .filter((item): item is PncpSearchItem => {
      if (!item || typeof item !== "object") {
        return false;
      }

      const value = item as PncpSearchItem;
      return typeof value.numeroControlePNCP === "string" && value.numeroControlePNCP.length > 0;
    })
    .map((item) => item);
}

async function writeRadarPersistentCache(input: {
  cacheKey: string;
  ufScope: string;
  modalityScope: string;
  daysBack: number;
  items: PncpSearchItem[];
}) {
  await prisma.radarSearchCache.upsert({
    where: {
      cacheKey: input.cacheKey
    },
    update: {
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt: new Date(Date.now() + radarPersistentCacheTtlMs)
    },
    create: {
      cacheKey: input.cacheKey,
      ufScope: input.ufScope,
      modalityScope: input.modalityScope,
      daysBack: input.daysBack,
      itemCount: input.items.length,
      payload: input.items as unknown as Prisma.InputJsonValue,
      expiresAt: new Date(Date.now() + radarPersistentCacheTtlMs)
    }
  });
}

async function pruneRadarPersistentCacheIfNeeded() {
  const now = Date.now();
  if (now - lastRadarPersistentCachePruneAt < 1000 * 60 * 2) {
    return;
  }

  lastRadarPersistentCachePruneAt = now;
  await prisma.radarSearchCache.deleteMany({
    where: {
      expiresAt: {
        lte: new Date()
      }
    }
  });
}

function matchesRadarScopeFilter(item: PncpSearchItem, input: RadarSearchInput) {
  const normalizedModality = normalizeLooseText(item.modalidadeNome);
  const selectedUfs = new Set((input.ufs ?? []).map((value) => value.trim().toUpperCase()));
  const selectedModalities = (input.modalities ?? []).map((value) => normalizeLooseText(value));
  const uf = (item.unidadeOrgao?.ufSigla ?? "").toUpperCase();

  if (selectedUfs.size > 0) {
    if (!selectedUfs.has(uf)) {
      return false;
    }
  } else if (input.uf && uf !== input.uf.toUpperCase()) {
    return false;
  }

  if (selectedModalities.length > 0) {
    const matchesAnyModality = selectedModalities.some(
      (value) => value.length > 0 && normalizedModality.includes(value)
    );

    if (!matchesAnyModality) {
      return false;
    }
  } else if (input.modality && !normalizedModality.includes(normalizeLooseText(input.modality))) {
    return false;
  }

  return true;
}

export async function importRadarOpportunity(input: {
  userId: string;
  numeroControlePncp: string;
  notes?: string;
}): Promise<RadarImportResult> {
  const control = input.numeroControlePncp.trim();
  const parsedControl = parseNumeroControlePncp(control);

  if (!parsedControl) {
    throw new AppError({
      message: "Numero de controle oficial invalido para importacao.",
      code: "RADAR_INVALID_CONTROL",
      statusCode: 400
    });
  }

  const detail = await fetchJson<PncpPurchaseDetail>(
    `https://pncp.gov.br/api/consulta/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}`,
    {
      provider: "pncp-radar"
    }
  );

  const files = await fetchJson<PncpFileReference[]>(
    `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/arquivos`,
    {
      provider: "pncp-radar"
    }
  ).catch(() => []);

  const caseName = buildOpportunityCaseName(detail);
  const agency =
    detail.orgaoEntidade?.razaoSocial ??
    detail.unidadeOrgao?.nomeUnidade ??
    "Órgão não informado";
  const editalNumber = detail.numeroCompra || detail.processo || control;
  const sessionDate = pickSessionDate(detail);

  const sourceReferences = buildSourceReferences(detail, files);
  const analysis = await createAnalysis(input.userId, {
    kind: "OPPORTUNITY_SCOUT",
    caseName,
    agency,
    editalNumber,
    sessionDate,
    competitorCnpj: parsedControl.cnpj,
    notes:
      input.notes ||
      "Caso originado pelo Radar de oportunidades com leitura automática inicial.",
    sourceReferences
  });

  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "licitacheck-radar-"));
  const warnings: string[] = [];
  let importedFiles = 0;

  try {
    for (const file of files.slice(0, maxDocumentsToDownload)) {
      if (!file.url) {
        continue;
      }

      const downloaded = await downloadPncpFile(file.url, file.titulo);

      if (!downloaded) {
        warnings.push(`Falha ao baixar arquivo: ${file.titulo ?? file.url}`);
        continue;
      }

      const flattenedFiles = await normalizeDownloadedFile(downloaded, tempRoot, warnings);

      for (const flattened of flattenedFiles) {
        const mimeType = inferMimeType(flattened.fileName, flattened.contentType);

        if (!isSupportedUploadMimeType(mimeType)) {
          continue;
        }

        try {
          await ingestDocumentFromBuffer({
            userId: input.userId,
            analysisId: analysis.id,
            bucket: inferDocumentBucket(file, flattened.fileName),
            originalName: flattened.fileName,
            mimeType,
            buffer: flattened.buffer
          });
          importedFiles += 1;
        } catch (error) {
          warnings.push(`Arquivo ignorado por validação: ${flattened.fileName}`);
          radarLogger.warn("Radar file ingestion failed.", {
            analysisId: analysis.id,
            fileName: flattened.fileName,
            error
          });
        }
      }
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  }

  await rerunAnalysis(input.userId, analysis.id);

  return {
    analysisId: analysis.id,
    importedFiles,
    warnings: [...new Set(warnings)],
    pncpUrl: buildPncpOpportunityUrl(control)
  };
}

function mapSearchItemToRadarCard(item: PncpSearchItem): RadarOpportunity {
  return {
    numeroControlePncp: item.numeroControlePNCP,
    procurementNumber: item.numeroCompra ?? null,
    caseName: buildOpportunityCaseName(item),
    agency:
      item.orgaoEntidade?.razaoSocial ?? item.unidadeOrgao?.nomeUnidade ?? "Órgão não informado",
    uf: item.unidadeOrgao?.ufSigla ?? null,
    city: item.unidadeOrgao?.municipioNome ?? null,
    modality: item.modalidadeNome ?? null,
    objectSummary: (item.objetoCompra ?? "").slice(0, 420),
    estimatedValue: typeof item.valorTotalEstimado === "number" ? item.valorTotalEstimado : null,
    publishedAt: item.dataPublicacaoPncp ?? null,
    openingAt: item.dataAberturaProposta ?? null,
    closingAt: item.dataEncerramentoProposta ?? null,
    status: sanitizePublicStatus(item.situacaoCompraNome),
    pncpUrl: buildPncpOpportunityUrl(item.numeroControlePNCP),
    processUrl: normalizeSafeExternalUrl(
      item.linkProcessoEletronico ?? item.linkSistemaOrigem
    )
  };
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

function isActiveRadarOpportunity(item: PncpSearchItem, nowTimestamp: number) {
  const status = normalizeLooseText(item.situacaoCompraNome);
  const terminalStatusTokens = [
    "encerrad",
    "finalizad",
    "homologad",
    "cancelad",
    "revogad",
    "anulad",
    "fracassad",
    "desert"
  ];

  if (terminalStatusTokens.some((token) => status.includes(token))) {
    return false;
  }

  const closingTimestamp = parseDateTimestamp(item.dataEncerramentoProposta);
  if (closingTimestamp != null) {
    return closingTimestamp >= nowTimestamp;
  }

  const openingTimestamp = parseDateTimestamp(item.dataAberturaProposta);
  if (openingTimestamp != null) {
    return openingTimestamp >= nowTimestamp;
  }

  return true;
}

function parseDateTimestamp(value: string | undefined | null) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function matchesRadarFilter(item: PncpSearchItem, input: RadarSearchInput) {
  const normalizedQuery = normalizeLooseText(input.query);
  const normalizedObject = normalizeLooseText(item.objetoCompra);
  const normalizedAgency = normalizeLooseText(item.orgaoEntidade?.razaoSocial);
  const normalizedControl = normalizeLooseText(item.numeroControlePNCP);
  const normalizedCity = normalizeLooseText(item.unidadeOrgao?.municipioNome);
  const normalizedModality = normalizeLooseText(item.modalidadeNome);
  const selectedUfs = new Set((input.ufs ?? []).map((value) => value.trim().toUpperCase()));
  const selectedModalities = (input.modalities ?? []).map((value) => normalizeLooseText(value));
  const uf = (item.unidadeOrgao?.ufSigla ?? "").toUpperCase();

  if (
    normalizedQuery &&
    !normalizedObject.includes(normalizedQuery) &&
    !normalizedAgency.includes(normalizedQuery) &&
    !normalizedControl.includes(normalizedQuery)
  ) {
    return false;
  }

  if (selectedUfs.size > 0) {
    if (!selectedUfs.has(uf)) {
      return false;
    }
  } else if (input.uf && uf !== input.uf.toUpperCase()) {
    return false;
  }

  if (input.city && !normalizedCity.includes(normalizeLooseText(input.city))) {
    return false;
  }

  if (selectedModalities.length > 0) {
    const matchesAnyModality = selectedModalities.some(
      (value) => value.length > 0 && normalizedModality.includes(value)
    );

    if (!matchesAnyModality) {
      return false;
    }
  } else if (input.modality && !normalizedModality.includes(normalizeLooseText(input.modality))) {
    return false;
  }

  return true;
}

function parseNumeroControlePncp(value: string) {
  const match = value.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);

  if (!match) {
    return null;
  }

  return {
    cnpj: match[1],
    sequencial: Number(match[2]),
    ano: Number(match[3])
  };
}

function buildOpportunityCaseName(item: {
  numeroControlePNCP: string;
  objetoCompra?: string;
  numeroCompra?: string;
}) {
  const base = item.numeroCompra
    ? `Oportunidade ${item.numeroCompra}`
    : `Oportunidade ${item.numeroControlePNCP}`;
  const objectSnippet = (item.objetoCompra ?? "").trim().replace(/\s+/g, " ").slice(0, 72);

  if (!objectSnippet) {
    return base;
  }

  return `${base} - ${objectSnippet}`;
}

function pickSessionDate(detail: PncpPurchaseDetail) {
  const sourceDate =
    detail.dataAberturaProposta ?? detail.dataEncerramentoProposta ?? detail.dataPublicacaoPncp;
  return sourceDate ? new Date(sourceDate).toISOString() : new Date().toISOString();
}

function buildSourceReferences(detail: PncpPurchaseDetail, files: PncpFileReference[]) {
  const links: Array<{ label: string; url: string }> = [
    {
      label: "Portal oficial da oportunidade",
      url: buildPncpOpportunityUrl(detail.numeroControlePNCP)
    }
  ];

  const processUrl = normalizeSafeExternalUrl(detail.linkProcessoEletronico);

  if (processUrl) {
    links.push({
      label: "Processo eletronico",
      url: processUrl
    });
  }

  const sourceSystemUrl = normalizeSafeExternalUrl(detail.linkSistemaOrigem);

  if (sourceSystemUrl) {
    links.push({
      label: "Sistema de origem",
      url: sourceSystemUrl
    });
  }

  for (const file of files.slice(0, maxDocumentsToDownload)) {
    const fileUrl = normalizeSafeExternalUrl(file.url);

    if (!fileUrl) {
      continue;
    }

    links.push({
      label: `Arquivo da publicacao: ${file.titulo ?? `Documento ${file.sequencialDocumento ?? "-"}`}`,
      url: fileUrl
    });
  }

  return links;
}

async function downloadPncpFile(url: string, title?: string) {
  try {
    const trustedUrl = await assertTrustedDownloadUrl(url);
    const response = await fetch(trustedUrl, {
      method: "GET",
      cache: "no-store",
      redirect: "error",
      signal: AbortSignal.timeout(remoteDownloadTimeoutMs)
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type");
    const contentDisposition = response.headers.get("content-disposition");
    const rawBuffer = await readResponseBufferWithLimit(response, maxRemoteDownloadBytes);
    const fileName = sanitizeDownloadedFileName(
      parseFileNameFromContentDisposition(contentDisposition) ??
        normalizeSuggestedFileName(title) ??
        `${randomUUID()}.bin`
    );

    return {
      fileName,
      buffer: rawBuffer,
      contentType
    };
  } catch (error) {
    radarLogger.warn("PNCP file download failed.", {
      url,
      error
    });
    return null;
  }
}

function sanitizeDownloadedFileName(value: string) {
  const baseName = path
    .basename(value)
    .trim()
    .replace(/[^\w.\- ]/g, "_")
    .replace(/\s+/g, " ")
    .slice(0, 140);

  return baseName || `${randomUUID()}.bin`;
}

function resolvePathInsideRoot(root: string, ...segments: string[]) {
  const candidate = path.resolve(root, ...segments);

  if (candidate !== root && !candidate.startsWith(`${root}${path.sep}`)) {
    throw new AppError({
      message: "Caminho de arquivo remoto invalido para importacao.",
      code: "RADAR_IMPORT_INVALID_PATH",
      statusCode: 400
    });
  }

  return candidate;
}

async function assertTrustedDownloadUrl(rawUrl: string) {
  const normalizedUrl = normalizeSafeExternalUrl(rawUrl);

  if (!normalizedUrl) {
    throw new AppError({
      message: "URL de download invalida para importacao do Radar.",
      code: "RADAR_IMPORT_INVALID_DOWNLOAD_URL",
      statusCode: 400
    });
  }

  const parsed = new URL(normalizedUrl);

  if (parsed.protocol !== "https:") {
    throw new AppError({
      message: "A importacao do Radar aceita apenas URLs HTTPS.",
      code: "RADAR_IMPORT_UNSAFE_PROTOCOL",
      statusCode: 400
    });
  }

  const cacheKey = parsed.hostname.toLowerCase();
  const cached = trustedResolvedHostCache.get(cacheKey);

  if (cached && cached.expiresAt > Date.now()) {
    if (!cached.allowed) {
      throw new AppError({
        message: "Host remoto bloqueado por politica de seguranca do Radar.",
        code: "RADAR_IMPORT_BLOCKED_HOST",
        statusCode: 400
      });
    }

    return parsed.toString();
  }

  const allowed = await isTrustedRemoteHost(parsed.hostname);

  trustedResolvedHostCache.set(cacheKey, {
    allowed,
    expiresAt: Date.now() + trustedResolvedHostCacheTtlMs
  });

  if (!allowed) {
    throw new AppError({
      message: "Host remoto bloqueado por politica de seguranca do Radar.",
      code: "RADAR_IMPORT_BLOCKED_HOST",
      statusCode: 400
    });
  }

  return parsed.toString();
}

async function isTrustedRemoteHost(hostname: string) {
  const normalizedHost = hostname.trim().toLowerCase();

  if (
    !normalizedHost ||
    normalizedHost === "localhost" ||
    normalizedHost.endsWith(".localhost") ||
    normalizedHost.endsWith(".local")
  ) {
    return false;
  }

  const directIpVersion = isIP(normalizedHost);

  if (directIpVersion > 0) {
    return !isPrivateIp(normalizedHost);
  }

  try {
    const records = await lookup(normalizedHost, {
      all: true
    });

    if (records.length === 0) {
      return false;
    }

    return records.every((record) => !isPrivateIp(record.address));
  } catch {
    return false;
  }
}

function isPrivateIp(address: string) {
  const normalized = address.trim().toLowerCase();
  const ipVersion = isIP(normalized);

  if (ipVersion === 4) {
    const octets = normalized.split(".").map((value) => Number(value));

    if (octets.length !== 4 || octets.some((value) => Number.isNaN(value))) {
      return true;
    }

    if (octets[0] === 10) {
      return true;
    }

    if (octets[0] === 127) {
      return true;
    }

    if (octets[0] === 169 && octets[1] === 254) {
      return true;
    }

    if (octets[0] === 172 && octets[1] >= 16 && octets[1] <= 31) {
      return true;
    }

    if (octets[0] === 192 && octets[1] === 168) {
      return true;
    }

    if (octets[0] === 100 && octets[1] >= 64 && octets[1] <= 127) {
      return true;
    }

    if (octets[0] === 0) {
      return true;
    }

    if (octets[0] >= 224) {
      return true;
    }

    return false;
  }

  if (ipVersion === 6) {
    if (normalized === "::1" || normalized === "::") {
      return true;
    }

    if (normalized.startsWith("fc") || normalized.startsWith("fd")) {
      return true;
    }

    if (normalized.startsWith("fe80")) {
      return true;
    }

    if (normalized.startsWith("::ffff:127.")) {
      return true;
    }

    return false;
  }

  return true;
}

async function readResponseBufferWithLimit(response: Response, maxBytes: number) {
  const contentLengthHeader = response.headers.get("content-length");
  const declaredLength = contentLengthHeader ? Number(contentLengthHeader) : Number.NaN;

  if (Number.isFinite(declaredLength) && declaredLength > maxBytes) {
    throw new AppError({
      message: "Arquivo remoto excede o limite permitido para importacao.",
      code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
      statusCode: 413
    });
  }

  if (!response.body) {
    const fallbackBuffer = Buffer.from(await response.arrayBuffer());

    if (fallbackBuffer.byteLength > maxBytes) {
      throw new AppError({
        message: "Arquivo remoto excede o limite permitido para importacao.",
        code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
        statusCode: 413
      });
    }

    return fallbackBuffer;
  }

  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  while (true) {
    const { done, value } = await reader.read();

    if (done) {
      break;
    }

    if (!value) {
      continue;
    }

    totalBytes += value.byteLength;

    if (totalBytes > maxBytes) {
      await reader.cancel("radar_download_limit_exceeded").catch(() => undefined);
      throw new AppError({
        message: "Arquivo remoto excede o limite permitido para importacao.",
        code: "RADAR_IMPORT_REMOTE_FILE_TOO_LARGE",
        statusCode: 413
      });
    }

    chunks.push(value);
  }

  return Buffer.concat(chunks.map((chunk) => Buffer.from(chunk)));
}

async function normalizeDownloadedFile(
  downloaded: {
    fileName: string;
    buffer: Buffer;
    contentType: string | null;
  },
  tempRoot: string,
  warnings: string[]
) {
  const extension = path.extname(downloaded.fileName).toLowerCase();

  if (!isArchiveExtension(extension)) {
    return [downloaded];
  }

  const archiveTempDir = resolvePathInsideRoot(tempRoot, randomUUID());
  const archiveFile = resolvePathInsideRoot(
    archiveTempDir,
    sanitizeDownloadedFileName(downloaded.fileName)
  );
  const extractionDir = resolvePathInsideRoot(archiveTempDir, "extracted");

  await mkdir(extractionDir, { recursive: true });
  await writeFile(archiveFile, downloaded.buffer);

  const extracted = await extractArchiveWith7z(archiveFile, extractionDir).catch((error) => {
    warnings.push(
      `Arquivo compactado não processado (${downloaded.fileName}). A extração automática .zip/.rar/.7z falhou nesta execução.`
    );
    radarLogger.warn("Archive extraction failed.", {
      archiveFile: downloaded.fileName,
      error
    });
    return [];
  });

  const flattened: Array<{ fileName: string; buffer: Buffer; contentType: string | null }> = [];
  let extractedTotalBytes = 0;

  for (const filePath of extracted.slice(0, maxExtractedFilesPerArchive)) {
    let safeFilePath: string;

    try {
      safeFilePath = resolvePathInsideRoot(
        extractionDir,
        path.relative(extractionDir, filePath)
      );
    } catch {
      warnings.push(`Arquivo extraido fora da pasta permitida foi ignorado: ${path.basename(filePath)}`);
      continue;
    }

    const fileName = sanitizeDownloadedFileName(path.basename(safeFilePath));
    const mimeType = inferMimeType(fileName);
    const fileStats = await stat(safeFilePath).catch(() => null);

    if (!isSupportedUploadMimeType(mimeType)) {
      continue;
    }

    if (!fileStats || !fileStats.isFile()) {
      continue;
    }

    if (fileStats.size > maxExtractedFileBytes) {
      warnings.push(`Arquivo extraído ignorado por tamanho: ${fileName}`);
      continue;
    }

    if (extractedTotalBytes + fileStats.size > maxExtractedArchiveBytes) {
      warnings.push(`Limite total de extração atingido para ${downloaded.fileName}.`);
      break;
    }

    extractedTotalBytes += fileStats.size;

    flattened.push({
      fileName,
      buffer: await readFile(safeFilePath),
      contentType: mimeType
    });
  }

  if (flattened.length === 0) {
    warnings.push(
      `Nenhum PDF/TXT útil encontrado dentro de ${downloaded.fileName}.`
    );
  }

  return flattened;
}

async function extractArchiveWith7z(archivePath: string, outputDir: string) {
  await runCommand(path7za, ["x", "-y", `-o${outputDir}`, archivePath], {
    timeoutMs: archiveExtractionTimeoutMs
  });
  return listFilesRecursively(outputDir);
}

function runCommand(
  command: string,
  args: string[],
  options: {
    timeoutMs?: number;
  } = {}
) {
  return new Promise<void>((resolve, reject) => {
    const process = spawn(command, args, {
      stdio: "ignore"
    });
    const timeoutMs = options.timeoutMs ?? 20_000;
    let settled = false;
    const timeout = setTimeout(() => {
      if (settled) {
        return;
      }

      settled = true;
      process.kill("SIGKILL");
      reject(new Error(`${command} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    process.on("error", (error) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);
      reject(error);
    });
    process.on("exit", (code) => {
      if (settled) {
        return;
      }

      settled = true;
      clearTimeout(timeout);

      if (code === 0) {
        resolve();
      } else {
        reject(new Error(`${command} exited with code ${code ?? -1}`));
      }
    });
  });
}

async function listFilesRecursively(directory: string) {
  const entries = await readdir(directory, {
    withFileTypes: true
  });
  const files: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);

    if (entry.isDirectory()) {
      const nested = await listFilesRecursively(entryPath);
      files.push(...nested);
      continue;
    }

    if (entry.isFile()) {
      files.push(entryPath);
    }
  }

  return files;
}

function inferDocumentBucket(file: PncpFileReference, fileName: string) {
  const typeName = normalizeLooseText(file.tipoDocumentoNome);
  const title = normalizeLooseText(file.titulo);
  const normalizedFile = normalizeLooseText(fileName);
  const merged = `${typeName} ${title} ${normalizedFile}`;

  if (merged.includes("termo de referencia") || merged.includes("termo referencia")) {
    return "TERMO_REFERENCIA" as const;
  }

  if (merged.includes("edital") || file.tipoDocumentoId === 2) {
    return "EDITAL" as const;
  }

  return "PROPOSTA_CATALOGO" as const;
}

function inferMimeType(fileName: string, contentType?: string | null) {
  const normalizedContentType = contentType?.split(";")[0]?.trim().toLowerCase();

  if (normalizedContentType === "application/pdf" || normalizedContentType === "text/plain") {
    return normalizedContentType;
  }

  const extension = path.extname(fileName).toLowerCase();

  if (extension === ".pdf") {
    return "application/pdf";
  }

  if (extension === ".txt") {
    return "text/plain";
  }

  return normalizedContentType ?? "application/octet-stream";
}

function isSupportedUploadMimeType(mimeType: string) {
  return mimeType === "application/pdf" || mimeType === "text/plain";
}

function isArchiveExtension(extension: string) {
  return extension === ".zip" || extension === ".rar" || extension === ".7z";
}

function parseFileNameFromContentDisposition(value: string | null) {
  if (!value) {
    return null;
  }

  const utf8Match = value.match(/filename\*=UTF-8''([^;]+)/i);
  if (utf8Match?.[1]) {
    try {
      return decodeURIComponent(utf8Match[1]).trim();
    } catch {
      return null;
    }
  }

  const basicMatch = value.match(/filename=\"?([^\";]+)\"?/i);
  if (basicMatch?.[1]) {
    return basicMatch[1].trim();
  }

  return null;
}

function normalizeSuggestedFileName(value: string | undefined) {
  if (!value) {
    return null;
  }

  const normalized = value
    .trim()
    .replace(/[\\/:*?"<>|]/g, "_")
    .replace(/\s+/g, " ");

  return normalized || null;
}

function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const parsed = parseNumeroControlePncp(numeroControlePncp.trim());

  if (!parsed) {
    return "https://pncp.gov.br/app/editais";
  }

  return `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.ano}/${parsed.sequencial}`;
}

function sanitizePublicStatus(value: string | undefined) {
  const clean = (value ?? "").trim();

  if (!clean) {
    return null;
  }

  if (/\bpncp\b/i.test(clean)) {
    return "Divulgada em base oficial";
  }

  return clean;
}

function formatPncpDate(date: Date) {
  const year = date.getFullYear();
  const month = `${date.getMonth() + 1}`.padStart(2, "0");
  const day = `${date.getDate()}`.padStart(2, "0");
  return `${year}${month}${day}`;
}

function normalizeLooseText(value: string | undefined | null) {
  return (value ?? "")
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}
