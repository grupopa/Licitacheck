import { sendMonitoringAlert } from "@/baileys-service";
import { logger } from "@/server/infra/logging/logger";

const whatsappLogger = logger.child({ scope: "agenda-whatsapp-sender" });

export async function sendAgendaWhatsAppMessage(number: string, text: string): Promise<boolean> {
  try {
    await sendMonitoringAlert(number, text);
    return true;
  } catch (error) {
    whatsappLogger.error("Failed to send WhatsApp via Baileys.", { error });
    return false;
  }
}
