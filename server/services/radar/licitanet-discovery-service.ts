import { createHash } from "node:crypto";
import { Prisma, type OpportunityConfidence } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  classifyOpportunityDuplicate,
  extractImportantObjectTokens,
  normalizeAgencyName,
  normalizeModalityName,
  normalizeNoticeNumber,
  normalizeProcessNumber,
  normalizeSearchText,
  type OpportunityDuplicateMatch
} from "@/server/services/radar/opportunity-normalization";

const licitanetLogger = logger.child({ scope: "licitanet-discovery" });
const licitanetBaseUrl = "https://www.licitanet.com.br";
const licitanetPageCache = new Map<string, { expiresAt: number; html: string }>();
const licitanetSearchCache = new Map<string, { expiresAt: number; opportunities: LicitanetOpportunityCandidate[] }>();
const listingCacheTtlMs = 1000 * 60 * 30;
const searchCacheTtlMs = 1000 * 60 * 20;
const duplicateLookbackDays = 365;

export type LicitanetDateRange = {
  from?: Date | string | null;
  to?: Date | string | null;
};

export type LicitanetDiscoveryInput = {
  keyword?: string | null;
  dateRange?: LicitanetDateRange;
  startPage?: number;
  maxPages?: number;
  limit?: number;
  dryRun?: boolean;
};

export type LicitanetDiscoverySummary = {
  keyword: string | null;
  startPage: number;
  pagesFetched: number;
  found: number;
  inserted: number;
  skipped: number;
  duplicateCandidatesMarked: number;
  dryRun: boolean;
};

type LicitanetOpportunityCandidate = {
  id: string;
  agency: string | null;
  objectSummary: string;
  modality: string | null;
  processNumber: string | null;
  procurementNumber: string | null;
  publicationDate: Date | null;
  openingDate: Date | null;
  status: string | null;
  sourceUrl: string;
  rawText: string;
  confidence: OpportunityConfidence;
  city?: string | null;
  uf?: string | null;
};

export async function searchLicitanetOpportunities(
  keyword: string | null | undefined,
  dateRange: LicitanetDateRange = {},
  options: { startPage?: number; maxPages?: number; limit?: number } = {}
) {
  const normalizedKeyword = normalizeSearchText(keyword);
  const startPage = clampNumber(options.startPage, 1, 1, 500);
  const maxPages = clampNumber(options.maxPages, 3, 1, 12);
  const limit = clampNumber(options.limit, 40, 1, 200);
  const cacheKey = [
    normalizedKeyword,
    normalizeDateKey(dateRange.from),
    normalizeDateKey(dateRange.to),
    startPage,
    maxPages,
    limit
  ].join("|");
  const cached = licitanetSearchCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.opportunities;
  }

  const opportunities: LicitanetOpportunityCandidate[] = [];
  for (let page = startPage; page < startPage + maxPages && opportunities.length < limit; page += 1) {
    const html = await fetchLicitanetListingPage(page).catch((error) => {
      licitanetLogger.warn("Licitanet listing page fetch failed.", {
        page,
        keyword: normalizedKeyword || null,
        error: error instanceof Error ? error.message : String(error)
      });
      return null;
    });
    if (!html) {
      continue;
    }

    const pageItems = parseLicitanetListingPage(html, page)
      .filter((item) => matchesKeyword(item, normalizedKeyword))
      .filter((item) => matchesDateRange(item, dateRange));
    opportunities.push(...pageItems);
    licitanetLogger.info("Licitanet listing page parsed.", {
      page,
      keyword: normalizedKeyword || null,
      found: pageItems.length
    });
  }

  const limited = dedupeById(opportunities).slice(0, limit);
  licitanetSearchCache.set(cacheKey, {
    expiresAt: Date.now() + searchCacheTtlMs,
    opportunities: limited
  });
  return limited;
}

