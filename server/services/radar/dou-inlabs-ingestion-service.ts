import { createHash, randomUUID } from "node:crypto";
import { spawn } from "node:child_process";
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import { path7za } from "7zip-bin";
import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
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
import {
  isOfficialGazetteSourceEnabled,
  officialGazetteSourcePriority,
  type OfficialGazetteConnector,
  type OfficialGazetteConnectorInput,
  type OfficialGazetteOpportunityMetadata
} from "@/server/services/radar/official-gazette-connector";

const douLogger = logger.child({
  scope: "dou-inlabs-ingestion"
});

const inlabsLoginUrl = "https://inlabs.in.gov.br/logar.php";
const inlabsDownloadUrl = "https://inlabs.in.gov.br/index.php";
const defaultSections: InlabsSection[] = ["DO3"];
const maxXmlFilesPerSection = 1200;
const maxEntryChars = 16_000;
const duplicateLookbackDays = 365;

const procurementKeywordPatterns = [
  /\bpreg[aã]o\b/i,
  /\blicita[cç][aã]o\b/i,
  /\bconcorr[eê]ncia\b/i,
  /\bdispensa\b/i,
  /\binexigibilidade\b/i,
  /\baviso\s+de\s+licita[cç][aã]o\b/i,
  /\baviso\s+de\s+preg[aã]o\b/i,
  /\bchamamento\s+p[uú]blico\b/i
];

type InlabsSection = "DO1" | "DO2" | "DO3" | "DO1E" | "DO2E" | "DO3E";

type DouRawEntry = {
  rawXml: string;
  fileName: string;
  section: InlabsSection;
  publicationDate: Date;
};

export type DouInlabsIngestionInput = {
  date?: string;
  sections?: string[];
  maxEntries?: number;
  dryRun?: boolean;
};

export type DouInlabsIngestionSummary = {
  date: string;
  sections: string[];
  dryRun: boolean;
  totalEntriesProcessed: number;
  procurementEntriesDetected: number;
  opportunitiesCreated: number;
  duplicatesSkipped: number;
  duplicateCandidatesMarked: number;
  weakDuplicatesKept: number;
  entriesWithLink: number;
  entriesWithoutLink: number;
  sectionsDownloaded: number;
  sectionsMissing: number;
  warnings: string[];
};

type DouEntryCandidate = OfficialGazetteOpportunityMetadata & {
  source: "DOU";
  section: InlabsSection;
  fileName: string;
};

export const douInlabsGazetteConnector: OfficialGazetteConnector<DouRawEntry, DouEntryCandidate> = {
  source: "DOU",
  priority: officialGazetteSourcePriority.DOU,
  enabled: isOfficialGazetteSourceEnabled("DOU"),
  fetchEntries: fetchDouInlabsEntries,
  detectProcurementEntry(entry) {
    return isProcurementEntry(xmlToText(entry.rawXml).slice(0, maxEntryChars));
  },
  extractMetadata: parseDouXmlEntry,
  saveOpportunity: persistDouOpportunity
};

