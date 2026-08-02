import { delay } from "@/server/services/radar/radar-utils";
import {
  radarRateLimitBackoffMs,
  radarRateLimitBackoffMaxMs,
  radarRateLimitRetryAttempts,
  radarRequestTimeoutMs,
  radarRetryPageSize
} from "@/server/services/radar/radar-constants";
import type {
  PncpIntegratedSearchResponse,
  PncpSearchResponse
} from "@/server/services/radar/radar-server-types";
import {
  fetchJson,
  isHttpProviderError,
  type HttpProviderError
} from "@/server/infra/providers/shared/http-client";
import { logger } from "@/server/infra/logging/logger";
import { normalizeSearchText } from "@/lib/text";

const pncpLogger = logger.child({ scope: "radar-pncp-client" });

export function getRadarRateLimitBackoffMs(error: HttpProviderError, attempt: number) {
  // Priority: Retry-After header > exponential backoff
  const retryAfterMs = error.retryAfterMs ?? 0;
  const exponentialBackoffMs = radarRateLimitBackoffMs * 2 ** Math.max(0, attempt - 1);
  // Add jitter to prevent thundering herd
  const jitter = Math.random() * 1000;
  return Math.min(
    radarRateLimitBackoffMaxMs,
    Math.max(retryAfterMs + jitter, exponentialBackoffMs)
  );
}

export function isRadarRateLimitError(error: unknown): error is HttpProviderError {
  return isHttpProviderError(error) && error.status === 429;
}

export function buildRadarPncpSearchUrl(input: {
  mode?: "proposta" | "publicacao";
  somenteAbertas: boolean;
  uf: string | null;
  modalityId: number | null;
  cityIbgeCode?: number | null;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
  codigoModoDisputa?: number | null;
  cnpj?: string | null;
  codigoUnidadeAdministrativa?: string | null;
  idUsuario?: number | null;
}) {
  const mode = input.mode ?? (input.somenteAbertas ? "proposta" : "publicacao");
  // A API do PNCP agora exige codigoModalidadeContratacao em ambos os endpoints
  if (typeof input.modalityId !== "number") {
    throw new Error("A modalidade é obrigatória para consulta no PNCP (codigoModalidadeContratacao).");
  }

  const params = new URLSearchParams();
  params.set("dataFinal", input.endDate);
  params.set("pagina", String(input.page));
  params.set("tamanhoPagina", String(input.pageSize));
  params.set("codigoModalidadeContratacao", String(input.modalityId));

  // Endpoint publicacao aceita dataInicial para filtrar por data de publicação.
  // Endpoint proposta NÃO aceita dataInicial — usa dataEncerramentoProposta > now.
  if (mode === "publicacao") {
    params.set("dataInicial", input.startDate);
    if (typeof input.codigoModoDisputa === "number") {
      params.set("codigoModoDisputa", String(input.codigoModoDisputa));
    }
  } else if (!input.somenteAbertas) {
    params.set("dataInicial", input.startDate);
  }

  if (input.uf) {
    params.set("uf", input.uf);
  }

  if (typeof input.cityIbgeCode === "number" && Number.isFinite(input.cityIbgeCode)) {
    params.set("codigoMunicipioIbge", String(input.cityIbgeCode));
  }

  if (input.cnpj) {
    params.set("cnpj", input.cnpj);
  }

  if (input.codigoUnidadeAdministrativa) {
    params.set("codigoUnidadeAdministrativa", input.codigoUnidadeAdministrativa);
  }

  if (typeof input.idUsuario === "number" && Number.isFinite(input.idUsuario)) {
    params.set("idUsuario", String(input.idUsuario));
  }

  const endpoint = mode === "publicacao" ? "publicacao" : "proposta";
  return `https://pncp.gov.br/api/consulta/v1/contratacoes/${endpoint}?${params.toString()}`;
}

export function buildRadarPncpIntegratedSearchUrl(input: {
  query?: string;
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  page: number;
  pageSize: number;
}) {
  const params = new URLSearchParams();
  params.set("tipos_documento", "edital");
  params.set("ordenacao", "-data");
  params.set("pagina", String(input.page));
  params.set("tam_pagina", String(input.pageSize));

  // Normalize query for PNCP: remove accents and lowercase for consistency
  const rawQuery = (input.query ?? "").trim();
  if (rawQuery) {
    // Use normalizeSearchText for consistent accent handling with local search
    const normalizedQuery = normalizeSearchText(rawQuery);
    params.set("q", normalizedQuery);
  }

  if (input.somenteAbertas) {
    params.set("status", "recebendo_proposta");
  }

  if (input.selectedUfs.length > 0) {
    params.set("ufs", input.selectedUfs.join(","));
  }

  if (input.selectedModalityIds.length > 0) {
    params.set("modalidades", input.selectedModalityIds.join(","));
  }

  return `https://pncp.gov.br/api/search/?${params.toString()}`;
}

