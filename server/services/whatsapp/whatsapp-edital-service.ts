/**
 * WhatsApp Edital & Opportunity Notification Service
 *
 * Sends edital documents, opportunity alerts, and digest summaries
 * via WhatsApp. Text messages work with any configured provider via the
 * existing monitoring alert system. Document/media sending requires OpenWA.
 */

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";
import {
  sendOpenWAText,
  sendOpenWADocument,
  formatPhoneToOpenWAChatId
} from "@/lib/openwa-client";
import { sendWhatsappMonitoringAlert } from "@/src/modules/monitoring-v2/services/whatsapp.service";
import { buildUnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";

const whatsappEditalLogger = logger.child({ scope: "whatsapp-edital" });

// --- Types ---

type OpportunitySummary = {
  title: string;
  agency: string;
  location: string;
  modality: string;
  deadline: string | null;
  estimatedValue: number | null;
  officialUrl: string;
  urgency: "HIGH" | "MEDIUM" | "LOW";
  reason?: string;
};

type EditalNotificationInput = {
  recipientPhone: string;
  analysisTitle: string;
  editalFileName: string;
  editalUrl: string;
  summary?: string;
};

type OpportunityAlertInput = {
  recipientPhone: string;
  opportunity: OpportunitySummary;
};

type DigestInput = {
  recipientPhone: string;
  opportunities: OpportunitySummary[];
  period: "daily" | "weekly";
};

type SendResult = {
  ok: boolean;
  delivered: number;
  failed: number;
  error?: string;
};

// --- Formatters ---

function formatCurrency(value: number | null): string {
  if (value === null || value === undefined) return "Não informado";
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  }).format(value);
}

function urgencyEmoji(urgency: "HIGH" | "MEDIUM" | "LOW"): string {
  switch (urgency) {
    case "HIGH": return "🔴";
    case "MEDIUM": return "🟡";
    case "LOW": return "🟢";
  }
}

function buildOpportunityMessage(opp: OpportunitySummary): string {
  const lines = [
    `${urgencyEmoji(opp.urgency)} *${opp.title}*`,
    "",
    `📋 Órgão: ${opp.agency}`,
    `📍 Local: ${opp.location}`,
    `🏷️ Modalidade: ${opp.modality}`,
    `💰 Valor estimado: ${formatCurrency(opp.estimatedValue)}`
  ];

  if (opp.deadline) {
    lines.push(`⏰ Prazo: ${opp.deadline}`);
  }

  if (opp.reason) {
    lines.push(`\n💡 ${opp.reason}`);
  }

  lines.push(`\n🔗 ${opp.officialUrl}`);

  return lines.join("\n");
}

function buildEditalMessage(input: EditalNotificationInput): string {
  const lines = [
    "📄 *EDITAL DISPONÍVEL*",
    "",
    `Análise: ${input.analysisTitle}`,
    `Arquivo: ${input.editalFileName}`
  ];

  if (input.summary) {
    lines.push(`\nResumo: ${input.summary}`);
  }

  if (serverEnv.monitoringWhatsappProvider === "openwa") {
    lines.push("\nO documento está sendo enviado em seguida.");
  } else {
    lines.push(`\nBaixe o edital no painel de análises.`);
  }

  return lines.join("\n");
}

function buildDigestMessage(input: DigestInput): string {
  const periodLabel = input.period === "daily" ? "DIÁRIO" : "SEMANAL";
  const lines = [
    `📊 *RESUMO ${periodLabel} DE LICITAÇÕES*`,
    `${input.opportunities.length} oportunidade(s) encontrada(s)`,
    ""
  ];

  const sorted = [...input.opportunities].sort((a, b) => {
    const order = { HIGH: 0, MEDIUM: 1, LOW: 2 };
    return order[a.urgency] - order[b.urgency];
  });

  for (let i = 0; i < Math.min(sorted.length, 10); i++) {
    const opp = sorted[i];
    lines.push(
      `${i + 1}. ${urgencyEmoji(opp.urgency)} ${opp.title}`,
      `   ${opp.agency} | ${formatCurrency(opp.estimatedValue)}`,
      `   ${opp.deadline ? `Prazo: ${opp.deadline}` : "Sem prazo definido"}`,
      ""
    );
  }

  if (sorted.length > 10) {
    lines.push(`... e mais ${sorted.length - 10} oportunidade(s).`);
    lines.push("");
  }

  lines.push("Acesse o painel para ver detalhes completos.");

  return lines.join("\n");
}

// --- Internal helpers ---

function isWhatsAppEnabled(): boolean {
  return serverEnv.MONITORING_WHATSAPP_ENABLED;
}

/**
 * Send a text message using the generic monitoring alert system (works with any provider).
 */
async function sendTextViaAnyProvider(input: {
  recipientPhone: string;
  message: string;
}): Promise<SendResult> {
  const event = buildUnifiedEvent({
    source: "api",
    portal: "licitacheck",
    eventType: "notification",
    message: input.message,
    severity: "medium",
    detectedCompany: false,
    detectedBy: "unknown"
  });

  const result = await sendWhatsappMonitoringAlert({
    event,
    userPhone: input.recipientPhone
  });

  return {
    ok: result.ok,
    delivered: result.delivered,
    failed: result.failed,
    error: result.reason
  };
}

/**
 * Send a text message via OpenWA directly (for when we need chatId control).
 */
