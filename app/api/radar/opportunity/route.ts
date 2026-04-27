import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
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

    const result = await getRadarOpportunityByControl(payload.numeroControlePncp);
    const analysisStates = await resolveRadarAnalysisStatesForControls({
      userId: user.id,
      numeroControlePncp: [payload.numeroControlePncp]
    });
    const analysisState = analysisStates[payload.numeroControlePncp];

    logSlowApiRoute("GET /api/radar/opportunity", startedAt, {
      numeroControlePncp: payload.numeroControlePncp
    });

    const responsePayload = {
      ...result,
      analysisStatus: analysisState?.status ?? "NOT_ANALYZED",
      analysisId: analysisState?.analysisId ?? null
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
      fallbackMessage: "Falha ao carregar detalhe da licitacao no Radar."
    });
  }
}
