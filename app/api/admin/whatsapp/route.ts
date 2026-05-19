import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createOpenWASession,
  startOpenWASession,
  getOpenWASessionQR,
  getOpenWASessionStatus,
  disconnectOpenWASession,
  setupOpenWAWebhook
} from "@/lib/openwa-client";
import { serverEnv } from "@/server/config/env";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("STATUS") }),
  z.object({ action: z.literal("CONNECT") }),
  z.object({ action: z.literal("DISCONNECT") }),
  z.object({ action: z.literal("QR") }),
  z.object({
    action: z.literal("SETUP_WEBHOOK"),
    webhookUrl: z.string().url(),
    events: z.array(z.string()).optional(),
    secret: z.string().optional()
  })
]);

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");

    if (serverEnv.monitoringWhatsappProvider !== "openwa") {
      return NextResponse.json(
        { ok: false, error: "Provider WhatsApp não é OpenWA. Configure MONITORING_WHATSAPP_PROVIDER=openwa." },
        { status: 400 }
      );
    }

    const status = await getOpenWASessionStatus();

    return NextResponse.json({
      ...status,
      ok: true,
      provider: "openwa",
      session: serverEnv.monitoringWhatsappOpenwaSession,
      baseUrl: serverEnv.monitoringWhatsappOpenwaBaseUrl
    }, { headers: { "Cache-Control": "no-store" } });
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
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");

    if (serverEnv.monitoringWhatsappProvider !== "openwa") {
      return NextResponse.json(
        { ok: false, error: "Provider WhatsApp não é OpenWA. Configure MONITORING_WHATSAPP_PROVIDER=openwa." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = actionSchema.parse(body);

    switch (parsed.action) {
      case "STATUS": {
        const result = await getOpenWASessionStatus();
        return NextResponse.json({ ...result, ok: true });
      }

      case "CONNECT": {
        const createResult = await createOpenWASession();
        if (!createResult.ok) {
          return NextResponse.json({ ok: false, error: createResult.error }, { status: 502 });
        }

        const startResult = await startOpenWASession();
        if (!startResult.ok) {
          return NextResponse.json({ ok: false, error: startResult.error }, { status: 502 });
        }

        // Wait briefly for QR to be generated
        await new Promise((resolve) => setTimeout(resolve, 2000));

        const qrResult = await getOpenWASessionQR();
        return NextResponse.json({
          ok: true,
          message: "Sessão iniciada. Escaneie o QR Code com o WhatsApp.",
          qrCode: qrResult.qrCode
        });
      }

      case "DISCONNECT": {
        const result = await disconnectOpenWASession();
        if (!result.ok) {
          return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
        }
        return NextResponse.json({ ok: true, message: "Sessão desconectada." });
      }

      case "QR": {
        const result = await getOpenWASessionQR();
        if (!result.ok) {
          return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
        }
        return NextResponse.json({ ok: true, qrCode: result.qrCode });
      }

      case "SETUP_WEBHOOK": {
        const result = await setupOpenWAWebhook({
          webhookUrl: parsed.webhookUrl,
          events: parsed.events,
          secret: parsed.secret
        });
        if (!result.ok) {
          return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
        }
        return NextResponse.json({ ok: true, message: "Webhook configurado com sucesso." });
      }
    }
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/whatsapp",
      fallbackMessage: "Falha ao executar ação WhatsApp."
    });
  }
}