export async function ingestDouInlabsOpportunities(
  input: DouInlabsIngestionInput = {}
): Promise<DouInlabsIngestionSummary> {
  const targetDate = normalizeInlabsDate(input.date);
  const sections = normalizeSections(input.sections);
  const dryRun = input.dryRun === true;
  const maxEntries = resolveMaxEntries(input.maxEntries);
  const summary: DouInlabsIngestionSummary = {
    date: targetDate,
    sections,
    dryRun,
    totalEntriesProcessed: 0,
    procurementEntriesDetected: 0,
    opportunitiesCreated: 0,
    duplicatesSkipped: 0,
    duplicateCandidatesMarked: 0,
    weakDuplicatesKept: 0,
    entriesWithLink: 0,
    entriesWithoutLink: 0,
    sectionsDownloaded: 0,
    sectionsMissing: 0,
    warnings: []
  };

  if (!douInlabsGazetteConnector.enabled) {
    summary.warnings.push("DOU connector is disabled by OFFICIAL_GAZETTE_INGEST_ENABLED or DOU_INGEST_ENABLED.");
    douLogger.info("DOU INLABS ingestion skipped because connector is disabled.", summary);
    return summary;
  }

  const fetchResult = await douInlabsGazetteConnector.fetchEntries({
    date: targetDate,
    sections,
    maxEntries,
    dryRun
  });
  summary.sectionsDownloaded += fetchResult.sectionsDownloaded ?? 0;
  summary.sectionsMissing += fetchResult.sectionsMissing ?? 0;
  summary.warnings.push(...(fetchResult.warnings ?? []));

  for (const entry of fetchResult.entries) {
    if (summary.totalEntriesProcessed >= maxEntries) {
      break;
    }

    summary.totalEntriesProcessed += 1;

    if (!douInlabsGazetteConnector.detectProcurementEntry(entry)) {
      continue;
    }

    const candidate = douInlabsGazetteConnector.extractMetadata(entry);

    summary.procurementEntriesDetected += 1;
    if (candidate.directEditalUrl || candidate.externalUrl) {
      summary.entriesWithLink += 1;
    } else {
      summary.entriesWithoutLink += 1;
    }

    const duplicateMatch = await findDuplicateOpportunity(candidate);
    if (duplicateMatch.kind === "STRONG") {
      summary.duplicatesSkipped += 1;
      douLogger.info("DOU opportunity skipped as duplicate.", {
        candidateId: candidate.id,
        matchedId: duplicateMatch.matchedId,
        matchedSource: duplicateMatch.matchedSource,
        score: duplicateMatch.score,
        reason: duplicateMatch.reason
      });
      continue;
    }

    if (duplicateMatch.kind === "PROBABLE") {
      summary.duplicateCandidatesMarked += 1;
      douLogger.info("DOU opportunity marked as possible duplicate.", {
        candidateId: candidate.id,
        matchedId: duplicateMatch.matchedId,
        matchedSource: duplicateMatch.matchedSource,
        score: duplicateMatch.score,
        reason: duplicateMatch.reason
      });
    } else if (duplicateMatch.kind === "WEAK") {
      summary.weakDuplicatesKept += 1;
      douLogger.info("DOU opportunity kept with weak duplicate signal.", {
        candidateId: candidate.id,
        matchedId: duplicateMatch.matchedId,
        matchedSource: duplicateMatch.matchedSource,
        score: duplicateMatch.score,
        reason: duplicateMatch.reason
      });
    }

    if (!dryRun) {
      await douInlabsGazetteConnector.saveOpportunity(candidate, duplicateMatch);
    }
    summary.opportunitiesCreated += 1;
  }

  douLogger.info("DOU INLABS ingestion completed.", summary);
  return summary;
}

function resolveInlabsCredentials() {
  const email = process.env.INLABS_EMAIL?.trim();
  const password = process.env.INLABS_PASSWORD?.trim();

  if (!email || !password) {
    throw new AppError({
      message: "Credenciais do INLABS não configuradas.",
      code: "DOU_INLABS_CREDENTIALS_MISSING",
      statusCode: 400,
      exposeMessage: true,
      details: "Configure INLABS_EMAIL e INLABS_PASSWORD para executar a ingestão DOU."
    });
  }

  return { email, password };
}