async function sendTextDirect(chatId: string, text: string): Promise<SendResult> {
  if (serverEnv.monitoringWhatsappProvider === "openwa") {
    const result = await sendOpenWAText({ chatId, text });
    return {
      ok: result.ok,
      delivered: result.ok ? 1 : 0,
      failed: result.ok ? 0 : 1,
      error: result.error
    };
  }

  // For other providers, use the generic system
  const phone = chatId.replace("@c.us", "");
  return sendTextViaAnyProvider({ recipientPhone: phone, message: text });
}

// --- Public API ---

/**
 * Send an edital document via WhatsApp with a summary message.
 * Document attachment only works with OpenWA provider.
 * Text notification works with any provider.
 */
export async function sendEditalViaWhatsApp(input: EditalNotificationInput): Promise<SendResult> {
  if (!isWhatsAppEnabled()) {
    return { ok: false, delivered: 0, failed: 0, error: "WhatsApp não está habilitado." };
  }

  const chatId = formatPhoneToOpenWAChatId(input.recipientPhone);
  if (!chatId) {
    return { ok: false, delivered: 0, failed: 0, error: "Telefone inválido." };
  }

  try {
    // Send text summary
    const textResult = await sendTextDirect(chatId, buildEditalMessage(input));

    if (!textResult.ok) {
      whatsappEditalLogger.warn("Failed to send edital text message.", { error: textResult.error });
      return { ok: false, delivered: 0, failed: 1, error: textResult.error };
    }

    // Send the document file (only supported with OpenWA)
    if (serverEnv.monitoringWhatsappProvider === "openwa") {
      const docResult = await sendOpenWADocument({
        chatId,
        documentUrl: input.editalUrl,
        fileName: input.editalFileName,
        caption: `Edital: ${input.analysisTitle}`
      });

      if (!docResult.ok) {
        whatsappEditalLogger.warn("Failed to send edital document.", { error: docResult.error });
        return { ok: true, delivered: 1, failed: 1, error: `Texto enviado, documento falhou: ${docResult.error}` };
      }

      return { ok: true, delivered: 2, failed: 0 };
    }

    // Non-OpenWA providers: text-only notification was sent
    return { ok: true, delivered: 1, failed: 0 };
  } catch (error) {
    whatsappEditalLogger.error("Error sending edital via WhatsApp.", { error });
    return { ok: false, delivered: 0, failed: 1, error: String(error) };
  }
}

/**
 * Send a single opportunity alert via WhatsApp.
 * Works with any configured provider.
 */
export async function sendOpportunityAlertViaWhatsApp(input: OpportunityAlertInput): Promise<SendResult> {
  if (!isWhatsAppEnabled()) {
    return { ok: false, delivered: 0, failed: 0, error: "WhatsApp não está habilitado." };
  }

  const chatId = formatPhoneToOpenWAChatId(input.recipientPhone);
  if (!chatId) {
    return { ok: false, delivered: 0, failed: 0, error: "Telefone inválido." };
  }

  try {
    const message = `🚨 *NOVA OPORTUNIDADE*\n\n${buildOpportunityMessage(input.opportunity)}`;
    const result = await sendTextDirect(chatId, message);

    if (!result.ok) {
      whatsappEditalLogger.warn("Failed to send opportunity alert.", { error: result.error });
      return { ok: false, delivered: 0, failed: 1, error: result.error };
    }

    return { ok: true, delivered: 1, failed: 0 };
  } catch (error) {
    whatsappEditalLogger.error("Error sending opportunity alert via WhatsApp.", { error });
    return { ok: false, delivered: 0, failed: 1, error: String(error) };
  }
}

/**
 * Send a digest (daily/weekly) of opportunities via WhatsApp.
 * Works with any configured provider.
 */
export async function sendOpportunityDigestViaWhatsApp(input: DigestInput): Promise<SendResult> {
  if (!isWhatsAppEnabled()) {
    return { ok: false, delivered: 0, failed: 0, error: "WhatsApp não está habilitado." };
  }

  const chatId = formatPhoneToOpenWAChatId(input.recipientPhone);
  if (!chatId) {
    return { ok: false, delivered: 0, failed: 0, error: "Telefone inválido." };
  }

  if (input.opportunities.length === 0) {
    return { ok: true, delivered: 0, failed: 0 };
  }

  try {
    const message = buildDigestMessage(input);
    const result = await sendTextDirect(chatId, message);

    if (!result.ok) {
      whatsappEditalLogger.warn("Failed to send opportunity digest.", { error: result.error });
      return { ok: false, delivered: 0, failed: 1, error: result.error };
    }

    return { ok: true, delivered: 1, failed: 0 };
  } catch (error) {
    whatsappEditalLogger.error("Error sending opportunity digest via WhatsApp.", { error });
    return { ok: false, delivered: 0, failed: 1, error: String(error) };
  }
}

/**
 * Send a batch of individual opportunity alerts to a recipient.
 * Used for immediate high-priority alerts. Works with any provider.
 */
export async function sendBatchOpportunityAlertsViaWhatsApp(input: {
  recipientPhone: string;
  opportunities: OpportunitySummary[];
}): Promise<SendResult> {
  if (!isWhatsAppEnabled()) {
    return { ok: false, delivered: 0, failed: 0, error: "WhatsApp não está habilitado." };
  }

  let delivered = 0;
  let failed = 0;

  for (const opportunity of input.opportunities.slice(0, 10)) {
    const result = await sendOpportunityAlertViaWhatsApp({
      recipientPhone: input.recipientPhone,
      opportunity
    });

    if (result.ok) {
      delivered += result.delivered;
    } else {
      failed += 1;
    }

    // Small delay between messages to avoid rate limiting
    await new Promise((resolve) => setTimeout(resolve, 1000));
  }

  return {
    ok: delivered > 0,
    delivered,
    failed
  };
}
