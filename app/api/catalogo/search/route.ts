import { NextResponse } from "next/server";

import { requireFastCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { searchCatalogSuggestions } from "@/server/services/catalog/catalog-service";

export async function GET(request: Request) {
  try {
    await requireFastCurrentUserForApi(request);

    const { searchParams } = new URL(request.url);
    const query = (searchParams.get("q") ?? searchParams.get("query") ?? "").trim();
    const rawLimit = Number(searchParams.get("limit") ?? 8);
    const limit = Number.isFinite(rawLimit) ? Math.min(Math.max(rawLimit, 1), 20) : 8;

    if (query.length < 2) {
      return NextResponse.json({ query, suggestions: [] });
    }

    const suggestions = await searchCatalogSuggestions(query, limit);

    return NextResponse.json(
      { query, suggestions },
      {
        headers: {
          "Cache-Control": "private, max-age=300, stale-while-revalidate=600",
        },
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/catalogo/search",
      fallbackMessage: "Falha ao buscar códigos CATMAT/CATSER.",
    });
  }
}
