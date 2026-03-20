import { randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { path7za } from "7zip-bin";
import { Prisma } from "@prisma/client";

import { prisma } from "@/server/db";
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

const defaultModalities = [6, 7, 8, 10];
const maxDocumentsToDownload = 20;
const maxExtractedFilesPerArchive = 40;
const radarPageFetchSize = 30;
const radarRequestTimeoutMs = 7000;
const radarSearchCacheTtlMs = 180_000;
const radarPersistentCacheTtlMs = 1000 * 60 * 10;
const radarSearchCache = new Map<string, { expiresAt: number; result: RadarSearchResult }>();
const radarSearchCacheMaxEntries = 120;
let lastRadarPersistentCachePruneAt = 0;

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

  const cacheKey = JSON.stringify({
    query: (input.query ?? "").trim().toLowerCase(),
    uf: (input.uf ?? "").trim().toUpperCase(),
    ufs: (input.ufs ?? []).map((value) => value.trim().toUpperCase()).sort(),
    city: (input.city ?? "").trim().toLowerCase(),
    modality: (input.modality ?? "").trim().toLowerCase(),
    modalities: (input.modalities ?? [])
      .map((value) => normalizeLooseText(value))
      .sort(),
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
  const persistentScope = buildRadarPersistentScope(input);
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

    const responses = await Promise.all(
      defaultModalities.map((modalityId) =>
        fetchJson<PncpSearchResponse>(
          `https://pncp.gov.br/api/consulta/v1/contratacoes/publicacao` +
            `?dataInicial=${formattedStartDate}` +
            `&dataFinal=${formattedEndDate}` +
            `&pagina=1` +
            `&tamanhoPagina=${radarPageFetchSize}` +
            `&codigoModalidadeContratacao=${modalityId}`,
          {
            provider: "pncp-radar",
            timeoutMs: radarRequestTimeoutMs
          }
        ).catch((error) => {
          radarLogger.warn("PNCP radar request failed for modality.", {
            modalityId,
            error
          });
          return { data: [] } satisfies PncpSearchResponse;
        })
      )
    );

    const merged = responses.flatMap((response) => response.data ?? []);
    const deduped = dedupeByControlNumber(merged);
    scopedItems = deduped.filter((item) => matchesRadarScopeFilter(item, input));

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
  }

  const filtered = scopedItems.filter((item) => matchesRadarFilter(item, input));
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

function buildRadarPersistentScope(input: RadarSearchInput) {
  const ufScope = buildScopeToken(
    input.ufs?.length ? input.ufs : input.uf ? [input.uf] : [],
    (value) => value.trim().toUpperCase()
  );
  const modalityScope = buildScopeToken(
    input.modalities?.length ? input.modalities : input.modality ? [input.modality] : [],
    (value) => normalizeLooseText(value)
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

async function readRadarPersistentCache(cacheKey: string) {
  const record = await prisma.radarSearchCache.findUnique({
    where: {
      cacheKey
    },
    select: {
      payload: true,
      expiresAt: true
    }
  });

  if (!record || record.expiresAt <= new Date()) {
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
    status: sanitizePublicStatus(item.situacaoCompraNome),
    pncpUrl: buildPncpOpportunityUrl(item.numeroControlePNCP),
    processUrl: item.linkProcessoEletronico ?? item.linkSistemaOrigem ?? null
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

  if (detail.linkProcessoEletronico) {
    links.push({
      label: "Processo eletrônico",
      url: detail.linkProcessoEletronico
    });
  }

  if (detail.linkSistemaOrigem) {
    links.push({
      label: "Sistema de origem",
      url: detail.linkSistemaOrigem
    });
  }

  for (const file of files.slice(0, maxDocumentsToDownload)) {
    if (!file.url) {
      continue;
    }

    links.push({
      label: `Arquivo da publicacao: ${file.titulo ?? `Documento ${file.sequencialDocumento ?? "-"}`}`,
      url: file.url
    });
  }

  return links;
}

async function downloadPncpFile(url: string, title?: string) {
  try {
    const response = await fetch(url, {
      method: "GET",
      cache: "no-store"
    });

    if (!response.ok) {
      return null;
    }

    const contentType = response.headers.get("content-type");
    const contentDisposition = response.headers.get("content-disposition");
    const rawBuffer = Buffer.from(await response.arrayBuffer());
    const fileName =
      parseFileNameFromContentDisposition(contentDisposition) ??
      normalizeSuggestedFileName(title) ??
      `${randomUUID()}.bin`;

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

  const archiveTempDir = path.join(tempRoot, randomUUID());
  const archiveFile = path.join(archiveTempDir, downloaded.fileName);
  const extractionDir = path.join(archiveTempDir, "extracted");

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

  for (const filePath of extracted.slice(0, maxExtractedFilesPerArchive)) {
    const fileName = path.basename(filePath);
    const mimeType = inferMimeType(fileName);

    if (!isSupportedUploadMimeType(mimeType)) {
      continue;
    }

    flattened.push({
      fileName,
      buffer: await readFile(filePath),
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
  await runCommand(path7za, ["x", "-y", `-o${outputDir}`, archivePath]);
  return listFilesRecursively(outputDir);
}

function runCommand(command: string, args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const process = spawn(command, args, {
      stdio: "ignore"
    });

    process.on("error", reject);
    process.on("exit", (code) => {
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
    return decodeURIComponent(utf8Match[1]).trim();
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
    .toLowerCase();
}