export async function ingestLicitanetOpportunities(input: LicitanetDiscoveryInput = {}): Promise<LicitanetDiscoverySummary> {
  const startedAt = Date.now();
  const keyword = input.keyword?.trim() || null;
  const startPage = clampNumber(input.startPage, 1, 1, 500);
  const maxPages = clampNumber(input.maxPages, 3, 1, 12);
  const limit = clampNumber(input.limit, 40, 1, 200);
  const dryRun = input.dryRun === true;
  const candidates = await searchLicitanetOpportunities(keyword, input.dateRange, {
    startPage,
    maxPages,
    limit
  });
  const summary: LicitanetDiscoverySummary = {
    keyword,
    startPage,
    pagesFetched: maxPages,
    found: candidates.length,
    inserted: 0,
    skipped: 0,
    duplicateCandidatesMarked: 0,
    dryRun
  };

  for (const candidate of candidates) {
    const duplicate = dryRun ? buildNoDuplicateMatch() : await findDuplicateOpportunity(candidate);
    if (duplicate.kind === "STRONG") {
      summary.skipped += 1;
      licitanetLogger.info("Licitanet opportunity skipped as duplicate.", {
        candidateId: candidate.id,
        matchedId: duplicate.matchedId,
        matchedSource: duplicate.matchedSource,
        reason: duplicate.reason
      });
      continue;
    }

    if (duplicate.kind === "PROBABLE") {
      summary.duplicateCandidatesMarked += 1;
    }

    if (!dryRun) {
      await persistLicitanetOpportunity(candidate, duplicate);
    }
    summary.inserted += 1;
  }

  licitanetLogger.info("Licitanet discovery completed.", {
    ...summary,
    durationMs: Date.now() - startedAt
  });
  return summary;
}

function buildNoDuplicateMatch(): OpportunityDuplicateMatch {
  return {
    kind: "NONE",
    matchedId: null,
    matchedSource: null,
    score: 0,
    reason: "dry-run duplicate check skipped"
  };
}

async function fetchLicitanetListingPage(page: number) {
  const url = `${licitanetBaseUrl}/processos/${page}`;
  const cached = licitanetPageCache.get(url);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.html;
  }

  const response = await fetch(url, {
    headers: {
      Accept: "text/html,application/xhtml+xml",
      "Accept-Language": "pt-BR,pt;q=0.9,en-US;q=0.7,en;q=0.6",
      "Cache-Control": "no-cache",
      Pragma: "no-cache",
      Referer: `${licitanetBaseUrl}/processos`,
      "Sec-Fetch-Dest": "document",
      "Sec-Fetch-Mode": "navigate",
      "Sec-Fetch-Site": "same-origin",
      "User-Agent":
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0 Safari/537.36 LicitaCheck/1.0"
    },
    signal: AbortSignal.timeout(8_000)
  });
  if (!response.ok) {
    throw new Error(`Licitanet request failed with HTTP ${response.status}`);
  }

  const html = await response.text();
  licitanetPageCache.set(url, {
    expiresAt: Date.now() + listingCacheTtlMs,
    html
  });
  return html;
}

function parseLicitanetListingPage(html: string, page: number) {
  const text = htmlToText(html);
  const agencyPattern = /(?:^|\s)(MUNIC[IÍ]PIO|MUNICIPIO|FUNDO|PREFEITURA|SECRETARIA|C[ÂA]MARA|CAMARA|INSTITUTO|CONS[ÓO]RCIO|AUTARQUIA)\s+DE\s+/gi;
  const starts: number[] = [];
  let match: RegExpExecArray | null;
  while ((match = agencyPattern.exec(text)) !== null) {
    starts.push(match.index + (match[0].startsWith(" ") ? 1 : 0));
  }

  return starts
    .map((start, index) => text.slice(start, starts[index + 1] ?? text.length))
    .map((block, index) => parseLicitanetBlock(block, page, index))
    .filter((item): item is LicitanetOpportunityCandidate => item !== null);
}

