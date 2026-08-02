/**
 * Tender Monitor Configuration.
 *
 * Reads from environment variables with sensible defaults.
 * Does NOT use the Zod-validated serverEnv to avoid coupling the
 * tender subsystem to the full app env schema during CLI-only runs.
 */

export interface TenderConfig {
  enabled: boolean;
  defaultDaysAhead: number;
  maxPagesPerSource: number;
  minRelevanceScore: number;
  downloadDocuments: boolean;
  extractText: boolean;
  rateLimitMs: number;
  browserTimeoutMs: number;
  connectorsEnabled: string[];
  storageDir: string;
}

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value) return fallback;
  const normalized = value.trim().toLowerCase();
  return ["true", "1", "yes", "on"].includes(normalized);
}

function parseNumber(value: string | undefined, fallback: number): number {
  if (!value) return fallback;
  const parsed = Number(value);
  return Number.isFinite(parsed) ? parsed : fallback;
}

function parseList(value: string | undefined, fallback: string[]): string[] {
  if (!value) return fallback;
  return value
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
}

export function loadTenderConfig(): TenderConfig {
  return {
    enabled: parseBoolean(process.env.TENDERS_MONITOR_ENABLED, true),
    defaultDaysAhead: parseNumber(process.env.TENDERS_DEFAULT_DAYS_AHEAD, 7),
    maxPagesPerSource: parseNumber(process.env.TENDERS_MAX_PAGES_PER_SOURCE, 5),
    minRelevanceScore: parseNumber(process.env.TENDERS_MIN_RELEVANCE_SCORE, 6),
    downloadDocuments: parseBoolean(process.env.TENDERS_DOWNLOAD_DOCUMENTS, false),
    extractText: parseBoolean(process.env.TENDERS_EXTRACT_TEXT, true),
    rateLimitMs: parseNumber(process.env.TENDERS_RATE_LIMIT_MS, 1200),
    browserTimeoutMs: parseNumber(process.env.TENDERS_BROWSER_TIMEOUT_MS, 60000),
    connectorsEnabled: parseList(process.env.TENDERS_CONNECTORS_ENABLED, [
      "pncp",
      "sc",
      "al",
      "df",
      "ma",
      "licitardigital",
      "pi",
      "se",
      "to",
      "mt",
      "ro",
      "mg",
      "ba",
      "pa",
      "pe",
      "pb",
      "am",
      "rs",
      "rj",
      "compras-gov",
      "es",
      "fiemg",
      "firjan",
      "fiergs",
      "fiems",
      "fieb",
      "fiesc",
      "sfiemt",
      "sfiec",
      "senai_cetiqt",
      "itaipu",
      "secec"
    ]),
    storageDir: process.env.TENDERS_STORAGE_DIR || "./storage/tenders"
  };
}

export const tenderConfig = loadTenderConfig();
