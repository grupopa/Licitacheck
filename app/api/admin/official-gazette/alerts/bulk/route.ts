import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";

const bulkSchema = z.object({
  ids: z.array(z.string().min(1)).min(1).max(200),
  status: z.enum(["NEW", "SEEN", "DISMISSED"])
});

export async function PATCH(request: NextRequest) {
  const route = "PATCH /api/admin/official-gazette/alerts/bulk";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const { ids, status } = bulkSchema.parse(await request.json());

    const result = await prisma.officialGazetteAlert.updateMany({
      where: { id: { in: ids } },
      data: { status }
    });

    return NextResponse.json({ ok: true, updatedCount: result.count });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao atualizar alertas em lote." });
  }
}
