/**
 * Tender Normalizer — normalization, deduplication, and fingerprinting.
 *
 * Handles Brazilian date/currency formats, text normalization,
 * keyword detection, relevance scoring, and fingerprint generation
 * for deduplication across multiple sources.
 */

import { createHash } from "node:crypto";

// ---------------------------------------------------------------------------
// Timezone utilities (BRT = UTC-3)
// ---------------------------------------------------------------------------

const BRT_OFFSET_MS = 3 * 60 * 60 * 1000; // 3 hours in milliseconds

/**
 * Converts a date string from BRT (Brazilian Time) to UTC.
 * Brazilian government APIs return times in BRT (UTC-3).
 * This function adds 3 hours to convert to UTC for proper storage.
 * Returns ISO string (YYYY-MM-DDTHH:MM:SS.000Z) or null.
 */
export function brtToUtc(dateStr: string | null | undefined): string | null {
  if (!dateStr) return null;
  const trimmed = dateStr.trim();
  
  // Parse ISO format
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})[T\s](\d{2}):(\d{2})(?::(\d{2}))?/);
  if (isoMatch) {
    const [, year, month, day, hours, minutes, seconds] = isoMatch;
    const date = new Date(
      Date.UTC(
        parseInt(year!),
        parseInt(month!) - 1,
        parseInt(day!),
        parseInt(hours!),
        parseInt(minutes!),
        seconds ? parseInt(seconds) : 0
      )
    );
    // Add BRT offset to convert to UTC
    const utcDate = new Date(date.getTime() + BRT_OFFSET_MS);
    return utcDate.toISOString();
  }
  
  // Parse BR format: DD/MM/YYYY HH:MM
  const brMatch = trimmed.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\s+(\d{1,2}):(\d{2})(?::(\d{2}))?/);
  if (brMatch) {
    const [, day, month, year, hours, minutes, seconds] = brMatch;
    const date = new Date(
      Date.UTC(
        parseInt(year!),
        parseInt(month!) - 1,
        parseInt(day!),
        parseInt(hours!),
        parseInt(minutes!),
        seconds ? parseInt(seconds) : 0
      )
    );
    // Add BRT offset to convert to UTC
    const utcDate = new Date(date.getTime() + BRT_OFFSET_MS);
    return utcDate.toISOString();
  }
  
  // Fallback: try parsing as-is
  const parsed = new Date(trimmed);
  if (!Number.isNaN(parsed.getTime())) {
    // Assume it's already in BRT, add offset
    const utcDate = new Date(parsed.getTime() + BRT_OFFSET_MS);
    return utcDate.toISOString();
  }
  
  return null;
}

// ---------------------------------------------------------------------------
// Text normalization
// ---------------------------------------------------------------------------

export function removeAccents(input: string): string {
  return input.normalize("NFD").replace(/[\u0300-\u036f]/g, "");
}

export function normalizeText(input: string): string {
  return removeAccents(input)
    .toLowerCase()
    .replace(/[^a-z0-9\s/-]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export function normalizeObjeto(input: string): string {
  const normalized = normalizeText(input);
  // Remove common procurement prefixes that don't add identity value
  return normalized
    .replace(
      /^(contratacao de|aquisicao de|prestacao de servicos de|fornecimento de|registro de precos para)\s+/,
      ""
    )
    .trim();
}

// ---------------------------------------------------------------------------
// Date normalization (BR format)
// ---------------------------------------------------------------------------

/**
 * Normalizes various Brazilian date formats to ISO YYYY-MM-DD.
 * Accepts: DD/MM/YYYY, DD-MM-YYYY, DD.MM.YYYY, YYYY-MM-DD
 */
export function normalizeDateBR(input: string): string | null {
  if (!input) return null;
  const trimmed = input.trim();

  // Already ISO format
  const isoMatch = trimmed.match(/^(\d{4})-(\d{2})-(\d{2})/);
  if (isoMatch) {
    const [, year, month, day] = isoMatch;
    if (isValidDate(year!, month!, day!)) return `${year}-${month}-${day}`;
    return null;
  }

  // BR format: DD/MM/YYYY or DD-MM-YYYY or DD.MM.YYYY
  const brMatch = trimmed.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})/);
  if (brMatch) {
    const [, dayRaw, monthRaw, year] = brMatch;
    const day = dayRaw!.padStart(2, "0");
    const month = monthRaw!.padStart(2, "0");
    if (isValidDate(year!, month, day)) return `${year}-${month}-${day}`;
    return null;
  }

  // BR format with time: DD/MM/YYYY HH:MM
  const brTimeMatch = trimmed.match(/^(\d{1,2})[/.\-](\d{1,2})[/.\-](\d{4})\s+\d{1,2}:\d{2}/);
  if (brTimeMatch) {
    const [, dayRaw, monthRaw, year] = brTimeMatch;
    const day = dayRaw!.padStart(2, "0");
    const month = monthRaw!.padStart(2, "0");
    if (isValidDate(year!, month, day)) return `${year}-${month}-${day}`;
    return null;
  }

  return null;
}

