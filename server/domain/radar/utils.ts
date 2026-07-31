/**
 * Domain: Radar Utility Functions — Pure parsing and formatting.
 *
 * Extracted from radar-utils.ts (pure functions only).
 * No Prisma, no HTTP, no filesystem.
 */

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function parsePncpDateTime(value: string | null | undefined): Date | null {
  if (!value) return null;
  const trimmed = value.trim();
  if (!trimmed) return null;

  // Handle Brazilian format: "25/07/2026 14:30"
  const brMatch = trimmed.match(/^(\d{2})\/(\d{2})\/(\d{4})\s+(\d{2}):(\d{2})/);
  if (brMatch) {
    const [_, day, month, year, hours, minutes] = brMatch;
    const date = new Date(Number(year), Number(month) - 1, Number(day), Number(hours), Number(minutes));
    return Number.isNaN(date.getTime()) ? null : date;
  }

  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function sanitizeShortText(value: string | null | undefined, maxLen = 300): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) + "…" : cleaned;
}

export function sanitizeLongText(value: string | null | undefined, maxLen = 4000): string | null {
  if (!value) return null;
  const cleaned = value.replace(/\s+/g, " ").trim();
  return cleaned.length > maxLen ? cleaned.slice(0, maxLen) + "…" : cleaned;
}

export function parseIntegerLike(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value);
  if (typeof value !== "string") return null;
  const parsed = parseInt(value.replace(/[^\d-]/g, ""), 10);
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseNumberLike(value: unknown): number | null {
  if (typeof value === "number" && Number.isFinite(value)) return value;
  if (typeof value !== "string") return null;
  const parsed = Number(value.replace(/[^\d.,-]/g, "").replace(",", "."));
  return Number.isFinite(parsed) ? parsed : null;
}

export function parseLooseNumber(value: unknown): number | null {
  const result = parseNumberLike(value);
  return result != null && Number.isFinite(result) ? result : null;
}

export function normalizeTextOrNull(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.replace(/\s+/g, " ").trim();
  return trimmed || null;
}

export function toEstimatedCents(value: number | null | undefined): number | null {
  if (value == null) return null;
  return Math.round(value * 100);
}

export function parseNumeroControlePncp(value: string): {
  cnpjOrgao: string | null;
  sequencialCompra: number | null;
  anoCompra: number | null;
} {
  const match = value.match(/^(\d{14})-(\d+)-(\d+)\/(\d{4})$/);
  if (!match) {
    return { cnpjOrgao: null, sequencialCompra: null, anoCompra: null };
  }
  return {
    cnpjOrgao: match[1],
    sequencialCompra: Number(match[3]),
    anoCompra: Number(match[4]),
  };
}

export function sanitizePublicStatus(value: string | undefined) {
  if (!value) return "UNKNOWN";
  const normalized = value.trim().toUpperCase().replace(/[_\s]+/g, "_");
  const validStatuses = [
    "ABERTA", "ENCERRADA", "DESERTA", "ANULADA", "HOMOLOGADA",
    "CANCELADA", "SUSPENSA", "REVOGADA", "EM_ANDAMENTO"
  ];
  return validStatuses.includes(normalized) ? normalized : "UNKNOWN";
}

export function formatPncpDate(date: Date) {
  const day = String(date.getDate()).padStart(2, "0");
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const year = date.getFullYear();
  return `${day}/${month}/${year}`;
}

export function escapeSqlLikePattern(value: string) {
  return value.replace(/%/g, "\\%").replace(/_/g, "\\_");
}
