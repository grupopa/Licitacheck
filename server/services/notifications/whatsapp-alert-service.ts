import { serverEnv } from "@/server/config/env";
import { sendMonitoringAlert } from "@/baileys-service";

export type WhatsAppAlertResult = {
  ok: boolean;
  skipped: boolean;
  provider: "baileys";
  delivered: number;
  failed: number;
  reason?: string;
};

function resolveRecipient(userPhone?: string | null, userWhatsappNumber?: string | null) {
  return userWhatsappNumber || userPhone || serverEnv.monitoringWhatsappRecipients[0] || "";
}

export async function sendWhatsAppAlert(input: {
  message: string;
  userPhone?: string | null;
  userWhatsappNumber?: string | null;
}): Promise<WhatsAppAlertResult> {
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
    await sendMonitoringAlert(recipient, input.message);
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