async function fetchDouInlabsEntries(
  input: OfficialGazetteConnectorInput
): Promise<{ entries: DouRawEntry[]; sectionsDownloaded: number; sectionsMissing: number; warnings: string[] }> {
  const targetDate = normalizeInlabsDate(input.date);
  const sections = normalizeSections(input.sections);
  const maxEntries = resolveMaxEntries(input.maxEntries);
  const credentials = resolveInlabsCredentials();
  const tempRoot = await mkdtemp(path.join(os.tmpdir(), "licitacheck-dou-inlabs-"));
  const entries: DouRawEntry[] = [];
  const warnings: string[] = [];
  let sectionsDownloaded = 0;
  let sectionsMissing = 0;

  try {
    const cookie = await loginToInlabs(credentials);

    for (const section of sections) {
      if (entries.length >= maxEntries) {
        break;
      }

      const zipBuffer = await downloadInlabsZip({
        cookie,
        date: targetDate,
        section
      });

      if (!zipBuffer) {
        sectionsMissing += 1;
        warnings.push(`INLABS não retornou XML para ${section} em ${targetDate}.`);
        continue;
      }

      sectionsDownloaded += 1;
      const sectionDir = path.join(tempRoot, `${targetDate}-${section}-${randomUUID()}`);
      await mkdir(sectionDir, { recursive: true });
      const xmlFiles = await extractZipXmlFiles(zipBuffer, sectionDir, `${targetDate}-${section}.zip`);

      for (const xmlPath of xmlFiles.slice(0, maxXmlFilesPerSection)) {
        if (entries.length >= maxEntries) {
          break;
        }

        const rawXml = await readFile(xmlPath, "utf8").catch(() => "");
        if (!rawXml.trim()) {
          continue;
        }

        entries.push({
          rawXml,
          fileName: path.basename(xmlPath),
          section,
          publicationDate: parseInlabsDate(targetDate)
        });
      }
    }
  } finally {
    await rm(tempRoot, { recursive: true, force: true }).catch(() => undefined);
  }

  return {
    entries,
    sectionsDownloaded,
    sectionsMissing,
    warnings
  };
}

async function loginToInlabs(credentials: { email: string; password: string }) {
  const body = new URLSearchParams({
    email: credentials.email,
    password: credentials.password
  });
  const response = await fetch(inlabsLoginUrl, {
    method: "POST",
    headers: {
      "Content-Type": "application/x-www-form-urlencoded",
      Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8"
    },
    body,
    redirect: "manual",
    signal: AbortSignal.timeout(20_000)
  });
  const setCookie = response.headers.get("set-cookie") ?? "";
  const match = setCookie.match(/inlabs_session_cookie=([^;]+)/);

  if (!match?.[1]) {
    throw new AppError({
      message: "Falha ao autenticar no INLABS.",
      code: "DOU_INLABS_LOGIN_FAILED",
      statusCode: 502,
      exposeMessage: true
    });
  }

  return match[1];
}

async function downloadInlabsZip(input: {
  cookie: string;
  date: string;
  section: InlabsSection;
}) {
  const params = new URLSearchParams({
    p: input.date,
    dl: `${input.date}-${input.section}.zip`
  });
  const response = await fetch(`${inlabsDownloadUrl}?${params.toString()}`, {
    method: "GET",
    headers: {
      Cookie: `inlabs_session_cookie=${input.cookie}`,
      origem: "736372697074"
    },
    signal: AbortSignal.timeout(30_000)
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new AppError({
      message: "Falha ao baixar XML do INLABS.",
      code: "DOU_INLABS_DOWNLOAD_FAILED",
      statusCode: 502,
      exposeMessage: true,
      details: {
        status: response.status,
        section: input.section,
        date: input.date
      }
    });
  }

  return Buffer.from(await response.arrayBuffer());
}

async function extractZipXmlFiles(buffer: Buffer, outputDir: string, zipName: string) {
  const zipPath = path.join(outputDir, zipName);
  await writeFile(zipPath, buffer);
  await run7Zip(["x", "-y", `-o${outputDir}`, zipPath]);
  const files = await listFilesRecursively(outputDir);
  return files
    .filter((filePath) => filePath.toLowerCase().endsWith(".xml"))
    .slice(0, maxXmlFilesPerSection);
}

function run7Zip(args: string[]) {
  return new Promise<void>((resolve, reject) => {
    const child = spawn(path7za, args, {
      stdio: "ignore"
    });
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      reject(new Error("7zip extraction timed out"));
    }, 20_000);

    child.on("error", (error) => {
      clearTimeout(timer);
      reject(error);
    });
    child.on("exit", (code) => {
      clearTimeout(timer);
      if (code === 0) {
        resolve();
        return;
      }
      reject(new Error(`7zip exited with code ${code ?? -1}`));
    });
  });
}

async function listFilesRecursively(directory: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      files.push(...(await listFilesRecursively(entryPath)));
      continue;
    }

    if (entry.isFile()) {
      files.push(entryPath);
    }
  }

  return files;
}