function parseLicitanetBlock(block: string, page: number, index: number): LicitanetOpportunityCandidate | null {
  const compact = block.replace(/\s+/g, " ").trim();
  if (!compact || !/\b(?:PREG[AÃ]O|CONCORR[ÊE]NCIA|DISPENSA|INEXIGIBILIDADE|LEIL[AÃ]O|CREDENCIAMENTO)\b/i.test(compact)) {
    return null;
  }

  const modality = extractModality(compact);
  const modalityIndex = modality ? compact.toLowerCase().indexOf(modality.toLowerCase()) : -1;
  const agency = sanitizeShortText(modalityIndex > 0 ? compact.slice(0, modalityIndex) : compact.slice(0, 180), 260);
  const procurementNumber = extractProcurementNumber(compact, modality);
  const processNumber = extractProcessNumber(compact);
  const objectSummary = extractBetween(compact, "Descrição", "Pregoeiro") ?? extractBetween(compact, "Descrição", "Publicação");
  const publicationDate = parseBrazilianDate(extractAfterLabel(compact, "Publicação"));
  const openingDate = parseBrazilianDate(extractAfterLabel(compact, "Início da Sessão"));
  const status = extractAfterLabel(compact, "Status", 80);
  const { city, uf } = extractCityFromText(compact);
  const confidence: OpportunityConfidence = agency && objectSummary && openingDate ? "HIGH" : "MEDIUM";
  const sourceUrl = `${licitanetBaseUrl}/processos/${page}`;
  const id = buildLicitanetId({
    agency,
    modality,
    procurementNumber,
    processNumber,
    objectSummary: objectSummary ?? compact.slice(0, 600),
    publicationDate,
    openingDate,
    page,
    index
  });

  return {
    id,
    agency,
    objectSummary: sanitizeLongText(objectSummary ?? compact, 1200) ?? "Objeto não identificado na listagem Licitanet.",
    modality,
    processNumber,
    procurementNumber,
    publicationDate,
    openingDate,
    status: sanitizeShortText(status, 120),
    sourceUrl,
    rawText: compact.slice(0, 5000),
    confidence,
    city,
    uf
  };
}

async function findDuplicateOpportunity(candidate: LicitanetOpportunityCandidate) {
  const since = candidate.publicationDate ?? candidate.openingDate ?? new Date();
  const lookback = new Date(since);
  lookback.setDate(lookback.getDate() - duplicateLookbackDays);
  const agencyNormalized = normalizeAgencyName(candidate.agency);
  const modalityNormalized = normalizeModalityName(candidate.modality);
  const processNumber = normalizeProcessNumber(candidate.processNumber);
  const procurementNumber = normalizeNoticeNumber(candidate.procurementNumber);
  const objectTokens = extractImportantObjectTokens(candidate.objectSummary);
  const duplicateWhereClauses = [
    processNumber ? { externalProcessNumber: { contains: processNumber } } : undefined,
    procurementNumber ? { procurementNumber: { contains: procurementNumber } } : undefined,
    agencyNormalized ? { agencyNormalized: { contains: agencyNormalized.slice(0, 80) } } : undefined,
    objectTokens[0] ? { queryTextNormalized: { contains: objectTokens[0] } } : undefined
  ].filter(Boolean) as Prisma.RadarOpportunityIndexWhereInput[];

  const rows = await prisma.radarOpportunityIndex.findMany({
    where: {
      OR: duplicateWhereClauses.length > 0 ? duplicateWhereClauses : undefined,
      dataPublicacaoPncp: {
        gte: lookback
      }
    },
    select: {
      numeroControlePncp: true,
      source: true,
      agency: true,
      agencyNormalized: true,
      modalidadeNome: true,
      modalidadeNormalized: true,
      procurementNumber: true,
      externalProcessNumber: true,
      objetoCompra: true,
      dataPublicacaoPncp: true,
      dataAberturaProposta: true
    },
    take: 80
  });

  let bestMatch: OpportunityDuplicateMatch = {
    kind: "NONE",
    matchedId: null,
    matchedSource: null,
    score: 0,
    reason: "no duplicate signal"
  };

  for (const row of rows) {
    const duplicate = classifyOpportunityDuplicate(
      {
        id: candidate.id,
        source: "LICITANET",
        agency: candidate.agency,
        agencyNormalized,
        modality: candidate.modality,
        modalidadeNormalized: modalityNormalized,
        processNumber,
        procurementNumber,
        objectSummary: candidate.objectSummary,
        publicationDate: candidate.publicationDate,
        openingDate: candidate.openingDate
      },
      {
        id: row.numeroControlePncp,
        source: row.source,
        agency: row.agency,
        agencyNormalized: row.agencyNormalized,
        modality: row.modalidadeNome,
        modalidadeNormalized: row.modalidadeNormalized,
        externalProcessNumber: normalizeProcessNumber(row.externalProcessNumber),
        procurementNumber: normalizeNoticeNumber(row.procurementNumber),
        objetoCompra: row.objetoCompra,
        dataPublicacaoPncp: row.dataPublicacaoPncp,
        dataAberturaProposta: row.dataAberturaProposta
      }
    );

    if (duplicate.kind === "STRONG") {
      return duplicate;
    }

    if (
      duplicateRank(duplicate.kind) > duplicateRank(bestMatch.kind) ||
      (duplicateRank(duplicate.kind) === duplicateRank(bestMatch.kind) && duplicate.score > bestMatch.score)
    ) {
      bestMatch = duplicate;
    }
  }

  return bestMatch;
}

