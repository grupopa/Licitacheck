import { NextResponse } from "next/server";

import { prisma } from "@/server/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { syncCatalog } from "@/server/services/catalog/catalog-service";

const CRON_SECRET = process.env.CATALOG_SYNC_CRON_SECRET;

export async function POST(request: Request) {
  try {
    if (!CRON_SECRET) {
      return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
    }

    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
    }

    const body = await request.json().catch(() => ({}));
    const type = body.type === "CATSER" ? "CATSER" : "CATMAT";
    const maxPages = Math.min(Math.max(Number(body.maxPages ?? 10), 1), 200);

    const result = await syncCatalog({
      type,
      page: 1,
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

export async function GET(request: Request) {
  try {
    if (!CRON_SECRET) {
      return NextResponse.json({ error: "CRON_SECRET not configured" }, { status: 500 });
    }

    const authHeader = request.headers.get("authorization");
    if (authHeader !== `Bearer ${CRON_SECRET}`) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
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

    return NextResponse.json({ logs });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/cron/catalog-sync",
      fallbackMessage: "Falha ao consultar logs de cron.",
    });
  }
}
