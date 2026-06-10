import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { serverEnv } from "@/server/config/env";
import { sendMonitoringAlert } from "@/baileys-service";

export type SendWhatsappOutput = {
  ok: boolean;
  skipped: boolean;
  provider: "baileys";
  delivered: number;
  failed: number;
  reason?: string;
};

function suggestedAction(event: UnifiedEvent) {
  if (event.detectedCompany) {
    return "Evento com mencao direta ao cliente. Validar imediatamente no portal.";
  }

  if (event.severity === "critical") {
    return "Acessar portal e responder imediatamente.";
  }

  if (event.severity === "high") {
    return "Revisar notificacao e priorizar tratativa hoje.";
  }

  return "Monitorar e confirmar se exige acao operacional.";
}

export function buildWhatsAppMonitoringMessage(event: UnifiedEvent) {
  return `LICITACHECK ALERTA

Portal: ${event.portal}
Severidade: ${event.severity}
Deteccao: ${event.detectedBy}

Mensagem:
${event.message}

${event.sourceUrl ? `Link: ${event.sourceUrl}\n` : ""}${
    event.processId ? `Processo: ${event.processId}\n` : ""
  }${event.item ? `Item/Lote: ${event.item}\n` : ""}
Acao sugerida:
${suggestedAction(event)}`;
}

function resolveRecipient(userPhone?: string | null, userWhatsappNumber?: string | null) {
  return userWhatsappNumber || userPhone || serverEnv.monitoringWhatsappRecipients[0] || "";
}

export async function sendWhatsappMonitoringAlert(input: {
  event: UnifiedEvent;
  userPhone?: string | null;
  userWhatsappNumber?: string | null;
}): Promise<SendWhatsappOutput> {
  if (!serverEnv.MONITORING_WHATSAPP_ENABLED) {
    return {
      ok: false,
      skipped: true,
      provider: "baileys",
      delivered: 0,
      failed: 0,
      reason: "MONITORING_WHATSAPP_ENABLED=false"
    };
  }

  const recipient = resolveRecipient(input.userPhone, input.userWhatsappNumber);
  if (!recipient) {
    return {
      ok: false,
      skipped: true,
      provider: "baileys",
      delivered: 0,
      failed: 0,
      reason: "Nenhum destinatario de WhatsApp disponivel."
    };
  }

  try {
    await sendMonitoringAlert(recipient, buildWhatsAppMonitoringMessage(input.event));
    return {
      ok: true,
      skipped: false,
      provider: "baileys",
      delivered: 1,
      failed: 0
    };
  } catch (error) {
    return {
      ok: false,
      skipped: false,
      provider: "baileys",
      delivered: 0,
      failed: 1,
      reason: error instanceof Error ? error.message : "Falha desconhecida no Baileys."
    };
  }
}