async function persistLicitanetOpportunity(candidate: LicitanetOpportunityCandidate, duplicate: OpportunityDuplicateMatch) {
  await prisma.radarOpportunityIndex.upsert({
    where: {
      numeroControlePncp: candidate.id
    },
    create: buildLicitanetOpportunityData(candidate, duplicate),
    update: {
      ...buildLicitanetOpportunityData(candidate, duplicate),
      sourceCapturedAt: new Date()
    }
  });
}

function buildLicitanetOpportunityData(candidate: LicitanetOpportunityCandidate, duplicate: OpportunityDuplicateMatch) {
  return {
    numeroControlePncp: candidate.id,
    source: "LICITANET" as const,
    confidence: candidate.confidence,
    procurementNumber: candidate.procurementNumber,
    processo: candidate.processNumber,
    sourceUrl: candidate.sourceUrl,
    sourceRawText: candidate.rawText,
    externalProcessNumber: candidate.processNumber ?? candidate.procurementNumber,
    externalPortalName: "Licitanet",
    editalAvailable: true,
    possibleDuplicateOf: duplicate.kind === "PROBABLE" ? duplicate.matchedId : null,
    duplicateCandidate: duplicate.kind === "PROBABLE",
    duplicateReason: duplicate.kind === "PROBABLE" ? duplicate.reason : null,
    duplicateScore: duplicate.kind === "PROBABLE" ? duplicate.score : null,
    processingStage: "BASIC" as const,
    lastProcessedAt: new Date(),
    objetoCompra: candidate.objectSummary,
    queryTextNormalized: normalizeSearchText([
      candidate.agency,
      candidate.modality,
      candidate.processNumber,
      candidate.procurementNumber,
      candidate.objectSummary,
      candidate.rawText
    ].filter(Boolean).join(" "))?.slice(0, 2600) ?? null,
    agency: candidate.agency ?? "Órgão não informado",
    agencyNormalized: normalizeAgencyName(candidate.agency),
    city: candidate.city,
    cityNormalized: normalizeSearchText(candidate.city ?? null),
    uf: candidate.uf,
    modalidadeNome: candidate.modality,
    modalidadeNormalized: normalizeModalityName(candidate.modality),
    situacaoCompraNome: candidate.status,
    situacaoNormalized: normalizeSearchText(candidate.status),
    dataPublicacaoPncp: candidate.publicationDate,
    dataAberturaProposta: candidate.openingDate,
    linkSistemaOrigem: candidate.sourceUrl,
    linkProcessoEletronico: candidate.sourceUrl,
    sourceKind: "licitanet:listagem",
    sourceUpdatedAt: candidate.publicationDate ?? candidate.openingDate,
    sourceCapturedAt: new Date()
  } satisfies Prisma.RadarOpportunityIndexCreateInput;
}