function parseDouXmlEntry(input: {
  rawXml: string;
  fileName: string;
  section: InlabsSection;
  publicationDate: Date;
}): DouEntryCandidate {
  const rawText = xmlToText(input.rawXml).slice(0, maxEntryChars);
  const sourceUrl =
    readXmlTag(input.rawXml, ["url", "link", "urlMateria", "urlPublicacao"]) ??
    extractUrls(rawText).find((url) => /in\.gov\.br|inlabs\.in\.gov\.br/i.test(url)) ??
    null;
  const urls = extractUrls(rawText);
  const directEditalUrl = urls.find(isDirectEditalUrl) ?? null;
  const externalUrl = directEditalUrl ?? urls.find((url) => !/inlabs\.in\.gov\.br/i.test(url)) ?? sourceUrl;
  const confidence = directEditalUrl ? "HIGH" : externalUrl ? "MEDIUM" : "LOW";
  const title = readXmlTag(input.rawXml, ["titulo", "title", "identifica", "nome"]) ?? inferTitle(rawText);
  const agency = extractAgency(input.rawXml, rawText);
  const modality = extractModality(rawText);
  const procurementNumber = extractProcurementNumber(rawText, modality);
  const processNumber = extractProcessNumber(rawText);
  const objectSummary = extractObjectSummary(rawText);
  const id = buildDouOpportunityId({
    date: input.publicationDate,
    section: input.section,
    agency,
    modality,
    procurementNumber,
    processNumber,
    objectSummary,
    fileName: input.fileName
  });

  return {
    id,
    source: "DOU",
    section: input.section,
    fileName: input.fileName,
    title,
    agency,
    modality,
    processNumber,
    procurementNumber,
    objectSummary,
    publicationDate: input.publicationDate,
    rawText,
    rawSnippet: rawText.slice(0, 4000),
    sourceUrl,
    directEditalUrl,
    externalUrl,
    confidence,
    editalAvailable: Boolean(directEditalUrl)
  };
}

function xmlToText(xml: string) {
  return decodeXmlEntities(
    xml
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, " $1 ")
      .replace(/<[^>]+>/g, " ")
      .replace(/\s+/g, " ")
      .trim()
  );
}

function readXmlTag(xml: string, names: string[]) {
  for (const name of names) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const match = xml.match(new RegExp(`<[^>]*(?:${escaped})[^>]*>([\\s\\S]*?)<\\/[^>]+>`, "i"));
    const value = match?.[1] ? xmlToText(match[1]) : null;
    if (value) {
      return value;
    }
  }

  return null;
}

function decodeXmlEntities(value: string) {
  const named: Record<string, string> = {
    amp: "&",
    lt: "<",
    gt: ">",
    quot: "\"",
    apos: "'",
    nbsp: " "
  };

  return value
    .replace(/&(#x?[0-9a-f]+|[a-z]+);/gi, (_, entity: string) => {
      const normalized = entity.toLowerCase();
      if (normalized.startsWith("#x")) {
        return String.fromCodePoint(Number.parseInt(normalized.slice(2), 16));
      }
      if (normalized.startsWith("#")) {
        return String.fromCodePoint(Number.parseInt(normalized.slice(1), 10));
      }
      return named[normalized] ?? `&${entity};`;
    })
    .replace(/\s+/g, " ")
    .trim();
}

function isProcurementEntry(text: string) {
  return procurementKeywordPatterns.some((pattern) => pattern.test(text));
}

function extractAgency(xml: string, text: string) {
  const tagged =
    readXmlTag(xml, ["orgao", "órgão", "nomeOrgao", "hierarquia", "artCategory"]) ??
    null;
  if (tagged) {
    return sanitizeShortText(tagged, 260);
  }

  const match =
    text.match(/\b(?:Órgão|Orgao|UASG|Unidade)\s*[:\-]\s*([^.;\n]{4,180})/i) ??
    text.match(/\b([A-ZÁÉÍÓÚÂÊÔÃÕÇ][A-ZÁÉÍÓÚÂÊÔÃÕÇ\s./-]{8,180})\s+(?:AVISO\s+DE|PREG[AÃ]O|CONCORR[EÊ]NCIA)/i);

  return sanitizeShortText(match?.[1] ?? null, 260);
}

