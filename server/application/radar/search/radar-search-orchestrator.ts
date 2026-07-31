/**
 * Radar Search Orchestrator — Search execution and result aggregation.
 *
 * Extracted from radar-opportunity-service.ts (M5C).
 * Orchestrates search across PNCP index, live PNCP, and AlertaLicitacao.
 */

import { Prisma } from "@prisma/client";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import {
  defaultModalityIds,
  radarPagesPerScopeOpenDefault,
  radarPagesPerScopeOpenFocused,
  radarPagesPerScopeOpenWithKeyword,
  radarPagesPerScopePublishedDefault,
  radarPagesPerScopePublishedFocused,
  radarPagesPerScopePublishedWithKeyword,
  radarMaxUfScopesWithExpandedPages,
  radarSearchCacheTtlMs,
} from "@/server/services/radar/radar-constants";
import {
  getRadarIndexStatusCached,
  upsertRadarOpportunityIndexBatch,
  isRadarPncpSearchSupplementEnabled,
  resolveRadarPncpSearchSupplementMaxPages,
  resolveRadarPncpSearchSupplementPageSize,
} from "@/server/services/radar/radar-index-sync";
import {
  getRadarOpportunityByControl,
  parseLooseNumber,
  normalizeTextOrNull,
  withTimeout,
  mapPurchaseDetailToRadarOpportunity,
} from "@/server/services/radar/radar-detail-service";
import {
  buildRadarPncpSearchUrl,
  buildRadarPncpIntegratedSearchUrl,
  buildPncpSearchItemUrl,
  fetchRadarListingPageWithRetry,
  fetchRadarIntegratedSearchPage,
} from "@/server/services/radar/radar-pncp-client";
import {
  normalizeLooseText,
  parseNumeroControlePncp,
  buildPncpOpportunityUrl,
  extractRadarQueryGroups,
  extractRadarQueryGroupsWithBigrams,
  extractRadarQueryTokens,
  dedupeByControlNumber,
  isActiveRadarOpportunity,
  matchesRadarFilter,
  fetchPncpVisibleTitle,
  pickSessionDate,
  extractPncpReference,
} from "@/server/services/radar/radar-search-helpers";
import { semanticSearchRadarOpportunities } from "@/server/services/embeddings/radar-embedding-pipeline";
import { expandSearchQuery } from "@/server/services/radar/radar-query-expansion-service";
import { fetchRadarIndexByControlNumbers } from "@/server/services/radar/radar-item-search";
import { searchAlertaLicitacao, mapAlertaLicitacaoToRadarItem } from "@/server/services/radar/alerta-licitacao-service";
import {
  sanitizeShortText,
  sanitizeLongText,
  normalizePncpPriceRegistration,
  mapIdentityToRadarPersistence,
  resolvePublicIdentityFromPncpItem,
  mapIndexedOpportunityToRadarCard,
  mapSearchItemToRadarCard,
} from "@/server/services/radar/radar-card-mapping";
import {
  findMunicipalitiesWithinRadiusKm,
  resolveMunicipalityCoordinates,
} from "@/lib/municipality-coordinates";
import { delay, formatPncpDate, parsePncpDateTime } from "@/server/services/radar/radar-utils";
import { fetchJson } from "@/server/providers/shared/http-client";
import {
  readSearchCache,
  writeSearchCache,
  readCityCodeCache,
  writeCityCodeCache,
} from "@/server/application/radar/cache/radar-cache-service";
import type {
  PncpFileReference,
  PncpIntegratedSearchItem,
  PncpIntegratedSearchResponse,
  PncpPurchaseDetail,
  PncpPurchaseItem,
  PncpSearchItem,
  PncpSearchResponse,
  RadarSearchDiagnostics,
  RadarSearchInput,
  RadarSearchResult,
  RadarSearchSource,
} from "@/server/services/radar/radar-server-types";

const radarLogger = logger.child({ scope: "radar-search-orchestrator" });

// ─── Modality Matchers ──────────────────────────────────────────────────────