function htmlToText(html: string) {
  return decodeHtmlEntities(
    html
      .replace(/<script[\s\S]*?<\/script>/gi, " ")
      .replace(/<style[\s\S]*?<\/style>/gi, " ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function extractModality(text: string) {
  const match = text.match(/\b(PREG[AÃ]O\s+ELETR[ÔO]NICO|PREG[AÃ]O\s+PRESENCIAL|CONCORR[ÊE]NCIA(?:\s+P[ÚU]BLICA)?|DISPENSA\s+ELETR[ÔO]NICA|DISPENSA|INEXIGIBILIDADE|LEIL[AÃ]O\s+ELETR[ÔO]NICO|CREDENCIAMENTO(?:\s+(?:ONLINE|PRESENCIAL))?)\b/i);
  return sanitizeShortText(match?.[1] ?? null, 120);
}

// ponytail: greedy match for city names in procurement object text.
// Relies on Brazilian city names ending with common suffixes — acceptable
// false-negative rate for portal text where city appears in "no Município de X"
// or "no/a Cidade de X" patterns. UF extracted from the matched city.
function extractCityFromText(text: string): { city: string | null; uf: string | null } {
  // Match "no Município de João Pinheiro" / "na Cidade de Belo Horizonte" / "no/a Cidade"
  const cidadeMatch = text.match(/(?:no?|n[ao])\s+(?:Munic[ií]pio|Munic\.|Cidade|M\.)\s+(?:de\s+)?([A-ZÀ-Ü][A-Za-zÀ-ÖØ-öø-ÿ\s]{2,50}?)(?:[,\/]?\s*(?:MG|SP|RJ|ES|MG|BA|PE|CE|PR|RS|SC|GO|MS|MT|AM|PA|AP|RO|RR|AC|AL|SE|PB|RN|PI|MA|DF|TO))?/i);
  if (cidadeMatch) {
    const city = sanitizeShortText(cidadeMatch[1]?.trim() ?? null, 160);
    if (city) {
      // Try to extract UF from surrounding context
      const ufMatch = text.match(/(?:no?|n[ao]\s+(?:Munic[ií]pio|Munic\.|Cidade|M\.)\s+[A-Za-zÀ-ÖØ-öø-ÿ\s]{2,50}?,?\s*)(MG|SP|RJ|ES|BA|PE|CE|PR|RS|SC|GO|MS|MT|AM|PA|AP|RO|RR|AC|AL|SE|PB|RN|PI|MA|DF|TO)\b/i);
      return { city, uf: ufMatch?.[1] ?? null };
    }
  }
  // Fallback: "no Município de X/MG"
  const slashMatch = text.match(/(?:no?|n[ao])\s+(?:Munic[ií]pio|Munic\.|Cidade|M\.)\s+(?:de\s+)?([A-ZÀ-Ü][A-Za-zÀ-ÖØ-öø-ÿ\s]{2,30}?)\/([A-Z]{2})\b/i);
  if (slashMatch) {
    return { city: sanitizeShortText(slashMatch[1]?.trim() ?? null, 160), uf: slashMatch[2] ?? null };
  }
  return { city: null, uf: null };
}

function extractProcurementNumber(text: string, modality: string | null) {
  if (!modality) return null;
  const escaped = modality.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").replace(/\s+/g, "\\s+");
  const match = text.match(new RegExp(`${escaped}\\s+([0-9]{1,8}\\s*/\\s*[0-9]{2,4}|[0-9]{1,10})`, "i"));
  return sanitizeShortText(match?.[1]?.replace(/\s+/g, "") ?? null, 120);
}

function extractProcessNumber(text: string) {
  const match = text.match(/\b(?:n[uú]mero\s+do\s+processo|processo)\s*[:\-]?\s*([0-9A-Za-z./-]{4,40})/i);
  return sanitizeShortText(match?.[1] ?? null, 120);
}

function extractBetween(text: string, startLabel: string, endLabel: string) {
  const pattern = new RegExp(`${escapeRegExp(startLabel)}\\s+([\\s\\S]{12,1200}?)\\s+${escapeRegExp(endLabel)}\\b`, "i");
  return sanitizeLongText(text.match(pattern)?.[1] ?? null, 1200);
}

function extractAfterLabel(text: string, label: string, maxLength = 40) {
  const match = text.match(new RegExp(`${escapeRegExp(label)}\\s+([^#]{1,${maxLength}})`, "i"));
  return sanitizeShortText(match?.[1] ?? null, maxLength);
}

function parseBrazilianDate(value: string | null) {
  const match = value?.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{2}):(\d{2})(?::(\d{2}))?)?/);
  if (!match?.[1] || !match[2] || !match[3]) return null;
  const date = new Date(
    Number(match[3]),
    Number(match[2]) - 1,
    Number(match[1]),
    Number(match[4] ?? 12),
    Number(match[5] ?? 0),
    Number(match[6] ?? 0)
  );
  return Number.isNaN(date.getTime()) ? null : date;
}

