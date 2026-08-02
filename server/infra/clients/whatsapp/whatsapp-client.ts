/**
 * WhatsApp Business API Client
 * 
 * Integração com WhatsApp Business API para envio de alertas de licitações
 */

import { logger } from "@/server/infra/logging/logger";

const whatsappLogger = logger.child({ scope: "whatsapp-client" });

export interface WhatsAppMessage {
  to: string; // Número no formato internacional (5511999999999)
  type: "text" | "template";
  text?: {
    body: string;
  };
  template?: {
    name: string;
    language: {
      code: string;
    };
    components?: Array<{
      type: string;
      parameters: Array<{
        type: string;
        text: string;
      }>;
    }>;
  };
}

export interface WhatsAppConfig {
  phoneNumberId: string;
  accessToken: string;
  apiVersion?: string;
  baseUrl?: string;
}

export class WhatsAppClient {
  private config: WhatsAppConfig;
  private baseUrl: string;

  constructor(config: WhatsAppConfig) {
    this.config = {
      apiVersion: "v18.0",
      baseUrl: "https://graph.facebook.com",
      ...config,
    };
    this.baseUrl = `${this.config.baseUrl}/${this.config.apiVersion}/${this.config.phoneNumberId}/messages`;
  }

  /**
   * Envia mensagem de texto simples
   */
  async sendText(to: string, message: string): Promise<{ messageId: string; success: boolean }> {
    const payload: WhatsAppMessage = {
      to: this.normalizePhoneNumber(to),
      type: "text",
      text: {
        body: message,
      },
    };

    return this.sendMessage(payload);
  }

  /**
   * Envia template pré-aprovado do WhatsApp Business
   */
  async sendTemplate(
    to: string,
    templateName: string,
    parameters: string[]
  ): Promise<{ messageId: string; success: boolean }> {
    const payload: WhatsAppMessage = {
      to: this.normalizePhoneNumber(to),
      type: "template",
      template: {
        name: templateName,
        language: {
          code: "pt_BR",
        },
        components: [
          {
            type: "body",
            parameters: parameters.map((text) => ({
              type: "text",
              text,
            })),
          },
        ],
      },
    };

    return this.sendMessage(payload);
  }

  /**
   * Método base para envio de mensagens
   */
  private async sendMessage(payload: WhatsAppMessage): Promise<{ messageId: string; success: boolean }> {
    try {
      whatsappLogger.info("Enviando mensagem WhatsApp", {
        to: payload.to,
        type: payload.type,
      });

      const response = await fetch(this.baseUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${this.config.accessToken}`,
        },
        body: JSON.stringify(payload),
      });

      if (!response.ok) {
        const error = await response.json();
        throw new Error(`WhatsApp API error: ${JSON.stringify(error)}`);
      }

      const data = await response.json();

      whatsappLogger.info("Mensagem WhatsApp enviada com sucesso", {
        messageId: data.messages?.[0]?.id,
        to: payload.to,
      });

      return {
        messageId: data.messages?.[0]?.id || "",
        success: true,
      };
    } catch (error) {
      whatsappLogger.error("Erro ao enviar mensagem WhatsApp", {
        error: error instanceof Error ? error.message : "unknown",
        to: payload.to,
      });

      return {
        messageId: "",
        success: false,
      };
    }
  }

  /**
   * Normaliza número de telefone para formato internacional
   */
  private normalizePhoneNumber(phone: string): string {
    // Remove caracteres não numéricos
    let normalized = phone.replace(/\D/g, "");

    // Adiciona código do Brasil se não tiver
    if (normalized.length === 11 && !normalized.startsWith("55")) {
      normalized = "55" + normalized;
    }

    return normalized;
  }

  /**
   * Valida se o número está no formato correto
   */
  static isValidPhoneNumber(phone: string): boolean {
    const normalized = phone.replace(/\D/g, "");
    // Formato brasileiro: 55 + DDD (2 dígitos) + número (9 dígitos)
    return /^55\d{11}$/.test(normalized) || /^\d{11}$/.test(normalized);
  }
}

/**
 * Factory para criar instância do cliente WhatsApp
 */
export function createWhatsAppClient(): WhatsAppClient | null {
  const phoneNumberId = process.env.WHATSAPP_PHONE_NUMBER_ID;
  const accessToken = process.env.WHATSAPP_ACCESS_TOKEN;

  if (!phoneNumberId || !accessToken) {
    whatsappLogger.warn("WhatsApp não configurado. Defina WHATSAPP_PHONE_NUMBER_ID e WHATSAPP_ACCESS_TOKEN");
    return null;
  }

  return new WhatsAppClient({
    phoneNumberId,
    accessToken,
  });
}
