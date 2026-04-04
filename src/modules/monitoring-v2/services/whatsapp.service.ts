import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const whatsappLogger = logger.child({
  scope: "monitoring-v2-whatsapp"
});

function isWhatsappConfigured() {
  return (
    serverEnv.MONITORING_WHATSAPP_ENABLED &&
    Boolean(serverEnv.MONITORING_WHATSAPP_WEBHOOK_URL?.trim())
  );
}

function suggestedAction(event: UnifiedEvent) {
  if (event.detectedCompany) {
    return "Evento com menção direta ao cliente. Validar imediatamente no portal.";
  }

  if (event.severity === "critical") {
    return "Acessar portal e responder imediatamente.";
  }

  if (event.severity === "high") {
    return "Revisar notificacao e priorizar tratativa hoje.";
  }

  return "Monitorar e confirmar se exige acao operacional.";
}

export async function sendWhatsappMonitoringAlert(input: {
  event: UnifiedEvent;
}) {
  if (!isWhatsappConfigured()) {
    return {
      ok: false,
      skipped: true
    };
  }

  const message = `🚨 LICITAÇÃO ALERTA

Portal: ${input.event.portal}
Severidade: ${input.event.severity}
Detecção: ${input.event.detectedBy}

Mensagem:
${input.event.message}

${input.event.sourceUrl ? `Link: ${input.event.sourceUrl}\n` : ""}${input.event.processId ? `Processo: ${input.event.processId}\n` : ""}

Ação sugerida:
${suggestedAction(input.event)}`;

  try {
    const response = await fetch(serverEnv.MONITORING_WHATSAPP_WEBHOOK_URL as string, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(serverEnv.MONITORING_WHATSAPP_WEBHOOK_TOKEN
          ? {
              Authorization: `Bearer ${serverEnv.MONITORING_WHATSAPP_WEBHOOK_TOKEN}`
            }
          : {})
      },
      body: JSON.stringify({
        message,
        portal: input.event.portal,
        severity: input.event.severity,
        detectedBy: input.event.detectedBy,
        sourceUrl: input.event.sourceUrl,
        processId: input.event.processId,
        item: input.event.item
      })
    });

    if (!response.ok) {
      whatsappLogger.warn("WhatsApp alert webhook returned non-success status.", {
        status: response.status
      });
      return {
        ok: false,
        skipped: false
      };
    }

    return {
      ok: true,
      skipped: false
    };
  } catch (error) {
    whatsappLogger.warn("WhatsApp alert webhook failed.", {
      error
    });
    return {
      ok: false,
      skipped: false
    };
  }
}
