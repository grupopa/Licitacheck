/**
 * Cron para processar fila de notificações WhatsApp
 */

import { NextRequest, NextResponse } from "next/server";
import { assertCronAuthorized, getCronHealthSnapshot } from "@/server/infra/security/cron-auth";
import { processWhatsAppNotificationQueue } from "@/server/services/notifications/whatsapp-notification-service";
import { logger } from "@/server/infra/logging/logger";

const cronLogger = logger.child({ scope: "cron", route: "POST /api/cron/whatsapp-notifications" });

export const dynamic = "force-dynamic";

export async function POST(request: NextRequest) {
  const startedAt = Date.now();

  try {
    // Valida autenticação do cron
    const auth = assertCronAuthorized(request);
    if (!auth.ok) {
      return auth.response;
    }

    cronLogger.info("Iniciando processamento de notificações WhatsApp");

    // Processa a fila
    const result = await processWhatsAppNotificationQueue();

    cronLogger.info("Notificações WhatsApp processadas", {
      sent: result.sent,
      failed: result.failed,
      durationMs: Date.now() - startedAt,
    });

    return NextResponse.json({
      status: "completed",
      sent: result.sent,
      failed: result.failed,
      durationMs: Date.now() - startedAt,
      cron: getCronHealthSnapshot(),
    });
  } catch (error) {
    cronLogger.error("Erro ao processar notificações WhatsApp", {
      error: error instanceof Error ? error.message : "unknown",
    });

    return NextResponse.json(
      { status: "error", error: "Falha ao processar notificações" },
      { status: 500 }
    );
  }
}
