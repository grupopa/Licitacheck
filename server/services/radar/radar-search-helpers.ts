import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { stripHtmlToText } from "@/lib/text";
import { normalizeSearchText } from "@/server/services/radar/opportunity-normalization";
import {
  isTerminalRadarOpportunityStatus
} from "@/server/services/radar/radar-opportunity-status-service";
import { logger } from "@/server/logging/logger";
import { parsePncpDateTime } from "@/server/services/radar/radar-utils";
import type {
  PncpSearchItem,
  RadarSearchInput
} from "@/server/services/radar/radar-server-types";

const searchLogger = logger.child({ scope: "radar-search-helpers" });

export function normalizeLooseText(value: string | undefined | null) {
  return normalizeSearchText(value);
}

export function parseNumeroControlePncp(value: string) {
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

export function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const parsed = parseNumeroControlePncp(numeroControlePncp.trim());

  if (!parsed) {
    return "https://pncp.gov.br/app/editais";
  }

  return `https://pncp.gov.br/app/editais/${parsed.cnpj}/${parsed.ano}/${parsed.sequencial}`;
}

const RADAR_STOP_WORDS = new Set([
  "para",
  "com",
  "dos",
  "das",
  "nos",
  "nas",
  "de",
  "da",
  "do",
  "em",
  "por",
  "sem",
  "sob",
  "uma",
  "uns",
  "umas",
  "que"
]);

export function tokenizePhrase(phrase: string): string[] {
  return phrase
    .split(/\s+/)
    .map((t) => t.trim())
    .filter((t) => t.length >= 3 && !RADAR_STOP_WORDS.has(t));
}

/**
 * Splits a query into groups (OR) each containing phrase tokens (AND).
 * Comma-separated segments become independent groups so that
 * "engenharia, projetos tecnicos" matches documents that have
 * "engenharia" OR ("projetos" AND "tecnicos").
 */
export function extractRadarQueryGroups(value: string | undefined): string[][] {
  const raw = String(value ?? "").trim();
  if (!raw) return [];

  const segments = raw.split(/,/).map((segment) => normalizeLooseText(segment));
  const groups: string[][] = [];

  for (const seg of segments) {
    const tokens = [...new Set(tokenizePhrase(seg))];
    if (tokens.length > 0) {
      groups.push(tokens);
    }
  }

  return groups.slice(0, 20);
}

export function extractRadarQueryTokens(value: string | undefined) {
  const normalized = normalizeLooseText(value ?? "");
  if (!normalized) {
    return [] as string[];
  }

  const tokens = normalized
    .split(/\s+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 3 && !RADAR_STOP_WORDS.has(token));

  return [...new Set(tokens)].slice(0, 20);
}

export function dedupeByControlNumber(items: PncpSearchItem[]) {
  const map = new Map<string, PncpSearchItem>();

  for (const item of items) {
    if (!item.numeroControlePNCP) {
      continue;
    }

    map.set(item.numeroControlePNCP, item);
  }

  return [...map.values()];
}

export function isActiveRadarOpportunity(
  item: PncpSearchItem,
  options?: {
    onlyOpen?: boolean;
    referenceDate?: Date;
  }
) {
  const status = normalizeLooseText(item.situacaoCompraNome);
  if (isTerminalRadarOpportunityStatus({ situacaoNormalized: status })) {
    return false;
  }

  if (options?.onlyOpen) {
    const referenceDate = options.referenceDate ?? new Date();
    const openingAt = parsePncpDateTime(item.dataAberturaProposta);
    const closingAt = parsePncpDateTime(item.dataEncerramentoProposta);

    if (closingAt) {
      return closingAt >= referenceDate;
    }

    if (openingAt) {
      return openingAt >= referenceDate;
    }

    return true;
  }

  return true;
}