function extractModality(text: string) {
  const patterns: Array<[RegExp, string]> = [
    [/\bpreg[aã]o\s+eletr[oô]nico\b/i, "Pregão Eletrônico"],
    [/\bpreg[aã]o\s+presencial\b/i, "Pregão Presencial"],
    [/\bpreg[aã]o\b/i, "Pregão"],
    [/\bconcorr[eê]ncia\b/i, "Concorrência"],
    [/\bdispensa\b/i, "Dispensa"],
    [/\binexigibilidade\b/i, "Inexigibilidade"],
    [/\bchamamento\s+p[uú]blico\b/i, "Chamamento Público"],
    [/\blicita[cç][aã]o\b/i, "Licitação"]
  ];

  return patterns.find(([pattern]) => pattern.test(text))?.[1] ?? null;
}

function extractProcurementNumber(text: string, modality: string | null) {
  const modalityPattern = modality
    ? modality
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .replace(/\s+/g, "\\s+")
    : "(?:pregao|concorrencia|dispensa|inexigibilidade|licitacao|chamamento\\s+publico)";
  const patterns = [
    new RegExp(`\\b${modalityPattern}\\b[^\\d]{0,40}(?:n[ºo.]*)?\\s*([0-9]{1,8}\\s*/\\s*[0-9]{2,4}|[0-9]{1,10})`, "i"),
    /\b(?:aviso\s+de\s+)?(?:preg[aã]o|concorr[eê]ncia|dispensa|inexigibilidade)[^\d]{0,40}(?:n[ºo.]*)?\s*([0-9]{1,8}\s*\/\s*[0-9]{2,4}|[0-9]{1,10})/i
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) {
      return sanitizeShortText(match[1].replace(/\s+/g, ""), 120);
    }
  }

  return null;
}

function extractProcessNumber(text: string) {
  const match =
    text.match(/\bprocesso\s*(?:administrativo)?\s*(?:n[ºo.]*)?\s*[:\-]?\s*([0-9A-Za-z./-]{4,40})/i) ??
    text.match(/\bproc\.\s*(?:n[ºo.]*)?\s*([0-9A-Za-z./-]{4,40})/i);

  return sanitizeShortText(match?.[1] ?? null, 120);
}

function extractObjectSummary(text: string) {
  const match =
    text.match(/\bobjeto\s*[:\-]\s*([\s\S]{20,900}?)(?:\s+(?:Edital|Entrega|Abertura|Data|Processo|UASG)\b|$)/i) ??
    text.match(/\bcontrata[cç][aã]o\s+de\s+([\s\S]{20,700}?)(?:\s+(?:Edital|Entrega|Abertura|Data|Processo)\b|$)/i);
  const source = match?.[1] ?? text;
  return sanitizeLongText(source, 900) ?? "Objeto não identificado no texto do DOU.";
}

function inferTitle(text: string) {
  const match = text.match(/\b(?:AVISO\s+DE\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]+|PREG[AÃ]O\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]+|CONCORR[EÊ]NCIA\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ\s]+)/i);
  return sanitizeShortText(match?.[0] ?? null, 180);
}

