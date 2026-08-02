/**
 * Hash and Serialization Utilities — Shared across the codebase.
 *
 * Consolidates stableStringify, buildContentHash, and hasRecordValue
 * into a single shared module to eliminate duplication.
 */

export function stableStringify(value: unknown): string {
  if (value == null || typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map((item) => stableStringify(item)).join(",")}]`;
  return `{${Object.entries(value as Record<string, unknown>)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([key, item]) => `${JSON.stringify(key)}:${stableStringify(item)}`)
    .join(",")}}`;
}

export function buildContentHash(value: unknown): string {
  return createHash(stableStringify(value));
}

export function hasRecordValue(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function normalizeHashText(value: string): string {
  return value.trim().replace(/\s+/g, " ").toLowerCase();
}

function createHash(value: string): string {
  let hash = 0;
  for (let i = 0; i < value.length; i++) {
    const char = value.charCodeAt(i);
    hash = ((hash << 5) - hash + char) | 0;
  }
  return Math.abs(hash).toString(16).padStart(8, "0");
}
