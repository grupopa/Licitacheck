/**
 * Company Mention WhatsApp Alert Service
 *
 * Detecta quando o CNPJ da empresa do usuário é mencionado em novas oportunidades
 * ou resultados de licitações e envia alerta via WhatsApp.
 *
 * Cenários de alerta:
 * - CNPJ aparece como participante em ata de registro de preços
 * - CNPJ aparece como vencedor/adjudicatário
 * - CNPJ é mencionado em edital (como subcontratada, consorciada, etc.)
 * - Concorrente do CNPJ venceu uma licitação que o usuário acompanhava
 */

import { prisma } from "@/server/db/prisma-client";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const mentionLogger = logger.child({
  scope: "company-mention-whatsapp"
});

export type CompanyMentionType =
  | "cnpj_in_result"       // CNPJ apareceu em resultado/ata
  | "cnpj_winner"          // CNPJ foi vencedor
  | "cnpj_in_edital"       // CNPJ mencionado em edital
  | "competitor_winner"    // Concorrente venceu licitação monitorada
  | "cnpj_in_contract";   // CNPJ apareceu em contrato

export type CompanyMentionAlert = {
  type: CompanyMentionType;
  title: string;
  orgao: string;
  cnpjMencionado: string;
  contexto: string;
  url?: string | null;
  dataEvento?: string | null;
  valorContrato?: number | null;
};

type SendMentionAlertInput = {
  userId: string;
  mentions: CompanyMentionAlert[];
};

type MentionAlertResult = {
  ok: boolean;
  delivered: number;
  skipped: boolean;
  reason?: string;
};

function isWhatsappEnabled(): boolean {
  return serverEnv.monitoringWhatsappEnabled === true;
}

function formatCurrency(value: number | null | undefined): string {
  if (!value) return "";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function getMentionEmoji(type: CompanyMentionType): string {
  switch (type) {
    case "cnpj_winner": return "🏆";
    case "cnpj_in_result": return "📊";
    case "cnpj_in_edital": return "📋";
    case "competitor_winner": return "⚠️";
    case "cnpj_in_contract": return "📝";
    default: return "🔔";
  }
}

function getMentionLabel(type: CompanyMentionType): string {
  switch (type) {
    case "cnpj_winner": return "Sua empresa foi declarada vencedora";
    case "cnpj_in_result": return "Sua empresa apareceu em resultado";
    case "cnpj_in_edital": return "Sua empresa foi mencionada em edital";
    case "competitor_winner": return "Concorrente venceu licitação monitorada";
    case "cnpj_in_contract": return "Sua empresa apareceu em contrato";
    default: return "Menção detectada";
  }
}

function buildMentionMessage(mentions: CompanyMentionAlert[]): string {
  if (mentions.length === 1) {
    const m = mentions[0];
    const emoji = getMentionEmoji(m.type);
    const label = getMentionLabel(m.type);
    const lines = [
      `${emoji} *${label} — LicitaCheck*`,
      "",
      `📋 *${m.title}*`,
      `🏛️ ${m.orgao}`,
      ""
    ];

    if (m.valorContrato) {
      lines.push(`💰 Valor: ${formatCurrency(m.valorContrato)}`);
    }
    if (m.dataEvento) {
      lines.push(`📅 Data: ${m.dataEvento}`);
    }
    lines.push(`🔍 ${m.contexto}`);
    if (m.url) {
      lines.push("", `🔗 ${m.url}`);
    }
    return lines.join("\n");
  }

  // Multiple mentions
  const lines = [
    `🔔 *${mentions.length} menções da sua empresa — LicitaCheck*`,
    ""
  ];

  for (let i = 0; i < Math.min(mentions.length, 5); i++) {
    const m = mentions[i];
    const emoji = getMentionEmoji(m.type);
    lines.push(
      `${emoji} *${getMentionLabel(m.type)}*`,
      `   📋 ${m.title}`,
      `   🏛️ ${m.orgao}`,
      ""
    );
  }

  if (mentions.length > 5) {
    lines.push(`... e mais ${mentions.length - 5} menção(ões)`);
  }

  lines.push("🔗 Acesse o LicitaCheck para ver detalhes");
  return lines.join("\n");
}

async function sendViaWebhook(number: string, text: string): Promise<boolean> {
  const webhookUrl = serverEnv.monitoringWhatsappWebhookUrl;
  const token = serverEnv.monitoringWhatsappWebhookToken;

  if (!webhookUrl) return false;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "x-api-key": token } : {})
      },
      body: JSON.stringify({ number, text }),
      signal: controller.signal
    });

    clearTimeout(timeout);
    return response.ok;
  } catch (error) {
    mentionLogger.warn("WhatsApp mention alert delivery failed.", { error });
    return false;
  }
}

export async function sendCompanyMentionWhatsAppAlert(
  input: SendMentionAlertInput
): Promise<MentionAlertResult> {
  if (!isWhatsappEnabled()) {
    return { ok: false, delivered: 0, skipped: true, reason: "whatsapp_disabled" };
  }

  if (input.mentions.length === 0) {
    return { ok: false, delivered: 0, skipped: true, reason: "no_mentions" };
  }

  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: {
      phone: true,
      whatsappNumber: true,
      whatsappOptIn: true
    }
  });

  if (!user) {
    return { ok: false, delivered: 0, skipped: true, reason: "user_not_found" };
  }

  if (!user.whatsappOptIn) {
    return { ok: false, delivered: 0, skipped: true, reason: "opt_out" };
  }

  const recipientNumber = user.whatsappNumber || user.phone;
  if (!recipientNumber) {
    return { ok: false, delivered: 0, skipped: true, reason: "no_phone_number" };
  }

  const cleanNumber = recipientNumber.replace(/\D/g, "");
  if (cleanNumber.length < 10) {
    return { ok: false, delivered: 0, skipped: true, reason: "invalid_number" };
  }

  const message = buildMentionMessage(input.mentions);
  const success = await sendViaWebhook(cleanNumber, message);

  if (success) {
    mentionLogger.info("Company mention WhatsApp alert sent.", {
      userId: input.userId,
      mentionCount: input.mentions.length,
      types: input.mentions.map((m) => m.type)
    });
    return { ok: true, delivered: 1, skipped: false };
  }

  return { ok: false, delivered: 0, skipped: false, reason: "delivery_failed" };
}
