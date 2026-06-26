import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { searchCatalog } from "@/server/services/marketplace";

export async function GET(request: Request) {
  try {
    await requireCurrentUserForApi(request);

    const { searchParams } = new URL(request.url);
    const q = searchParams.get("q") ?? "";
    const categories = searchParams.get("categories")?.split(",").filter(Boolean);

    if (!q.trim()) {
      return NextResponse.json({ ok: true, items: [] });
    }

    const items = await searchCatalog(q, categories);
    return NextResponse.json({ ok: true, items });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/marketplace/catalog",
      fallbackMessage: "Falha ao buscar catálogo.",
    });
  }
}