function matchesKeyword(candidate: LicitanetOpportunityCandidate, normalizedKeyword: string) {
  if (!normalizedKeyword) return true;
  const haystack = normalizeSearchText([
    candidate.agency,
    candidate.modality,
    candidate.processNumber,
    candidate.procurementNumber,
    candidate.objectSummary
  ].filter(Boolean).join(" "));
  return normalizedKeyword.split(/\s+/).every((token) => haystack.includes(token));
}

function matchesDateRange(candidate: LicitanetOpportunityCandidate, dateRange: LicitanetDateRange) {
  const from = parseDateInput(dateRange.from);
  const to = parseDateInput(dateRange.to);
  const date = candidate.publicationDate ?? candidate.openingDate;
  if (!date) return true;
  if (from && date < from) return false;
  if (to && date > to) return false;
  return true;
}

function buildLicitanetId(input: {
  agency: string | null;
  modality: string | null;
  procurementNumber: string | null;
  processNumber: string | null;
  objectSummary: string;
  publicationDate: Date | null;
  openingDate: Date | null;
  page: number;
  index: number;
}) {
  const digest = createHash("sha256")
    .update([
      input.agency,
      input.modality,
      input.procurementNumber,
      input.processNumber,
      input.objectSummary,
      input.publicationDate?.toISOString(),
      input.openingDate?.toISOString(),
      input.page,
      input.index
    ].map((value) => normalizeSearchText(String(value ?? ""))).join("|"))
    .digest("hex")
    .slice(0, 18);
  return `LICITANET-${digest}`;
}

function dedupeById(items: LicitanetOpportunityCandidate[]) {
  const map = new Map<string, LicitanetOpportunityCandidate>();
  for (const item of items) {
    map.set(item.id, item);
  }
  return [...map.values()];
}

function duplicateRank(kind: OpportunityDuplicateMatch["kind"]) {
  if (kind === "STRONG") return 4;
  if (kind === "PROBABLE") return 3;
  if (kind === "WEAK") return 2;
  return 1;
}

function parseDateInput(value: Date | string | null | undefined) {
  if (!value) return null;
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

function normalizeDateKey(value: Date | string | null | undefined) {
  return parseDateInput(value)?.toISOString().slice(0, 10) ?? "";
}

function sanitizeShortText(value: string | null | undefined, maxLength: number) {
  const clean = value?.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, maxLength) : null;
}

function sanitizeLongText(value: string | null | undefined, maxLength: number) {
  const clean = value?.replace(/\s+/g, " ").trim();
  return clean ? clean.slice(0, maxLength) : null;
}

function decodeHtmlEntities(value: string) {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: "\"",
    apos: "'",
    nbsp: " "
  };

  return value.replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (_, entity: string) => {
    const normalized = entity.toLowerCase();
    if (normalized.startsWith("#x")) return String.fromCodePoint(Number.parseInt(normalized.slice(2), 16));
    if (normalized.startsWith("#")) return String.fromCodePoint(Number.parseInt(normalized.slice(1), 10));
    return named[normalized] ?? `&${entity};`;
  });
}

function escapeRegExp(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function clampNumber(value: number | undefined, fallback: number, min: number, max: number) {
  const parsed = Number(value ?? fallback);
  if (!Number.isFinite(parsed)) return fallback;
  return Math.max(min, Math.min(Math.trunc(parsed), max));
}
