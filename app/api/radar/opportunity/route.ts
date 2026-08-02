import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createRequestCacheKey,
  createRouteMemoryCache,
  getSharedRouteCache,
  setSharedRouteCache
} from "@/server/http/route-cache";
import { logSlowApiRoute } from "@/server/http/timing";
import {
  getRadarOpportunityByControl,
  resolveRadarAnalysisStatesForControls
} from "@/server/services/radar/radar-opportunity-service";

const radarOpportunityDetailQuerySchema = z.object({
  numeroControlePncp: z
    .string()
    .trim()
    .min(8, "Informe um numero de controle PNCP valido.")
    .max(80)
});

const radarOpportunityDetailCache = createRouteMemoryCache<unknown>({
  maxEntries: 300
});
const radarOpportunityDetailCacheTtlMs = 1000 * 60 * 5;

export async function GET(request: Request) {
  const startedAt = Date.now();
  try {
    const user = await requireCurrentUserForApi(request);

    const { searchParams } = new URL(request.url);
    const payload = radarOpportunityDetailQuerySchema.parse({
      numeroControlePncp: searchParams.get("numeroControlePncp") ?? ""
    });

    const routeCacheKey = createRequestCacheKey({
      scope: "radar-opportunity-detail",
      userId: user.id,
      url: request.url
    });
    const cachedResponse = await getSharedRouteCache({
      memoryCache: radarOpportunityDetailCache,
      key: routeCacheKey
    });
    if (cachedResponse) {
      logSlowApiRoute("GET /api/radar/opportunity", startedAt, {
        cacheHit: true,
        cacheLayer: cachedResponse.layer
      });

      return NextResponse.json(cachedResponse.value, {
        headers: {
          "Cache-Control": "private, max-age=300, stale-while-revalidate=600",
          "X-LicitaCheck-Cache": cachedResponse.layer === "redis" ? "shared-hit" : "hit"
        }
      });
    }

    const [result, analysisStates] = await Promise.all([
      getRadarOpportunityByControl(payload.numeroControlePncp),
      resolveRadarAnalysisStatesForControls({
        userId: user.id,
        numeroControlePncp: [payload.numeroControlePncp]
      })
    ]);
    const analysisState = analysisStates[payload.numeroControlePncp];
    const analysisDocumentBundle = analysisState?.analysisId
      ? await readAnalysisDocumentBundle(analysisState.analysisId)
      : null;

    logSlowApiRoute("GET /api/radar/opportunity", startedAt, {
      numeroControlePncp: payload.numeroControlePncp
    });

    const responsePayload = {
      ...result,
      analysisStatus: analysisState?.status ?? "NOT_ANALYZED",
      analysisId: analysisState?.analysisId ?? null,
      analysisDocumentBundle
    };

    void setSharedRouteCache({
      memoryCache: radarOpportunityDetailCache,
      key: routeCacheKey,
      value: responsePayload,
      ttlMs: radarOpportunityDetailCacheTtlMs
    });

    return NextResponse.json(responsePayload, {
      headers: {
        "Cache-Control": "private, max-age=300, stale-while-revalidate=600",
        "X-LicitaCheck-Cache": "miss"
      }
    });
  } catch (error) {
    logSlowApiRoute("GET /api/radar/opportunity", startedAt, { failed: true });
    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunity",
      fallbackMessage: "Falha ao carregar detalhe da licitação no Radar."
    });
  }
}

async function readAnalysisDocumentBundle(analysisId: string) {
  const analysis = await prisma.analysis.findUnique({
    where: {
      id: analysisId
    },
    select: {
      analysisSnapshots: {
        orderBy: {
          updatedAt: "desc"
        },
        take: 10,
        select: {
          contentSnapshot: true
        }
      }
    }
  });

  const latestSnapshot = analysis
    ? analysis.analysisSnapshots.find((report) => {
        const content = report.contentSnapshot as Record<string, unknown> | null;
        if (!content) return false;
        const aiInsight = content.aiInsight as Record<string, unknown> | undefined;
        const rawResponse = aiInsight?.rawResponse;
        return isRecord(rawResponse) && isRecord(rawResponse.analysisDocumentBundle);
      })?.contentSnapshot ?? analysis.analysisSnapshots[0]?.contentSnapshot
    : null;

  if (!latestSnapshot || typeof latestSnapshot !== "object") return null;

  const content = latestSnapshot as Record<string, unknown>;
  const aiInsight = content.aiInsight as Record<string, unknown> | undefined;
  const rawResponse = aiInsight?.rawResponse;

  if (!isRecord(rawResponse) || !isRecord(rawResponse.analysisDocumentBundle)) {
    return null;
  }

  return rawResponse.analysisDocumentBundle;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}
