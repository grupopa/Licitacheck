import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createMonitor,
  listMonitors,
  updateMonitor,
  getMonitor
} from "@/server/services/radar/official-gazette-clipping-service";

const createSchema = z.object({
  name: z.string().trim().min(1).max(200),
  source: z.enum(["QUERIDO_DIARIO", "DOU_INLABS", "OTHER"]).default("QUERIDO_DIARIO"),
  terms: z.array(z.string().trim().min(1)).min(1).max(20),
  territoryIds: z.array(z.string().trim()).max(50).optional(),
  publicationTypes: z.array(z.string().trim()).max(8).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional()
});

const updateSchema = z.object({
  name: z.string().trim().min(1).max(200).optional(),
  terms: z.array(z.string().trim().min(1)).min(1).max(20).optional(),
  territoryIds: z.array(z.string().trim()).max(50).optional(),
  publicationTypes: z.array(z.string().trim()).max(8).optional(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional(),
  isActive: z.boolean().optional()
});

export async function GET(request: NextRequest) {
  const route = "GET /api/admin/official-gazette/monitors";
  try {
    const user = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const userId = request.nextUrl.searchParams.get("userId") ?? undefined;
    const monitors = await listMonitors(userId);
    return NextResponse.json({ ok: true, monitors });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao listar monitores." });
  }
}

export async function POST(request: NextRequest) {
  const route = "POST /api/admin/official-gazette/monitors";
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const body = createSchema.parse(await request.json());
    const monitor = await createMonitor(body);
    return NextResponse.json({ ok: true, monitor }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({ error, route, fallbackMessage: "Falha ao criar monitor." });
  }
}
