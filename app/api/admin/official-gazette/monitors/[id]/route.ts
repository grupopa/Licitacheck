import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  updateMonitor,
  disableMonitor,
  getMonitor
} from "@/server/services/radar/official-gazette-clipping-service";

const updateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  terms: z.array(z.string().trim().min(1)).min(1).max(20).optional(),
  territoryIds: z.array(z.string().trim()).max(50).optional(),
  publicationTypes: z.array(z.string().trim()).max(8).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isActive: z.boolean().optional()
});

export async function PATCH(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const route = "PATCH /api/admin/official-gazette/monitors/[id]";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const { id } = await params;
    const body = updateSchema.parse(await request.json());
    const monitor = await updateMonitor(id, body);
    return NextResponse.json({ ok: true, monitor });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao atualizar monitor." });
  }
}

export async function DELETE(
  request: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  const route = "DELETE /api/admin/official-gazette/monitors/[id]";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const { id } = await params;
    const monitor = await disableMonitor(id);
    return NextResponse.json({ ok: true, monitor });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao desativar monitor." });
  }
}
