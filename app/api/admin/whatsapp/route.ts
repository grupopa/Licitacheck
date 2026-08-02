import { NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { z } from "zod";

import { getBaileysStatus } from "@/baileys-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("STATUS") }),
  z.object({ action: z.literal("TEST"), phone: z.string().min(10), message: z.string().min(1) })
]);

function hashValue(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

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
    const now = new Date();
    const normalizedMessage = parsed.message.trim();
    const event = await prisma.monitoringEvent.create({
      data: {
        userId: admin.id,
        source: "API",
        portal: "ADMIN_WHATSAPP_TEST",
        eventType: "NOTIFICATION",
        title: "Teste WhatsApp Baileys",
        description: `Mensagem de teste enviada para ${recipientPhone}.`,
        message: normalizedMessage,
        normalizedMessage,
        messageHash: hashValue(`${recipientPhone}:${normalizedMessage}`),
        dedupHash: hashValue(`admin-whatsapp-test:${admin.id}:${recipientPhone}:${now.toISOString()}`),
        detectedCompany: false,
        detectedBy: "UNKNOWN",
        severity: "LOW",
        eventTimestamp: now,
        rawData: {
          source: "admin-whatsapp-test",
          recipientPhone
        }
      }
    });

    const delivery = await prisma.monitoringAlertDelivery.create({
      data: {
        userId: admin.id,
        monitoringEventId: event.id,
        channel: "WHATSAPP",
        status: "QUEUED",
        provider: "baileys",
        responseJson: {
          reason: "ADMIN_TEST_QUEUED_FOR_BAILEYS_DAEMON",
          recipientPhone
        }
      }
    });

    return NextResponse.json({
      ok: true,
      deliveryId: delivery.id,
      message: "Mensagem de teste adicionada à fila do Baileys."
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/whatsapp",
      fallbackMessage: "Falha ao executar ação WhatsApp."
    });
  }
}
