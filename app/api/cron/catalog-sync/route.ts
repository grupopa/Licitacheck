import { NextRequest, NextResponse } from "next/server";

import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { assertCronAuthorized } from "@/server/infra/security/cron-auth";
import { syncCatalog } from "@/server/services/catalog/catalog-service";

export async function POST(request: NextRequest) {
  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const body = await request.json().catch(() => ({}));
    const type = body.type === "CATSER" ? "CATSER" : "CATMAT";
    const maxPages = Math.min(Math.max(Number(body.maxPages ?? 50), 1), 200);
    const startPage = Math.max(Number(body.page ?? 1), 1);

    const result = await syncCatalog({
      type,
      page: startPage,
      maxPages,
      pageSize: 500,
    });

    return NextResponse.json({
      success: true,
      catalogType: type,
      ...result,
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/cron/catalog-sync",
      fallbackMessage: "Falha ao sincronizar catálogo via cron.",
    });
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    const logs = await prisma.catalogSyncLog.findMany({
      orderBy: { startedAt: "desc" },
      take: 5,
      select: {
        type: true,
        status: true,
        startedAt: true,
        finishedAt: true,
        page: true,
        recordsSaved: true,
        errorMessage: true,
      },
    });

    const [catmatCount, catserCount] = await Promise.all([
      prisma.catalogMaterial.count(),
      prisma.catalogServiceItem.count(),
    ]);

    return NextResponse.json({ logs, catmatCount, catserCount });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/cron/catalog-sync",
      fallbackMessage: "Falha ao consultar logs de cron.",
    });
  }
}
