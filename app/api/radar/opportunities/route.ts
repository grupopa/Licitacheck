import { NextResponse } from "next/server";

import { radarSearchSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  interpretRadarSearchQuery,
  rerankRadarOpportunities
} from "@/server/services/radar/radar-ai-search-service";
import {
  applyRadarPersonalizationToOpportunities,
  buildRadarPersonalizationSummary,
  resolveRadarPersonalizationContext
} from "@/server/services/radar/radar-personalization-service";
import { enrichRadarOpportunity } from "@/server/services/radar/radar-opportunity-enrichment-service";
import {
  buildRadarOpportunityDecision,
  type RadarOpportunityDecisionAction
} from "@/server/services/radar/radar-opportunity-fit-service";
import { createRadarSearchLog } from "@/server/services/radar/radar-search-log-service";
import {
  prefetchTopRadarOpportunities,
  resolveRadarAnalysisStatesForControls,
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

const RADAR_DEFAULT_DAYS_BACK = 7;

function compareNullableNumberAsc(left: number | null | undefined, right: number | null | undefined) {
  const safeLeft = typeof left === "number" && Number.isFinite(left) ? left : Number.POSITIVE_INFINITY;
  const safeRight = typeof right === "number" && Number.isFinite(right) ? right : Number.POSITIVE_INFINITY;
  return safeLeft - safeRight;
}

function compareNullableNumberDesc(left: number | null | undefined, right: number | null | undefined) {
  const safeLeft = typeof left === "number" && Number.isFinite(left) ? left : Number.NEGATIVE_INFINITY;
  const safeRight = typeof right === "number" && Number.isFinite(right) ? right : Number.NEGATIVE_INFINITY;
  return safeRight - safeLeft;
}

function readOptionalNumberField(source: unknown, key: string) {
  if (!source || typeof source !== "object") {
    return null;
  }

  const raw = (source as Record<string, unknown>)[key];
  if (typeof raw !== "number" || !Number.isFinite(raw)) {
    return null;
  }

  return raw;
}

function readOptionalDateTimeField(source: unknown, key: string) {
  if (!source || typeof source !== "object") {
    return null;
  }

  const raw = (source as Record<string, unknown>)[key];
  if (typeof raw === "string") {
    return raw;
  }

  if (raw instanceof Date && Number.isFinite(raw.getTime())) {
    return raw.toISOString();
  }

  return null;
}

function parseOpportunityOpeningTimestamp(value: string | null | undefined) {
  if (!value) {
    return Number.POSITIVE_INFINITY;
  }

  const timestamp = new Date(value).getTime();
  return Number.isFinite(timestamp) ? timestamp : Number.POSITIVE_INFINITY;
}

function dedupeRadarOpportunitiesByControl<T extends { numeroControlePncp: string }>(items: T[]) {
  const seen = new Set<string>();
  const deduped: T[] = [];

  for (const item of items) {
    const key = item.numeroControlePncp.trim();

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    deduped.push(item);
  }

  return deduped;
}

function summarizeRadarDecisionSignals(
  items: Array<{
    decisionConfidence?: number | null;
    decisionAction?: RadarOpportunityDecisionAction | null;
    decisionAudit?: {
      layers?: {
        baseline?: number;
        fit?: number;
        ai?: number;
        history?: number;
        distance?: number;
        timing?: number;
      } | null;
    } | null;
  }>
) {
  let totalConfidence = 0;
  let confidenceCount = 0;
  let highConfidenceCount = 0;
  let layerCount = 0;
  let fitLayerSum = 0;
  let aiLayerSum = 0;
  let historyLayerSum = 0;
  let distanceLayerSum = 0;
  let timingLayerSum = 0;
  const actionDistribution: Record<RadarOpportunityDecisionAction, number> = {
    PRIORIZAR: 0,
    ANALISAR: 0,
    MONITORAR: 0
  };

  for (const item of items) {
    if (typeof item.decisionConfidence === "number" && Number.isFinite(item.decisionConfidence)) {
      const normalizedConfidence = Math.max(0, Math.min(1, item.decisionConfidence));
      totalConfidence += normalizedConfidence;
      confidenceCount += 1;
      if (normalizedConfidence >= 0.75) {
        highConfidenceCount += 1;
      }
    }

    if (item.decisionAction) {
      actionDistribution[item.decisionAction] += 1;
    }

    if (item.decisionAudit?.layers) {
      const layers = item.decisionAudit.layers;
      if (
        typeof layers.fit === "number" &&
        typeof layers.ai === "number" &&
        typeof layers.history === "number" &&
        typeof layers.distance === "number" &&
        typeof layers.timing === "number"
      ) {
        fitLayerSum += layers.fit;
        aiLayerSum += layers.ai;
        historyLayerSum += layers.history;
        distanceLayerSum += layers.distance;
        timingLayerSum += layers.timing;
        layerCount += 1;
      }
    }
  }

  return {
    averageConfidence:
      confidenceCount > 0 ? Number((totalConfidence / confidenceCount).toFixed(2)) : null,
    highConfidenceCount,
    actionDistribution,
    layerAverages:
      layerCount > 0
        ? {
            fit: Number((fitLayerSum / layerCount).toFixed(2)),
            ai: Number((aiLayerSum / layerCount).toFixed(2)),
            history: Number((historyLayerSum / layerCount).toFixed(2)),
            distance: Number((distanceLayerSum / layerCount).toFixed(2)),
            timing: Number((timingLayerSum / layerCount).toFixed(2))
          }
        : null
  };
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
      daysBack: searchParams.get("daysBack") ?? String(RADAR_DEFAULT_DAYS_BACK),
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
    const [personalizationContext, rerankResult] = await Promise.all([
      resolveRadarPersonalizationContext({
        userId: user.id,
        effectivePayload
      }),
      rerankRadarOpportunities({
        query: effectivePayload.query ?? payload.query,
        items: result.items
      })
    ]);
    const responseItems = applyRadarPersonalizationToOpportunities(
      rerankResult.applied ? rerankResult.items : result.items,
      personalizationContext
    );
    const enrichedResponseItems = responseItems.map((item) => {
      const rawAiRelevanceScore = rerankResult.scoreById[item.numeroControlePncp];
      const aiRelevanceScore =
        typeof rawAiRelevanceScore === "number" && Number.isFinite(rawAiRelevanceScore)
          ? Number(rawAiRelevanceScore.toFixed(2))
          : null;
      const rawAiJustification = rerankResult.justificationById[item.numeroControlePncp];
      const aiRelevanceJustification =
        typeof rawAiJustification === "string" && rawAiJustification.trim().length > 0
          ? rawAiJustification.trim()
          : null;
      const decision = buildRadarOpportunityDecision({
        fitScore: item.profileFitScore ?? null,
        fitReasons: item.profileFitReasons ?? [],
        aiRelevanceScore,
        aiJustification: aiRelevanceJustification,
        historyScore: item.historySignalScore ?? null,
        historyReasons: item.historySignalReasons ?? [],
        distanceFromReferenceKm: item.distanceFromReferenceKm ?? null,
        openingAt: item.openingAt,
        hasProfileSignals: personalizationContext.fitContext.hasSignals
      });
      const enrichment = enrichRadarOpportunity({
        agency: item.agency,
        modality: item.modality,
        uf: item.uf ?? null,
        city: item.city ?? null,
        estimatedValue: readOptionalNumberField(item, "estimatedValue"),
        openingAt: item.openingAt,
        closingAt: readOptionalDateTimeField(item, "closingAt"),
        status: item.status,
        decisionAction: decision.action,
        decisionConfidence: decision.confidence,
        decisionReasons: decision.reasons,
        aiRelevanceScore,
        aiRelevanceJustification,
        profileFitScore: item.profileFitScore ?? null
      });

      return {
        ...item,
        aiRelevanceScore,
        aiRelevanceJustification,
        decisionConfidence: decision.confidence,
        decisionAction: decision.action,
        decisionReasons: decision.reasons,
        decisionAudit: decision.audit,
        ...enrichment
      };
    });
    const shouldPrioritizePersonalization =
      personalizationContext.fitContext.hasSignals &&
      !effectivePayload.query &&
      !payload.query;
    const orderedResponseItems = shouldPrioritizePersonalization
      ? [...enrichedResponseItems].sort((left, right) => {
          const byDecision = compareNullableNumberDesc(
            left.decisionConfidence,
            right.decisionConfidence
          );
          if (byDecision !== 0) {
            return byDecision;
          }

          const leftFit = typeof left.profileFitScore === "number" ? left.profileFitScore : 0;
          const rightFit = typeof right.profileFitScore === "number" ? right.profileFitScore : 0;
          if (rightFit !== leftFit) {
            return rightFit - leftFit;
          }

          const byAiRelevance = compareNullableNumberDesc(left.aiRelevanceScore, right.aiRelevanceScore);
          if (byAiRelevance !== 0) {
            return byAiRelevance;
          }

          const distanceCompare = compareNullableNumberAsc(
            left.distanceFromReferenceKm,
            right.distanceFromReferenceKm
          );
          if (distanceCompare !== 0) {
            return distanceCompare;
          }

          return parseOpportunityOpeningTimestamp(left.openingAt) - parseOpportunityOpeningTimestamp(right.openingAt);
        })
      : enrichedResponseItems;
    const analysisStates = await resolveRadarAnalysisStatesForControls({
      userId,
      numeroControlePncp: orderedResponseItems.map((item) => item.numeroControlePncp)
    });
    const uniqueOrderedResponseItems = dedupeRadarOpportunitiesByControl(orderedResponseItems);
    const responseItemsWithAnalysisState = uniqueOrderedResponseItems.map((item) => {
      const analysisState = analysisStates[item.numeroControlePncp];

      if (!analysisState) {
        return {
          ...item,
          analysisStatus: "NOT_ANALYZED" as const,
          analysisId: null
        };
      }

      return {
        ...item,
        analysisStatus: analysisState.status,
        analysisId: analysisState.analysisId
      };
    });
    const decisionSummary = summarizeRadarDecisionSignals(responseItemsWithAnalysisState);
    const rerankedItemsCount = Object.keys(rerankResult.scoreById).length;
    const rerankCoverage =
      rerankResult.applied && responseItemsWithAnalysisState.length > 0
        ? Number((rerankedItemsCount / responseItemsWithAnalysisState.length).toFixed(2))
        : null;
    const interpretationApplied =
      interpreted.applied &&
      ((effectivePayload.query ?? null) !== (payload.query ?? null) ||
        (effectivePayload.uf ?? null) !== (payload.uf ?? null) ||
        (effectivePayload.city ?? null) !== (payload.city ?? null) ||
        (effectivePayload.modality ?? null) !== (payload.modality ?? null) ||
        effectivePayload.somenteAbertas !== payload.somenteAbertas);
    const responsePayload = {
      ...result,
      items: responseItemsWithAnalysisState,
      personalization: buildRadarPersonalizationSummary(personalizationContext),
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
              topSignals: rerankResult.topSignals.slice(0, 3),
              coverage: rerankCoverage
            }
          : null,
        orchestration: {
          strategy:
            rerankResult.applied && personalizationContext.fitContext.hasSignals
              ? "hybrid-ai-fit"
              : rerankResult.applied
                ? "rerank-focused"
                : personalizationContext.fitContext.hasSignals
                  ? "fit-personalized"
                  : "baseline",
          averageConfidence: decisionSummary.averageConfidence,
          highConfidenceCount: decisionSummary.highConfidenceCount,
          actionDistribution: decisionSummary.actionDistribution,
          decisionModel: "decision-layer-v3",
          historyEnabled: personalizationContext.historyContext.hasSignals,
          historySampleSize: personalizationContext.historyContext.sampleSize,
          layerAverages: decisionSummary.layerAverages
        }
      }
    };

    void Promise.resolve()
      .then(() =>
        prefetchTopRadarOpportunities({
          items: responseItemsWithAnalysisState,
          limit: 8
        })
      )
      .catch(() => undefined);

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
      returnedResults: responseItemsWithAnalysisState.length,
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
      fallbackMessage: "Falha ao consultar licitacoes no Radar."
    });
  }
}
