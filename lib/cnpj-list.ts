import { isValidCnpj, normalizeCnpj } from "@/lib/cnpj";

const CNPJ_LIST_SEPARATOR = /[\n,;]+/;

export type ParsedCnpjList = {
  normalizedCnpjs: string[];
  invalidEntries: string[];
};

export function splitCnpjListTokens(value: string | null | undefined) {
  return String(value ?? "")
    .split(CNPJ_LIST_SEPARATOR)
    .map((token) => token.trim())
    .filter((token) => token.length > 0);
}

export function clampCnpjListInput(value: string | null | undefined, maxEntries: number) {
  const normalizedMaxEntries = Number.isFinite(maxEntries)
    ? Math.max(0, Math.floor(maxEntries))
    : 0;
  if (normalizedMaxEntries === 0) {
    return "";
  }

  return splitCnpjListTokens(value)
    .slice(0, normalizedMaxEntries)
    .join("\n");
}

export function parseCnpjListInput(value: string | null | undefined): ParsedCnpjList {
  const raw = String(value ?? "");
  if (!raw.trim()) {
    return {
      normalizedCnpjs: [],
      invalidEntries: []
    };
  }

  const normalizedCnpjs: string[] = [];
  const invalidEntries: string[] = [];
  const seen = new Set<string>();

  for (const token of raw.split(CNPJ_LIST_SEPARATOR)) {
    const entry = token.trim();
    if (!entry) {
      continue;
    }

    if (!isValidCnpj(entry)) {
      invalidEntries.push(entry);
      continue;
    }

    const normalized = normalizeCnpj(entry);
    if (!seen.has(normalized)) {
      seen.add(normalized);
      normalizedCnpjs.push(normalized);
    }
  }

  return {
    normalizedCnpjs,
    invalidEntries
  };
}
