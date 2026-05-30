import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const whatsappLogger = logger.child({ scope: "agenda-whatsapp-sender" });

export async function sendAgendaWhatsAppMessage(number: string, text: string): Promise<boolean> {
  // Try Webhook configuration first (which bridges to Evolution)
  const webhookUrl = serverEnv.monitoringWhatsappWebhookUrl;
  const token = serverEnv.monitoringWhatsappWebhookToken;
  
  // Or direct Evolution variables
  const evoUrl = serverEnv.monitoringWhatsappEvolutionBaseUrl;
  const evoKey = serverEnv.monitoringWhatsappEvolutionApiKey;
  const evoInstance = serverEnv.monitoringWhatsappEvolutionInstance;

  if (webhookUrl) {
    try {
      const response = await fetch(webhookUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          ...(token ? { "x-api-key": token } : {})
        },
        body: JSON.stringify({ number, text }),
      });
      return response.ok;
    } catch (e) {
      whatsappLogger.error("Failed to send WhatsApp via Webhook", { error: e });
      return false;
    }
  } else if (evoUrl && evoInstance && evoKey) {
    try {
      const response = await fetch(`${evoUrl}/message/sendText/${evoInstance}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "apikey": evoKey
        },
        body: JSON.stringify({
          number: number,
          options: {
            delay: 1200,
            presence: "composing",
            linkPreview: false
          },
          textMessage: {
            text: text
          }
        }),
      });
      return response.ok;
    } catch (e) {
      whatsappLogger.error("Failed to send WhatsApp via Evolution directly", { error: e });
      return false;
    }
  }

  whatsappLogger.warn("Neither webhook nor evolution api configured for WhatsApp.");
  return false;
}
