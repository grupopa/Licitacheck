import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { prisma } from "@/server/infra/database/db";

const statusSchema = z.object({
  status: z.enum(["NEW", "SEEN", "DISMISSED"])
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const route = "PATCH /api/admin/official-gazette/alerts/[id]";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const { id } = await params;
    const { status } = statusSchema.parse(await request.json());

    const alert = await prisma.officialGazetteAlert.update({
      where: { id },
      data: { status }
    });

    return NextResponse.json({ ok: true, alert });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao atualizar alerta." });
  }
}
