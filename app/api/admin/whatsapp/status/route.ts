import { NextResponse } from "next/server";

import { getBaileysStatus } from "@/baileys-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const status = await getBaileysStatus();
    return NextResponse.json(status, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/whatsapp/status",
      fallbackMessage: "Falha ao consultar QR Code do WhatsApp."
    });
  }
}
