/**
 * Radar Opportunity WhatsApp Service
 *
 * Envia notificações de oportunidades via WhatsApp para usuários com opt-in.
 * Integra com o gateway local via webhook.
 */

import { prisma } from "@/server/db/prisma-client";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const whatsappOpportunityLogger = logger.child({
  scope: "radar-opportunity-whatsapp"
});

type OpportunityWhatsAppInput = {
  userId: string;
  opportunities: OpportunityAlertItem[];
  mode: "immediate" | "daily" | "weekly";
};

type OpportunityAlertItem = {
  title: string;
  orgao: string;
  modalidade: string;
  valorEstimado: number | null;
  dataAbertura: string | null;
  uf: string | null;
  cidade: string | null;
  score: number;
  url?: string | null;
};

type WhatsAppDeliveryResult = {
  ok: boolean;
  delivered: number;
  failed: number;
  skipped: boolean;
  reason?: string;
};

function isWhatsappEnabled(): boolean {
  return serverEnv.monitoringWhatsappEnabled === true;
}

function formatCurrency(value: number | null): string {
  if (!value) return "Não informado";
  return new Intl.NumberFormat("pt-BR", { style: "currency", currency: "BRL" }).format(value);
}

function buildOpportunityMessage(items: OpportunityAlertItem[], mode: string): string {
  const header = mode === "immediate"
    ? "🔔 *Nova Oportunidade — LicitaCheck*"
    : `📋 *Resumo de Oportunidades — LicitaCheck*\n${items.length} oportunidade${items.length > 1 ? "s" : ""} encontrada${items.length > 1 ? "s" : ""}`;

  if (mode === "immediate" && items.length === 1) {
    const item = items[0];
    const lines = [
      header,
      "",
      `📋 *${item.title}*`,
      `🏛️ ${item.orgao}`,
      `📍 ${[item.cidade, item.uf].filter(Boolean).join("/") || "Não informado"}`,
      "",
      `💰 Valor: ${formatCurrency(item.valorEstimado)}`,
      `📅 Abertura: ${item.dataAbertura || "Não informada"}`,
      `🏷️ Modalidade: ${item.modalidade}`,
      `🎯 Score: ${item.score}/100`,
      "",
      "🔗 Acesse o LicitaCheck para mais detalhes"
    ];
    if (item.url) lines.push(item.url);
    return lines.join("\n");
  }

  // Digest mode (multiple items)
  const lines = [header, ""];

  const maxItems = Math.min(items.length, 5);
  for (let i = 0; i < maxItems; i++) {
    const item = items[i];
    lines.push(
      `${i + 1}. *${item.title}*`,
      `   🏛️ ${item.orgao}`,
      `   💰 ${formatCurrency(item.valorEstimado)} | 🎯 Score: ${item.score}/100`,
      ""
    );
  }

  if (items.length > 5) {
    lines.push(`... e mais ${items.length - 5} oportunidade${items.length - 5 > 1 ? "s" : ""}`);
    lines.push("");
  }

  lines.push("🔗 Acesse o LicitaCheck para ver todas");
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
    whatsappOpportunityLogger.warn("WhatsApp webhook delivery failed.", { error, number });
    return false;
  }
}

export async function sendOpportunityWhatsAppAlert(
  input: OpportunityWhatsAppInput
): Promise<WhatsAppDeliveryResult> {
  if (!isWhatsappEnabled()) {
    return { ok: false, delivered: 0, failed: 0, skipped: true, reason: "whatsapp_disabled" };
  }

  if (input.opportunities.length === 0) {
    return { ok: false, delivered: 0, failed: 0, skipped: true, reason: "no_opportunities" };
  }

  // Get user's WhatsApp number and opt-in status
  const user = await prisma.user.findUnique({
    where: { id: input.userId },
    select: {
      phone: true,
      whatsappNumber: true,
      whatsappOptIn: true
    }
  });

  if (!user) {
    return { ok: false, delivered: 0, failed: 0, skipped: true, reason: "user_not_found" };
  }

  if (!user.whatsappOptIn) {
    return { ok: false, delivered: 0, failed: 0, skipped: true, reason: "opt_out" };
  }

  const recipientNumber = user.whatsappNumber || user.phone;
  if (!recipientNumber) {
    return { ok: false, delivered: 0, failed: 0, skipped: true, reason: "no_phone_number" };
  }

  const cleanNumber = recipientNumber.replace(/\D/g, "");
  if (cleanNumber.length < 10) {
    return { ok: false, delivered: 0, failed: 0, skipped: true, reason: "invalid_number" };
  }

  // Build and send message
  const message = buildOpportunityMessage(input.opportunities, input.mode);

  const success = await sendViaWebhook(cleanNumber, message);

  if (success) {
    whatsappOpportunityLogger.info("Opportunity WhatsApp alert sent.", {
      userId: input.userId,
      mode: input.mode,
      count: input.opportunities.length,
      recipient: cleanNumber.slice(0, 4) + "****"
    });
    return { ok: true, delivered: 1, failed: 0, skipped: false };
  }

  return { ok: false, delivered: 0, failed: 1, skipped: false, reason: "delivery_failed" };
}