export async function fetchRadarListingPageWithRetry(input: {
  mode?: "proposta" | "publicacao";
  somenteAbertas: boolean;
  uf: string | null;
  modalityId: number | null;
  cityIbgeCode?: number | null;
  startDate: string;
  endDate: string;
  page: number;
  pageSize: number;
  codigoModoDisputa?: number | null;
  cnpj?: string | null;
  codigoUnidadeAdministrativa?: string | null;
  idUsuario?: number | null;
}) {
  const pageSizes = [...new Set([input.pageSize, radarRetryPageSize])];
  let lastError: unknown = null;

  for (const pageSize of pageSizes) {
    for (let attempt = 1; attempt <= radarRateLimitRetryAttempts + 1; attempt += 1) {
      try {
        return await fetchJson<PncpSearchResponse>(
          buildRadarPncpSearchUrl({
            ...input,
            pageSize
          }),
          {
            provider: "pncp-radar",
            timeoutMs: radarRequestTimeoutMs,
            headers: {
              "User-Agent": "LicitaCheck/2.0 (radar-sync)",
              "Accept": "application/json"
            }
          }
        );
      } catch (error) {
        lastError = error;

        if (isRadarRateLimitError(error) && attempt <= radarRateLimitRetryAttempts) {
          const backoffMs = getRadarRateLimitBackoffMs(error, attempt);
          pncpLogger.warn("PNCP radar request rate-limited. Retrying listing page.", {
            somenteAbertas: input.somenteAbertas,
            uf: input.uf,
            modalityId: input.modalityId,
            page: input.page,
            pageSize,
            attempt,
            backoffMs
          });
          await delay(backoffMs);
          continue;
        }

        break;
      }
    }
  }

  throw lastError ?? new Error("PNCP radar listing failed.");
}

export async function fetchRadarIntegratedSearchPage(input: {
  query?: string;
  somenteAbertas: boolean;
  selectedUfs: string[];
  selectedModalityIds: number[];
  page: number;
  pageSize: number;
}) {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= radarRateLimitRetryAttempts + 1; attempt += 1) {
    try {
      return await fetchJson<PncpIntegratedSearchResponse>(
        buildRadarPncpIntegratedSearchUrl(input),
        {
          provider: "pncp-radar",
          timeoutMs: radarRequestTimeoutMs,
          headers: {
            "User-Agent": "LicitaCheck/2.0 (radar-search)",
            "Accept": "application/json"
          }
        }
      );
    } catch (error) {
      lastError = error;

      const isRetryable =
        isRadarRateLimitError(error) ||
        (error instanceof TypeError && error.message.includes("fetch failed")) ||
        (error instanceof Error && (
          error.name === "ECONNRESET" ||
          error.name === "ECONNREFUSED" ||
          error.name === "ETIMEDOUT" ||
          error.message.includes("fetch failed")
        ));

      if (isRetryable && attempt <= radarRateLimitRetryAttempts) {
        const backoffMs = isRadarRateLimitError(error)
          ? getRadarRateLimitBackoffMs(error, attempt)
          : Math.min(radarRateLimitBackoffMaxMs, 1000 * 2 ** Math.max(0, attempt - 1));
        pncpLogger.warn("PNCP integrated search failed. Retrying page.", {
          somenteAbertas: input.somenteAbertas,
          selectedUfs: input.selectedUfs,
          selectedModalityIds: input.selectedModalityIds,
          page: input.page,
          pageSize: input.pageSize,
          attempt,
          backoffMs,
          errorName: error instanceof Error ? error.name : "unknown"
        });
        await delay(backoffMs);
        continue;
      }

      throw error;
    }
  }

  throw lastError ?? new Error("PNCP integrated search failed.");
}

export function buildPncpSearchItemUrl(value: string | null | undefined) {
  const raw = (value ?? "").trim();

  if (!raw) {
    return null;
  }

  if (/^https?:\/\//i.test(raw)) {
    return raw;
  }

  if (raw.startsWith("/")) {
    return `https://pncp.gov.br${raw}`;
  }

  return null;
}


/**
 * Fetch items for a specific PNCP purchase (CATMAT/CATSER items).
 * Endpoint: /api/pncp/v1/orgaos/{cnpj}/compras/{ano}/{sequencial}/itens
 */
export async function fetchPncpItemDetails(
  cnpj: string,
  ano: number | string,
  sequencial: number | string
): Promise<Array<{
  numeroItem: number;
  descricao: string;
  quantidade: number;
  unidadeMedida: string;
  valorUnitarioEstimado: number;
  valorTotal: number;
  catmat?: string;
  catser?: string;
}>> {
  const url = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}/itens`;
  try {
    const items = await fetchJson<Array<{
      numeroItem: number;
      descricao: string;
      quantidade: number;
      unidadeMedida: string;
      valorUnitarioEstimado: number;
      valorTotal: number;
      codigoMaterialServico?: string;
    }>>(url, {
      provider: "pncp-items",
      timeoutMs: 10_000,
      headers: {
        "User-Agent": "LicitaCheck/2.0 (radar-items)",
        "Accept": "application/json"
      }
    });
    return (items ?? []).map((item) => ({
      numeroItem: item.numeroItem,
      descricao: item.descricao,
      quantidade: item.quantidade,
      unidadeMedida: item.unidadeMedida,
      valorUnitarioEstimado: item.valorUnitarioEstimado,
      valorTotal: item.valorTotal,
      catmat: item.codigoMaterialServico || undefined,
    }));
  } catch (error) {
    pncpLogger.warn("Failed to fetch PNCP item details", { cnpj, ano, sequencial, error: String(error) });
    return [];
  }
}

