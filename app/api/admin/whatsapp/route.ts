import { NextResponse } from "next/server";
import { z } from "zod";

import { getBaileysStatus, sendMonitoringAlert } from "@/baileys-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("STATUS") }),
  z.object({ action: z.literal("TEST"), phone: z.string().min(10), message: z.string().min(1) })
]);

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const status = await getBaileysStatus();

    return NextResponse.json(
      {
        ok: true,
        provider: "baileys",
        status: status.connected ? "connected" : status.qrCode ? "awaiting_qr" : "disconnected",
        connected: status.connected,
        qrCode: status.qrCode,
        message: status.message,
        storageDir: serverEnv.localStorageRoot
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/whatsapp",
      fallbackMessage: "Falha ao consultar status do WhatsApp."
    });
  }
}

export async function POST(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const parsed = actionSchema.parse(await request.json());

    if (parsed.action === "STATUS") {
      const status = await getBaileysStatus();
      return NextResponse.json({ ok: true, provider: "baileys", ...status });
    }

    const recipientPhone = parsed.phone.replace(/\D/g, "");
    const normalizedMessage = parsed.message.trim();

    await sendMonitoringAlert(recipientPhone, normalizedMessage);

    return NextResponse.json({
      ok: true,
      message: "Mensagem de teste enviada via Baileys."
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/whatsapp",
      fallbackMessage: "Falha ao executar ação WhatsApp."
    });
  }
}