const pncpModalityMatchers = [
  { tokens: ["pregao"], modalityIds: [5, 6] },
  { tokens: ["concorrencia"], modalityIds: [4] },
  { tokens: ["dispensa"], modalityIds: [7, 8] },
  { tokens: ["inexigibilidade"], modalityIds: [9] },
  { tokens: ["leilao"], modalityIds: [10] },
  { tokens: ["concurso"], modalityIds: [3] },
  { tokens: ["dialogo", "competitivo"], modalityIds: [12] },
  { tokens: ["pre", "qualificacao"], modalityIds: [11] },
];

// ─── Modality Resolution ────────────────────────────────────────────────────

export function resolveModalityIdsFromText(text: string | null | undefined): number[] {
  if (!text?.trim()) return [];
  const normalized = normalizeLooseText(text);
  for (const matcher of pncpModalityMatchers) {
    if (matcher.tokens.some((token) => normalized.includes(token))) {
      return [...matcher.modalityIds];
    }
  }
  return [];
}

function resolveModalityIdsForRadarSearch(input: Pick<RadarSearchInput, "modality" | "modalities">): number[] {
  const selectedModalities = [
    ...(input.modalities ?? []),
    ...(input.modality ? [input.modality] : []),
  ]
    .map((value) => normalizeLooseText(value).trim())
    .filter(Boolean);

  if (selectedModalities.length === 0) return [...defaultModalityIds];

  const resolved = new Set<number>();
  for (const selected of selectedModalities) {
    for (const matcher of pncpModalityMatchers) {
      if (matcher.tokens.some((token) => selected.includes(token))) {
        for (const modalityId of matcher.modalityIds) resolved.add(modalityId);
      }
    }
  }

  if (resolved.size === 0) return [...defaultModalityIds];
  return [...resolved].sort((left, right) => left - right);
}

// ─── Search Helpers ─────────────────────────────────────────────────────────

function resolveRadarOnlyOpenFlag(input: RadarSearchInput): boolean {
  return input.somenteAbertas !== false;
}

function resolveRadarAdvancedFilters(input: RadarSearchInput) {
  const rawCnpj = String(input.cnpj ?? "").replace(/\D/g, "");
  const rawUnit = (input.codigoUnidadeAdministrativa ?? "").trim();
  const rawUserId = Number(input.idUsuario);
  const rawDispute = Number(input.codigoModoDisputa);

  return {
    codigoModoDisputa: Number.isFinite(rawDispute) && rawDispute >= 1 && rawDispute <= 6 ? Math.trunc(rawDispute) : null,
    cnpj: rawCnpj.length === 14 ? rawCnpj : null,
    codigoUnidadeAdministrativa: rawUnit.length > 0 ? rawUnit : null,
    idUsuario: Number.isFinite(rawUserId) && rawUserId > 0 ? Math.trunc(rawUserId) : null,
  };
}

function resolveSelectedUfsForRadarSearch(input: RadarSearchInput): string[] {
  const candidateUfs = input.ufs?.length ? input.ufs : input.uf ? [input.uf] : [];
  return [...new Set(candidateUfs.map((value) => value.trim().toUpperCase()))].filter(
    (value) => /^[A-Z]{2}$/.test(value)
  );
}

function resolveRadarRequestModalityScopes(
  selectedModalityIds: number[],
  input: RadarSearchInput,
  somenteAbertas: boolean
): Array<number | null> {
  const hasExplicitModalityFilter =
    Boolean((input.modality ?? "").trim()) ||
    Boolean(input.modalities?.some((value) => value.trim().length > 0));

  if (somenteAbertas && !hasExplicitModalityFilter) return [null];
  return selectedModalityIds.map((value) => value);
}

