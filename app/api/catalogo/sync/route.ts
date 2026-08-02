import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { syncCatalog } from "@/server/services/catalog/catalog-service";

const catalogSyncSchema = z.object({
  type: z.enum(["CATMAT", "CATSER"]),
  page: z.coerce.number().int().min(1).optional().default(1),
  maxPages: z.coerce.number().int().min(1).max(200).optional().default(3),
  pageSize: z.coerce.number().int().min(10).max(500).optional().default(500),
});

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const { searchParams } = new URL(request.url);
    const type = searchParams.get("type");
    const status = searchParams.get("status");
    const limit = Math.min(Math.max(Number(searchParams.get("limit") ?? 20), 1), 100);

    const logs = await prisma.catalogSyncLog.findMany({
      where: {
        ...(type === "CATMAT" || type === "CATSER" ? { type } : {}),
        ...(status === "RUNNING" || status === "SUCCESS" || status === "ERROR" ? { status } : {}),
      },
      orderBy: { startedAt: "desc" },
      take: limit,
    });

    return NextResponse.json({ logs });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/catalogo/sync",
      fallbackMessage: "Falha ao consultar logs de sincronização do catálogo.",
    });
  }
}

export async function POST(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const body = await request.json().catch(() => ({}));
    const payload = catalogSyncSchema.parse(body);
    const result = await syncCatalog(payload);

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/catalogo/sync",
      fallbackMessage: "Falha ao sincronizar catálogo oficial do Compras.gov.br.",
    });
  }
}