function extractUrls(text: string) {
  const matches = text.match(/https?:\/\/[^\s<>"')]+/gi) ?? [];
  return [...new Set(matches.map((url) => url.replace(/[),.;]+$/, "")))].slice(0, 12);
}

function isDirectEditalUrl(url: string) {
  return /\.(pdf|zip|doc|docx|odt)(?:[?#].*)?$/i.test(url) || /edital/i.test(url);
}

async function findDuplicateOpportunity(candidate: DouEntryCandidate) {
  const since = new Date(candidate.publicationDate);
  since.setDate(since.getDate() - duplicateLookbackDays);
  const agencyNormalized = normalizeAgencyName(candidate.agency);
  const modalityNormalized = normalizeModalityName(candidate.modality);
  const processNumber = normalizeProcessNumber(candidate.processNumber);
  const procurementNumber = normalizeNoticeNumber(candidate.procurementNumber);
  const objectTokens = extractImportantObjectTokens(candidate.objectSummary);
  const duplicateWhereClauses = [
    processNumber
      ? {
          externalProcessNumber: {
            contains: processNumber
          }
        }
      : undefined,
    procurementNumber
      ? {
          procurementNumber: {
            contains: procurementNumber
          }
        }
      : undefined,
    agencyNormalized
      ? {
          agencyNormalized: {
            contains: agencyNormalized.slice(0, 80)
          }
        }
      : undefined,
    objectTokens[0]
      ? {
          queryTextNormalized: {
            contains: objectTokens[0]
          }
        }
      : undefined
  ].filter(Boolean) as Prisma.RadarOpportunityIndexWhereInput[];

  const rows = await prisma.radarOpportunityIndex.findMany({
    where: {
      OR: duplicateWhereClauses.length > 0 ? duplicateWhereClauses : undefined,
      dataPublicacaoPncp: {
        gte: since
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
    const match = classifyOpportunityDuplicate(
      {
        id: candidate.id,
        source: "DOU",
        agency: candidate.agency,
        agencyNormalized,
        modality: candidate.modality,
        modalidadeNormalized: modalityNormalized,
        processNumber,
        procurementNumber,
        objectSummary: candidate.objectSummary,
        publicationDate: candidate.publicationDate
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

    if (match.kind === "STRONG") {
      return match;
    }

    if (
      duplicateRank(match.kind) > duplicateRank(bestMatch.kind) ||
      (duplicateRank(match.kind) === duplicateRank(bestMatch.kind) && match.score > bestMatch.score)
    ) {
      bestMatch = match;
    }
  }

  if (bestMatch.kind === "NONE" && objectTokens.length > 0) {
    douLogger.debug("DOU duplicate lookup found no match.", {
      candidateId: candidate.id,
      objectTokens
    });
  }

  return bestMatch;
}

async function persistDouOpportunity(candidate: DouEntryCandidate, duplicateMatch: OpportunityDuplicateMatch) {
  await prisma.radarOpportunityIndex.upsert({
    where: { numeroControlePncp: candidate.id },
    create: {
      numeroControlePncp: candidate.id,
      source: "DOU",
      confidence: candidate.confidence,
      procurementNumber: candidate.procurementNumber,
      processo: candidate.processNumber,
      sourceUrl: candidate.sourceUrl ?? candidate.externalUrl,
      sourceRawText: candidate.rawSnippet,
      externalProcessNumber: candidate.processNumber ?? candidate.procurementNumber,
      externalPortalName: "Diário Oficial da União",
      editalAvailable: candidate.editalAvailable,
      possibleDuplicateOf: duplicateMatch.kind === "PROBABLE" ? duplicateMatch.matchedId : null,
      duplicateCandidate: duplicateMatch.kind === "PROBABLE",
      duplicateReason: duplicateMatch.kind === "PROBABLE" ? duplicateMatch.reason : null,
      duplicateScore: duplicateMatch.kind === "PROBABLE" ? duplicateMatch.score : null,
      objetoCompra: candidate.objectSummary,
      queryTextNormalized: normalizeLooseText([
        candidate.title,
        candidate.agency,
        candidate.modality,
        candidate.processNumber,
        candidate.procurementNumber,
        candidate.objectSummary,
        candidate.rawSnippet
      ].filter(Boolean).join(" "))?.slice(0, 2600) ?? null,
      agency: candidate.agency ?? "Órgão não informado",
      agencyNormalized: normalizeAgencyName(candidate.agency),
      modalidadeNome: candidate.modality,
      modalidadeNormalized: normalizeModalityName(candidate.modality),
      situacaoCompraNome: "Publicado no DOU",
      situacaoNormalized: "publicado no dou",
      dataPublicacaoPncp: candidate.publicationDate,
      linkSistemaOrigem: candidate.externalUrl,
      linkProcessoEletronico: candidate.directEditalUrl ?? candidate.externalUrl,
      sourceKind: `dou-inlabs:${candidate.section}`,
      sourceUpdatedAt: candidate.publicationDate,
      sourceCapturedAt: new Date()
    },
    update: {
      sourceRawText: candidate.rawSnippet,
      queryTextNormalized: normalizeLooseText([
        candidate.title,
        candidate.agency,
        candidate.modality,
        candidate.processNumber,
        candidate.procurementNumber,
        candidate.objectSummary,
        candidate.rawSnippet
      ].filter(Boolean).join(" "))?.slice(0, 2600) ?? null,
      objetoCompra: candidate.objectSummary,
      agency: candidate.agency ?? "Órgão não informado",
      agencyNormalized: normalizeAgencyName(candidate.agency),
      sourceUrl: candidate.sourceUrl ?? candidate.externalUrl,
      sourceCapturedAt: new Date()
    }
  });
}

function duplicateRank(kind: OpportunityDuplicateMatch["kind"]) {
  if (kind === "STRONG") return 4;
  if (kind === "PROBABLE") return 3;
  if (kind === "WEAK") return 2;
  return 1;
}

function buildDouOpportunityId(input: {
  date: Date;
  section: InlabsSection;
  agency: string | null;
  modality: string | null;
  procurementNumber: string | null;
  processNumber: string | null;
  objectSummary: string;
  fileName: string;
}) {
  const dateKey = input.date.toISOString().slice(0, 10).replace(/-/g, "");
  const digest = createHash("sha256")
    .update([
      input.section,
      input.agency,
      input.modality,
      input.procurementNumber,
      input.processNumber,
      input.objectSummary,
      input.fileName
    ].map((value) => normalizeLooseText(value)).join("|"))
    .digest("hex")
    .slice(0, 18);

  return `DOU-${dateKey}-${digest}`;
}

function normalizeSections(value: string[] | undefined): InlabsSection[] {
  const valid = new Set<InlabsSection>(["DO1", "DO2", "DO3", "DO1E", "DO2E", "DO3E"]);
  const candidates = value?.length ? value : defaultSections;
  const normalized = candidates
    .flatMap((item) => item.split(","))
    .map((item) => item.trim().toUpperCase())
    .filter((item): item is InlabsSection => valid.has(item as InlabsSection));

  return [...new Set(normalized)].length > 0 ? [...new Set(normalized)] : defaultSections;
}

function normalizeInlabsDate(value: string | undefined) {
  if (value?.trim()) {
    const parsed = parseInlabsDate(value.trim());
    return parsed.toISOString().slice(0, 10);
  }

  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date());
}

function parseInlabsDate(value: string) {
  const normalized = value.trim();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) {
    throw new AppError({
      message: "Data DOU inválida. Use YYYY-MM-DD.",
      code: "DOU_INVALID_DATE",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const date = new Date(`${normalized}T12:00:00.000Z`);
  if (Number.isNaN(date.getTime())) {
    throw new AppError({
      message: "Data DOU inválida. Use YYYY-MM-DD.",
      code: "DOU_INVALID_DATE",
      statusCode: 400,
      exposeMessage: true
    });
  }

  return date;
}

function resolveMaxEntries(value: number | undefined) {
  const parsed = Number(value ?? process.env.DOU_INGEST_MAX_ENTRIES ?? 800);
  if (!Number.isFinite(parsed)) {
    return 800;
  }
  return Math.max(1, Math.min(Math.trunc(parsed), 5000));
}

function sanitizeShortText(value: string | null | undefined, maxLength: number) {
  const clean = value?.replace(/\s+/g, " ").trim();
  if (!clean) {
    return null;
  }
  return clean.slice(0, maxLength);
}

function sanitizeLongText(value: string | null | undefined, maxLength: number) {
  const clean = value?.replace(/\s+/g, " ").trim();
  if (!clean) {
    return null;
  }
  return clean.slice(0, maxLength);
}

function normalizeLooseText(value: string | null | undefined) {
  return normalizeSearchText(value);
}