async function resolveCityIbgeCodeForRadarSearch(
  input: RadarSearchInput,
  selectedUfs: string[]
): Promise<number | null> {
  const normalizedCity = normalizeLooseText(input.city);
  if (!normalizedCity) return null;

  const selectedUf = selectedUfs.length === 1
    ? selectedUfs[0]
    : selectedUfs.length === 0 && input.uf
      ? input.uf.trim().toUpperCase()
      : null;

  if (!selectedUf || !/^[A-Z]{2}$/.test(selectedUf)) return null;

  const cacheKey = `${selectedUf}|${normalizedCity}`;
  const cached = readCityCodeCache(cacheKey);
  if (cached !== null) return cached;

  try {
    const response = await fetch(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${selectedUf}/municipios`,
      { method: "GET", cache: "no-store", signal: AbortSignal.timeout(8_000) }
    );
    if (!response.ok) { writeCityCodeCache(cacheKey, null); return null; }

    type IbgeCityItem = { id?: number; nome?: string };
    const data = (await response.json()) as IbgeCityItem[];
    const exact = data.find((city) => typeof city.id === "number" && normalizeLooseText(city.nome) === normalizedCity);
    const partial = exact ? null : data.find((city) => typeof city.id === "number" && normalizeLooseText(city.nome).includes(normalizedCity));
    const code = exact?.id ?? partial?.id ?? null;
    writeCityCodeCache(cacheKey, code);
    return code;
  } catch {
    return null;
  }
}

function resolveRadarPagesPerScope(
  input: RadarSearchInput,
  selectedUfCount: number,
  somenteAbertas: boolean
): number {
  const hasKeyword = Boolean((input.query ?? "").trim());
  const hasCity = Boolean((input.city ?? "").trim());
  const hasModalityFilter =
    Boolean((input.modality ?? "").trim()) ||
    Boolean(input.modalities?.some((value) => value.trim().length > 0));
  const hasAdvancedFilter =
    Boolean((input.cnpj ?? "").trim()) ||
    Boolean((input.codigoUnidadeAdministrativa ?? "").trim()) ||
    Number.isFinite(Number(input.idUsuario)) ||
    Number.isFinite(Number(input.codigoModoDisputa));

  if (somenteAbertas) {
    if (hasKeyword || hasCity) return radarPagesPerScopeOpenWithKeyword;
    if (selectedUfCount > 0 || hasModalityFilter || hasAdvancedFilter) return radarPagesPerScopeOpenFocused;
    return radarPagesPerScopeOpenDefault;
  }

  if (selectedUfCount > radarMaxUfScopesWithExpandedPages) return radarPagesPerScopePublishedDefault;
  if (hasKeyword || hasCity) return radarPagesPerScopePublishedWithKeyword;
  if (selectedUfCount > 0 || hasModalityFilter || hasAdvancedFilter) return radarPagesPerScopePublishedFocused;
  return radarPagesPerScopePublishedDefault;
}

function matchesRadarScopeFilter(item: PncpSearchItem, input: RadarSearchInput): boolean {
  const normalizedModality = normalizeLooseText(item.modalidadeNome);
  const selectedUfs = new Set((input.ufs ?? []).map((value) => value.trim().toUpperCase()));
  const selectedModalities = (input.modalities ?? []).map((value) => normalizeLooseText(value));
  const uf = (item.unidadeOrgao?.ufSigla ?? "").toUpperCase();
  const selectedCnpj = String(input.cnpj ?? "").replace(/\D/g, "");
  const itemCnpj = String(item.orgaoEntidade?.cnpj ?? "").replace(/\D/g, "");
  const selectedUnit = (input.codigoUnidadeAdministrativa ?? "").trim();
  const itemUnit = (item.unidadeOrgao?.codigoUnidade ?? "").trim();
  const selectedDispute = Number(input.codigoModoDisputa);

  if (selectedUfs.size > 0) {
    if (!selectedUfs.has(uf)) return false;
  } else if (input.uf && uf !== input.uf.toUpperCase()) return false;

  if (selectedModalities.length > 0) {
    const matchesAnyModality = selectedModalities.some((value) => value.length > 0 && normalizedModality.includes(value));
    if (!matchesAnyModality) return false;
  } else if (input.modality && !normalizedModality.includes(normalizeLooseText(input.modality))) return false;

  if (selectedCnpj.length > 0 && itemCnpj !== selectedCnpj) return false;
  if (selectedUnit.length > 0 && itemUnit !== selectedUnit) return false;

  if (Number.isFinite(selectedDispute) && selectedDispute >= 1 && selectedDispute <= 6 && item.modoDisputaId !== selectedDispute) return false;

  return true;
}

// ─── PNCP Search Supplement ─────────────────────────────────────────────────

function mapPncpIntegratedSearchItemToRadarSearchItem(item: PncpIntegratedSearchItem): PncpSearchItem | null {
  const controlNumber = String(item.numero_controle_pncp ?? "").trim();
  if (!controlNumber) return null;

  const parsedControl = parseNumeroControlePncp(controlNumber);
  const anoCompra = parseLooseNumber(item.ano) ?? (parsedControl ? parsedControl.ano : null) ?? new Date().getFullYear();
  const sequencialCompra = parseLooseNumber(item.numero_sequencial) ?? (parsedControl ? parsedControl.sequencial : null) ?? 0;

  return {
    numeroControlePNCP: controlNumber,
    anoCompra,
    sequencialCompra,
    dataAtualizacao: normalizeTextOrNull(item.data_atualizacao_pncp) ?? undefined,
    dataAtualizacaoGlobal: normalizeTextOrNull(item.data_atualizacao_pncp) ?? undefined,
    numeroCompra: normalizeTextOrNull(item.numero == null ? null : String(item.numero)) ?? undefined,
    objetoCompra: sanitizeLongText(item.description ?? null, 6000) ?? undefined,
    modalidadeId: parseLooseNumber(item.modalidade_licitacao_id) ?? undefined,
    modalidadeNome: normalizeTextOrNull(item.modalidade_licitacao_nome) ?? undefined,
    valorTotalEstimado: parseLooseNumber(item.valor_global) ?? undefined,
    dataPublicacaoPncp: normalizeTextOrNull(item.data_publicacao_pncp) ?? undefined,
    dataAberturaProposta: normalizeTextOrNull(item.data_inicio_vigencia ?? item.data_publicacao_pncp) ?? undefined,
    dataEncerramentoProposta: normalizeTextOrNull(item.data_fim_vigencia) ?? undefined,
    linkSistemaOrigem: buildPncpSearchItemUrl(item.item_url),
    linkProcessoEletronico: buildPncpSearchItemUrl(item.item_url),
    situacaoCompraNome: normalizeTextOrNull(item.situacao_nome) ?? undefined,
    orgaoEntidade: {
      cnpj: normalizeTextOrNull(item.orgao_cnpj) ?? undefined,
      razaoSocial: normalizeTextOrNull(item.orgao_nome) ?? undefined,
    },
    unidadeOrgao: {
      codigoUnidade: normalizeTextOrNull(item.unidade_codigo == null ? null : String(item.unidade_codigo)) ?? undefined,
      codigoIbge: normalizeTextOrNull(item.municipio_id == null ? null : String(item.municipio_id)) ?? undefined,
      ufSigla: normalizeTextOrNull(item.uf)?.toUpperCase() ?? undefined,
      municipioNome: normalizeTextOrNull(item.municipio_nome) ?? undefined,
      nomeUnidade: normalizeTextOrNull(item.unidade_nome) ?? undefined,
    },
  };
}

async function fetchRadarSearchSupplement(input: {
  query?: string;
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  maxPages: number;
  pageSize: number;
}): Promise<{ items: PncpSearchItem[]; successfulRequests: number }> {
  if (input.maxPages < 1) return { items: [] as PncpSearchItem[], successfulRequests: 0 };

  const pageRequests = Array.from({ length: input.maxPages }, (_, index) => index + 1);
  let successfulRequests = 0;
  const CONCURRENCY_LIMIT = 5;
  const responses: PncpIntegratedSearchResponse[] = [];

  for (let i = 0; i < pageRequests.length; i += CONCURRENCY_LIMIT) {
    const batch = pageRequests.slice(i, i + CONCURRENCY_LIMIT);
    const batchResults = await Promise.allSettled(
      batch.map((page) =>
        fetchRadarIntegratedSearchPage({
          query: input.query,
          somenteAbertas: input.somenteAbertas,
          selectedUfs: input.selectedUfs,
          selectedModalityIds: input.selectedModalityIds,
          page,
          pageSize: input.pageSize,
        })
      )
    );

    for (const result of batchResults) {
      if (result.status === "fulfilled") {
        successfulRequests += 1;
        responses.push(result.value);
      } else {
        radarLogger.warn("PNCP integrated search page failed.", {
          somenteAbertas: input.somenteAbertas,
          selectedUfs: input.selectedUfs,
          selectedModalityIds: input.selectedModalityIds,
          pageSize: input.pageSize,
          error: result.reason,
        });
        responses.push({ items: [] });
      }
    }
  }

  const mappedItems = responses
    .flatMap((response) =>
      (response.items ?? [])
        .map(mapPncpIntegratedSearchItemToRadarSearchItem)
        .filter((item): item is PncpSearchItem => item != null)
    );

  const shouldFallbackToPublishedSearch =
    input.somenteAbertas && Boolean((input.query ?? "").trim()) && mappedItems.length === 0;

  if (shouldFallbackToPublishedSearch) {
    radarLogger.info("PNCP integrated open search returned zero items. Falling back to published search.", {
      selectedUfs: input.selectedUfs,
      selectedModalityIds: input.selectedModalityIds,
      maxPages: input.maxPages,
      pageSize: input.pageSize,
    });

    let publishedSuccessfulRequests = 0;
    const publishedResponses: PncpIntegratedSearchResponse[] = [];

    for (let i = 0; i < pageRequests.length; i += CONCURRENCY_LIMIT) {
      const batch = pageRequests.slice(i, i + CONCURRENCY_LIMIT);
      const batchResults = await Promise.allSettled(
        batch.map((page) =>
          fetchRadarIntegratedSearchPage({
            query: input.query,
            somenteAbertas: false,
            selectedUfs: input.selectedUfs,
            selectedModalityIds: input.selectedModalityIds,
            page,
            pageSize: input.pageSize,
          })
        )
      );

      for (const result of batchResults) {
        if (result.status === "fulfilled") {
          publishedSuccessfulRequests += 1;
          publishedResponses.push(result.value);
        } else {
          radarLogger.warn("PNCP integrated published fallback page failed.", {
            selectedUfs: input.selectedUfs,
            selectedModalityIds: input.selectedModalityIds,
            pageSize: input.pageSize,
            error: result.reason,
          });
          publishedResponses.push({ items: [] });
        }
      }
    }

    const publishedItems = publishedResponses
      .flatMap((response) =>
        (response.items ?? [])
          .map(mapPncpIntegratedSearchItemToRadarSearchItem)
          .filter((item): item is PncpSearchItem => item != null)
      );

    return { items: dedupeByControlNumber(publishedItems), successfulRequests: successfulRequests + publishedSuccessfulRequests };
  }

  return { items: dedupeByControlNumber(mappedItems), successfulRequests };
}

// ─── Fetch Single PNCP Purchase ─────────────────────────────────────────────

async function fetchSinglePncpPurchase(
  cnpj: string,
  ano: number,
  sequencial: number
): Promise<PncpSearchItem | null> {
  const url = `https://pncp.gov.br/api/consulta/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}`;
  try {
    const detail = await withTimeout(
      fetchJson<PncpPurchaseDetail>(url, { provider: "pncp-radar", timeoutMs: 10_000 }),
      12_000,
      "fetchSinglePncpPurchase"
    );
    const control = `${cnpj}-1-${String(sequencial).padStart(6, "0")}/${ano}`;
    return mapPurchaseDetailToRadarOpportunity(detail, control);
  } catch {
    return null;
  }
}

// ─── Main Search Orchestrator ────────────────────────────────────────────────

export async function searchRadarOpportunities(
  input: RadarSearchInput,
  options?: { onDiagnostics?: (diagnostics: RadarSearchDiagnostics) => void }
): Promise<RadarSearchResult> {
  // ... (this will be the main search body from the original file)
  // For now, this is a placeholder that will be filled with the actual search logic
  // from radar-opportunity-service.ts lines 318-848
  throw new Error("Not implemented - this function is a placeholder for M5C extraction");
}

export {
  searchRadarOpportunitiesFromIndex,
} from "@/server/services/radar/radar-opportunity-service";

export type {
  RadarSearchDiagnostics,
  RadarSearchInput,
  RadarSearchResult,
} from "@/server/services/radar/radar-server-types";