function isValidDate(year: string, month: string, day: string): boolean {
  const y = parseInt(year, 10);
  const m = parseInt(month, 10);
  const d = parseInt(day, 10);
  if (m < 1 || m > 12 || d < 1 || d > 31 || y < 1900 || y > 2100) return false;
  const date = new Date(y, m - 1, d);
  return date.getFullYear() === y && date.getMonth() === m - 1 && date.getDate() === d;
}

// ---------------------------------------------------------------------------
// Currency normalization (BR format)
// ---------------------------------------------------------------------------

/**
 * Normalizes Brazilian currency strings to a number.
 * Accepts: R$ 1.234.567,89 | 1234567,89 | 1,234,567.89
 */
export function normalizeCurrencyBR(input: string): number | null {
  if (!input) return null;
  let cleaned = input.trim().replace(/^R\$\s*/, "");

  // Detect BR format (dots as thousands, comma as decimal)
  if (/^\d{1,3}(\.\d{3})*(,\d{1,2})?$/.test(cleaned)) {
    cleaned = cleaned.replace(/\./g, "").replace(",", ".");
  } else if (/^\d+(,\d{1,2})$/.test(cleaned)) {
    // Simple: 1234,56
    cleaned = cleaned.replace(",", ".");
  }

  const value = parseFloat(cleaned);
  if (!Number.isFinite(value) || value < 0) return null;
  return value;
}

// ---------------------------------------------------------------------------
// Keyword detection
// ---------------------------------------------------------------------------

export function extractDetectedKeywords(text: string, keywords: string[]): string[] {
  const normalized = normalizeText(text);
  return keywords.filter((kw) => {
    const normalizedKw = normalizeText(kw);
    return normalized.includes(normalizedKw);
  });
}

// ---------------------------------------------------------------------------
// Relevance score (basic — used when classifier is not invoked separately)
// ---------------------------------------------------------------------------

export function calculateRelevanceScore(text: string, keywords: string[]): number {
  const detected = extractDetectedKeywords(text, keywords);
  // Simple: 2 points per keyword match, capped at 20
  return Math.min(detected.length * 2, 20);
}

// ---------------------------------------------------------------------------
// Fingerprint / Deduplication
// ---------------------------------------------------------------------------

export type FingerprintInput = {
  sourceId?: string;
  uf?: string;
  orgao?: string;
  modalidade?: string;
  numero?: string;
  ano?: string;
  processo?: string;
  objeto?: string;
  dataAbertura?: string;
  pncpUrl?: string;
};

/**
 * Builds a deterministic fingerprint for deduplication.
 *
 * Priority:
 * 1. PNCP URL (strongest identifier)
 * 2. orgao + modalidade + numero + ano (strong key)
 * 3. Normalized objeto + orgao + dataAbertura + modalidade (fallback)
 */
export function buildTenderFingerprint(input: FingerprintInput): string {
  // Strategy 1: PNCP URL is the strongest identifier
  if (input.pncpUrl) {
    return hashString(`pncp:${input.pncpUrl.trim().toLowerCase()}`);
  }

  // Strategy 2: Strong key from structured fields
  const orgaoNorm = normalizeText(input.orgao ?? "");
  const modalidadeNorm = normalizeText(input.modalidade ?? "");
  const numero = (input.numero ?? "").replace(/\D/g, "");
  const ano = (input.ano ?? "").replace(/\D/g, "");

  if (orgaoNorm && modalidadeNorm && numero && ano) {
    const strongKey = `strong:${orgaoNorm}|${modalidadeNorm}|${numero}|${ano}`;
    return hashString(strongKey);
  }

  // Strategy 3: Fallback — normalized object text + available fields
  const objetoNorm = normalizeObjeto(input.objeto ?? "");
  const dataAbertura = input.dataAbertura ?? "";
  const fallbackKey = `fallback:${orgaoNorm}|${modalidadeNorm}|${objetoNorm.slice(0, 120)}|${dataAbertura}`;
  return hashString(fallbackKey);
}

function hashString(input: string): string {
  return createHash("sha256").update(input).digest("hex").slice(0, 32);
}