export function matchesRadarFilter(item: PncpSearchItem, input: RadarSearchInput) {
  const queryGroups = extractRadarQueryGroups(input.query);
  const normalizedObject = normalizeLooseText(item.objetoCompra);
  const normalizedAgency = normalizeLooseText(item.orgaoEntidade?.razaoSocial);
  const normalizedControl = normalizeLooseText(item.numeroControlePNCP);
  const normalizedCity = normalizeLooseText(item.unidadeOrgao?.municipioNome);
  const normalizedModality = normalizeLooseText(item.modalidadeNome);
  const normalizedUnit = normalizeLooseText(item.unidadeOrgao?.nomeUnidade);
  const normalizedUf = normalizeLooseText(item.unidadeOrgao?.ufSigla);
  const selectedUfs = new Set((input.ufs ?? []).map((value) => value.trim().toUpperCase()));
  const selectedModalities = (input.modalities ?? []).map((value) => normalizeLooseText(value));
  const uf = (item.unidadeOrgao?.ufSigla ?? "").toUpperCase();
  const selectedCnpj = String(input.cnpj ?? "").replace(/\D/g, "");
  const itemCnpj = String(item.orgaoEntidade?.cnpj ?? "").replace(/\D/g, "");
  const selectedUnit = (input.codigoUnidadeAdministrativa ?? "").trim();
  const itemUnit = (item.unidadeOrgao?.codigoUnidade ?? "").trim();
  const selectedDispute = Number(input.codigoModoDisputa);

  if (queryGroups.length > 0) {
    // Expanded searchable text: include city, modality, UF, and unit name
    // so keywords matching any of these fields also return results.
    const searchableText = [
      normalizedObject,
      normalizedAgency,
      normalizedControl,
      normalizedCity,
      normalizedModality,
      normalizedUf,
      normalizedUnit
    ]
      .filter(Boolean)
      .join(" ");
    const matchesAnyGroup = queryGroups.some((groupTokens) =>
      groupTokens.every((token) => searchableText.includes(token))
    );

    if (!matchesAnyGroup) {
      searchLogger.info("radar_filter_keyword_rejected", {
        controlNumber: item.numeroControlePNCP?.slice(0, 30),
        queryGroups: queryGroups.map((g) => g.join(" ")).slice(0, 5),
        reason: "no_keyword_match_in_searchable_fields"
      });
      return false;
    }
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

  if (selectedCnpj.length > 0 && itemCnpj !== selectedCnpj) {
    return false;
  }

  if (selectedUnit.length > 0 && itemUnit !== selectedUnit) {
    return false;
  }

  if (
    Number.isFinite(selectedDispute) &&
    selectedDispute >= 1 &&
    selectedDispute <= 6 &&
    item.modoDisputaId !== selectedDispute
  ) {
    return false;
  }

  return true;
}

export function inferPlatformFromSourceUrl(value: string | null | undefined) {
  const normalized = normalizeSafeExternalUrl(value)?.toLowerCase() ?? "";

  if (!normalized) {
    return null;
  }

  if (normalized.includes("bll")) {
    return "BLL Compras";
  }

  if (normalized.includes("licitar") && normalized.includes("digital")) {
    return "Licitar Digital";
  }

  if (normalized.includes("compras.gov") || normalized.includes("comprasnet")) {
    return "Compras.gov.br";
  }

  if (normalized.includes("bnc")) {
    return "BNC";
  }

  if (normalized.includes("portalcompraspublicas")) {
    return "Portal de Compras Públicas";
  }

  return null;
}

export async function fetchPncpVisibleTitle(pageUrl: string) {
  const safeUrl = normalizeSafeExternalUrl(pageUrl);
  if (!safeUrl) return null;

  try {
    const response = await fetch(safeUrl, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok) {
      return null;
    }

    const html = await response.text();
    const h1 = html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1];
    const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
    const visible = stripHtmlToText(h1 ?? title ?? "").replace(/\s+/g, " ").trim();

    if (!visible || /portal nacional de contrata/i.test(visible)) {
      return {
        title: null,
        html
      };
    }

    return {
      title: visible.slice(0, 240),
      html
    };
  } catch (error) {
    searchLogger.warn("Failed to fetch PNCP public page title.", {
      pageUrl: safeUrl,
      error
    });
    return null;
  }
}

export function pickSessionDate(detail: { dataAberturaProposta?: string | null; dataEncerramentoProposta?: string | null } & Record<string, unknown>): {
  value: string;
  source: "session" | "opening" | "closing" | "fallback";
} {
  const explicitSessionDate = detail.dataSessao;

  if (typeof explicitSessionDate === "string" && explicitSessionDate.trim()) {
    return {
      value: new Date(explicitSessionDate).toISOString(),
      source: "session"
    };
  }

  if (detail.dataAberturaProposta) {
    return {
      value: new Date(detail.dataAberturaProposta).toISOString(),
      source: "opening"
    };
  }

  if (detail.dataEncerramentoProposta) {
    return {
      value: new Date(detail.dataEncerramentoProposta).toISOString(),
      source: "closing"
    };
  }

  return {
    value: new Date().toISOString(),
    source: "fallback"
  };
}
