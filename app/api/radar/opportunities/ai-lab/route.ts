import { NextResponse } from "next/server";
import { z } from "zod";

import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { searchRadarOpportunitiesFromAiLab } from "@/server/services/radar/radar-ai-lab-proxy";

/**
 * Rota principal do Radar de Oportunidades via AI Lab
 *
 * AI LAB É A FONTE PRINCIPAL.
 * PNCP é usado apenas como fallback quando AI Lab não retorna resultados suficientes.
 */

const aiLabOpportunitiesSchema = z.object({
  query: z.string().optional(),
  q: z.string().optional(),
  uf: z.array(z.string()).optional(),
  city: z.string().optional(),
  modality: z.array(z.string()).optional(),
  daysBack: z.coerce.number().int().min(1).max(365).default(30),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
  somenteAbertas: z.coerce.boolean().default(true)
});

export async function GET(request: Request) {
  try {
    const user = await requireFastCurrentUserForApi(request);
    const url = new URL(request.url);

    const queryParams = {
      query: url.searchParams.get("query") ?? url.searchParams.get("q") ?? undefined,
      uf: url.searchParams.getAll("uf").length > 0 ? url.searchParams.getAll("uf") : undefined,
      city: url.searchParams.get("city") ?? undefined,
      modality: url.searchParams.getAll("modality").length > 0 ? url.searchParams.getAll("modality") : undefined,
      daysBack: url.searchParams.get("daysBack") ? Number(url.searchParams.get("daysBack")) : 30,
      page: url.searchParams.get("page") ? Number(url.searchParams.get("page")) : 1,
      pageSize: url.searchParams.get("pageSize") ? Number(url.searchParams.get("pageSize")) : 30,
      somenteAbertas: url.searchParams.get("somenteAbertas") !== "false"
    };

    const parsed = aiLabOpportunitiesSchema.safeParse(queryParams);

    if (!parsed.success) {
      throw new AppError({
        code: "INVALID_SEARCH_PARAMS",
        message: "Parâmetros de busca inválidos.",
        statusCode: 400,
        exposeMessage: true,
        details: parsed.error.flatten()
      });
    }

    const params = parsed.data;

    // USAR AI LAB COMO FONTE PRINCIPAL
    const aiLabResult = await searchRadarOpportunitiesFromAiLab({
      query: params.query ?? null,
      uf: params.uf?.[0] ?? null,
      ufs: params.uf ?? null,
      city: params.city ?? null,
      modality: params.modality?.[0] ?? null,
      modalities: params.modality ?? null,
      somenteAbertas: params.somenteAbertas,
      closingSoon: false,
      daysBack: params.daysBack,
      page: params.page,
      pageSize: params.pageSize,
      selectedCatalog: null
    });

    return NextResponse.json({
      items: aiLabResult.items,
      total: aiLabResult.total,
      page: params.page,
      pageSize: params.pageSize,
      stats: aiLabResult.stats,
      selectedCatalog: aiLabResult.selectedCatalog,
      expandedCatalogQuery: aiLabResult.expandedCatalogQuery,
      personalization: aiLabResult.personalization,
      ai: aiLabResult.ai,
      lastSyncAt: aiLabResult.lastSyncAt,
      freshness: aiLabResult.freshness,
      source: "ai-lab"
    }, {
      headers: {
        "Cache-Control": "no-store",
        "X-Data-Source": "ai-lab"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunities/ai-lab",
      fallbackMessage: "Falha ao buscar licitações via AI Lab."
    });
  }
}