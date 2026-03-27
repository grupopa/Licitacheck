import { NextResponse } from "next/server";

import { radarSearchSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  interpretRadarSearchQuery,
  rerankRadarOpportunities
} from "@/server/services/radar/radar-ai-search-service";
import { createRadarSearchLog } from "@/server/services/radar/radar-search-log-service";
import {
  searchRadarOpportunities,
  type RadarSearchSource
} from "@/server/services/radar/radar-opportunity-service";

function parseBooleanQuery(value: string | null) {
  if (value == null) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  if (["0", "false", "nao", "não", "off", "no"].includes(normalized)) {
    return false;
  }

  if (["1", "true", "sim", "on", "yes"].includes(normalized)) {
    return true;
  }

  return undefined;
}

export async function GET(request: Request) {
  const startedAt = Date.now();
  let userId: string | null = null;
  let source: RadarSearchSource = "pncp-live";
  let payloadForLog: {
    query?: string;
    uf?: string;
    ufs?: string[];
    city?: string;
    modality?: string;
    modalities?: string[];
    somenteAbertas: boolean;
    daysBack: number;
    page: number;
    pageSize: number;
  } | null = null;

  try {
    const user = await requireCurrentUserForApi(request);
    userId = user.id;

    const { searchParams } = new URL(request.url);
    const rawUfs = [
      ...searchParams.getAll("uf"),
      ...(searchParams.get("ufs") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ];
    const rawModalities = [
      ...searchParams.getAll("modality"),
      ...(searchParams.get("modalities") ?? "")
        .split(",")
        .map((value) => value.trim())
        .filter(Boolean)
    ];

    const payload = radarSearchSchema.parse({
      query: searchParams.get("query") ?? undefined,
      uf: searchParams.get("uf") ?? undefined,
      ufs: rawUfs.length > 0 ? rawUfs : undefined,
      city: searchParams.get("city") ?? undefined,
      modality: searchParams.get("modality") ?? undefined,
      modalities: rawModalities.length > 0 ? rawModalities : undefined,
      codigoModoDisputa: searchParams.get("codigoModoDisputa") ?? undefined,
      cnpj: searchParams.get("cnpj") ?? undefined,
      codigoUnidadeAdministrativa:
        searchParams.get("codigoUnidadeAdministrativa") ?? undefined,
      idUsuario: searchParams.get("idUsuario") ?? undefined,
      somenteAbertas: parseBooleanQuery(searchParams.get("somenteAbertas")),
      daysBack: searchParams.get("daysBack") ?? undefined,
      page: searchParams.get("page") ?? undefined,
      pageSize: searchParams.get("pageSize") ?? undefined
    });
    const hasExplicitUfFilter = Boolean(payload.uf) || Boolean(payload.ufs?.length);
    const hasExplicitCityFilter = Boolean(payload.city);
    const hasExplicitModalityFilter = Boolean(payload.modality) || Boolean(payload.modalities?.length);
    const hasExplicitOnlyOpenFilter = searchParams.has("somenteAbertas");

    const interpreted = await interpretRadarSearchQuery({
      query: payload.query
    });

    const effectivePayload = {
      ...payload,
      query: interpreted.queryTerms ?? payload.query,
      uf: hasExplicitUfFilter ? payload.uf : interpreted.uf ?? payload.uf,
      city: hasExplicitCityFilter ? payload.city : interpreted.city ?? payload.city,
      modality: hasExplicitModalityFilter ? payload.modality : interpreted.modality ?? payload.modality,
      somenteAbertas:
        hasExplicitOnlyOpenFilter || typeof interpreted.somenteAbertas !== "boolean"
          ? payload.somenteAbertas
          : interpreted.somenteAbertas
    };

    payloadForLog = effectivePayload;

    const result = await searchRadarOpportunities(effectivePayload, {
      onDiagnostics: (diagnostics) => {
        source = diagnostics.source;
      }
    });
    const rerankResult = await rerankRadarOpportunities({
      query: effectivePayload.query ?? payload.query,
      items: result.items
    });
    const responseItems = rerankResult.applied ? rerankResult.items : result.items;
    const interpretationApplied =
      interpreted.applied &&
      ((effectivePayload.query ?? null) !== (payload.query ?? null) ||
        (effectivePayload.uf ?? null) !== (payload.uf ?? null) ||
        (effectivePayload.city ?? null) !== (payload.city ?? null) ||
        (effectivePayload.modality ?? null) !== (payload.modality ?? null) ||
        effectivePayload.somenteAbertas !== payload.somenteAbertas);
    const responsePayload = {
      ...result,
      items: responseItems,
      ai: {
        interpretation: interpretationApplied
          ? {
              source: interpreted.source,
              queryTerms: effectivePayload.query ?? null,
              uf: effectivePayload.uf ?? null,
              city: effectivePayload.city ?? null,
              modality: effectivePayload.modality ?? null,
              somenteAbertas: effectivePayload.somenteAbertas,
              confidence: interpreted.confidence,
              rationale: interpreted.rationale
            }
          : null,
        rerank: rerankResult.applied
          ? {
              source: rerankResult.source,
              topSignals: rerankResult.topSignals.slice(0, 3)
            }
          : null
      }
    };

    void createRadarSearchLog({
      userId,
      query: effectivePayload.query ?? null,
      ufScope:
        effectivePayload.ufs && effectivePayload.ufs.length > 0
          ? effectivePayload.ufs.join(",")
          : effectivePayload.uf ?? null,
      city: effectivePayload.city ?? null,
      modalityScope:
        effectivePayload.modalities && effectivePayload.modalities.length > 0
          ? effectivePayload.modalities.join(",")
          : effectivePayload.modality ?? null,
      onlyOpen: effectivePayload.somenteAbertas,
      daysBack: effectivePayload.daysBack,
      page: effectivePayload.page,
      pageSize: effectivePayload.pageSize,
      source,
      success: true,
      totalResults: result.total,
      returnedResults: responseItems.length,
      durationMs: Date.now() - startedAt
    });

    return NextResponse.json(responsePayload);
  } catch (error) {
    void createRadarSearchLog({
      userId,
      query: payloadForLog?.query ?? null,
      ufScope:
        payloadForLog?.ufs && payloadForLog.ufs.length > 0
          ? payloadForLog.ufs.join(",")
          : payloadForLog?.uf ?? null,
      city: payloadForLog?.city ?? null,
      modalityScope:
        payloadForLog?.modalities && payloadForLog.modalities.length > 0
          ? payloadForLog.modalities.join(",")
          : payloadForLog?.modality ?? null,
      onlyOpen: payloadForLog?.somenteAbertas ?? true,
      daysBack: payloadForLog?.daysBack ?? null,
      page: payloadForLog?.page ?? null,
      pageSize: payloadForLog?.pageSize ?? null,
      source,
      success: false,
      durationMs: Date.now() - startedAt,
      errorCode: error instanceof AppError ? error.code : "RADAR_SEARCH_ERROR",
      errorMessage: error instanceof Error ? error.message : "Erro desconhecido"
    });

    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunities",
      fallbackMessage: "Falha ao consultar oportunidades no Radar."
    });
  }
}
