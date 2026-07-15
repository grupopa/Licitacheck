import { NextResponse } from "next/server";
import { z } from "zod";

import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { searchRadarOpportunitiesFromAiLab } from "@/server/services/radar/radar-ai-lab-proxy";

/**
 * Rota principal do Radar de Oportunidades via AI Lab
 *
 * Se AI_LAB_ENABLED=false, redireciona para /api/radar/opportunities (busca do banco).
 */

// Redirect para rota principal quando AI Lab desabilitado
async function redirectToMainOpportunities(request: Request) {
  const url = new URL("/api/radar/opportunities", request.url);
  const incomingUrl = new URL(request.url);
  
  // Copiar todos os params
  incomingUrl.searchParams.forEach((value, key) => {
    url.searchParams.set(key, value);
  });
  
  // Fetch da rota principal com os params
  const response = await fetch(url.toString(), {
    headers: {
      cookie: request.headers.get("cookie") ?? "",
    },
  });
  
  const data = await response.json();
  return NextResponse.json(data, {
    headers: {
      ...Object.fromEntries(response.headers.entries()),
      "X-Data-Source": data.source ?? "ai-lab-disabled"
    }
  });
}

const aiLabOpportunitiesSchema = z.object({
  query: z.string().optional(),
  q: z.string().optional(),
  uf: z.array(z.string()).optional(),
  city: z.string().optional(),
  modality: z.array(z.string()).optional(),
  daysBack: z.coerce.number().int().min(1).max(365).default(30),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
  somenteAbertas: z.coerce.boolean().default(true),
  catalogCode: z.string().optional(),
  catalogType: z.string().optional(),
  catalogDescription: z.string().optional(),
  catalogTerms: z.array(z.string()).optional()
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
      somenteAbertas: url.searchParams.get("somenteAbertas") !== "false",
      catalogCode: url.searchParams.get("catalogCode") ?? undefined,
      catalogType: url.searchParams.get("catalogType") ?? undefined,
      catalogDescription: url.searchParams.get("catalogDescription") ?? undefined,
      catalogTerms: url.searchParams.getAll("catalogTerms")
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

    // Monta selectedCatalog se parâmetros de catálogo foram passados
    const selectedCatalog = params.catalogCode && params.catalogType && params.catalogDescription
      ? {
          type: params.catalogType as "CATMAT" | "CATSER",
          code: Number(params.catalogCode),
          description: params.catalogDescription,
          equivalentTerms: params.catalogTerms ?? []
        }
      : null;

    // Se AI Lab desabilitado, usar rota principal (busca do banco)
    if (process.env.AI_LAB_ENABLED !== "true") {
      return redirectToMainOpportunities(request);
    }

    // USAR AI LAB COMO FONTE PRINCIPAL
    let aiLabResult;
    try {
      aiLabResult = await searchRadarOpportunitiesFromAiLab({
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
        selectedCatalog
      });
    } catch (error) {
      // AI Lab fora ou falhou - fazer fallback para banco
      console.error("AI Lab falhou, usando fallback:", error);
      return redirectToMainOpportunities(request);
    }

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
        // Cache por 5min no browser, stale-while-revalidate por mais 5min
        // Compatível com cache L2 (Redis) que também usa 5min
        "Cache-Control": "public, max-age=300, stale-while-revalidate=300",
        "X-Data-Source": "ai-lab",
        "X-Cache-TTL": "300"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/opportunities/ai-lab",
      fallbackMessage: "Falha ao buscar licitações."
    });
  }
}
