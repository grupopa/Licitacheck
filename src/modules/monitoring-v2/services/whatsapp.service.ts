import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const whatsappLogger = logger.child({
  scope: "monitoring-v2-whatsapp"
});

type WhatsappProvider = "webhook" | "twilio" | "evolution" | "openwa";

type SendWhatsappInput = {
  event: UnifiedEvent;
  userPhone?: string | null;
};

type SendWhatsappOutput = {
  ok: boolean;
  skipped: boolean;
  provider: WhatsappProvider;
  delivered: number;
  failed: number;
  reason?: string;
};

function isWhatsappEnabled() {
  return serverEnv.MONITORING_WHATSAPP_ENABLED;
}

function getProvider(): WhatsappProvider {
  return serverEnv.monitoringWhatsappProvider;
}

function suggestedAction(event: UnifiedEvent) {
  if (event.detectedCompany) {
    return "Evento com menção direta ao cliente. Validar imediatamente no portal.";
  }

  if (event.severity === "critical") {
    return "Acessar portal e responder imediatamente.";
  }

  if (event.severity === "high") {
    return "Revisar notificação e priorizar tratativa hoje.";
  }

  return "Monitorar e confirmar se exige ação operacional.";
}

function buildAlertMessage(event: UnifiedEvent) {
  return `🚨 LICITAÇÃO ALERTA

Portal: ${event.portal}
Severidade: ${event.severity}
Detecção: ${event.detectedBy}

Mensagem:
${event.message}

${event.sourceUrl ? `Link: ${event.sourceUrl}\n` : ""}${
    event.processId ? `Processo: ${event.processId}\n` : ""
  }${event.item ? `Item/Lote: ${event.item}\n` : ""}
Ação sugerida:
${suggestedAction(event)}`;
}

function onlyDigits(value: string | null | undefined) {
  if (!value) {
    return "";
  }
  return value.replace(/\D+/g, "");
}

function resolveRecipients(userPhone?: string | null) {
  const configured = serverEnv.monitoringWhatsappRecipients ?? [];
  const merged = [...configured, userPhone ?? ""];

  return Array.from(
    new Set(
      merged
        .map((value) => value.trim())
        .filter(Boolean)
        .slice(0, 20)
    )
  );
}

function toTwilioAddress(value: string) {
  const trimmed = value.trim();
  if (trimmed.toLowerCase().startsWith("whatsapp:")) {
    return trimmed;
  }

  const digits = onlyDigits(trimmed);
  if (!digits) {
    return "";
  }

  return `whatsapp:+${digits}`;
}

function toEvolutionNumber(value: string) {
  const trimmed = value.trim();
  if (trimmed.endsWith("@s.whatsapp.net")) {
    return trimmed.replace("@s.whatsapp.net", "");
  }
  return onlyDigits(trimmed);
}

async function fetchWithTimeout(input: {
  url: string;
  init: RequestInit;
  timeoutMs: number;
}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), input.timeoutMs);
  try {
    return await fetch(input.url, {
      ...input.init,
      signal: controller.signal
    });
  } finally {
    clearTimeout(timeout);
  }
}

async function sendViaWebhook(input: {
  event: UnifiedEvent;
  recipients: string[];
  message: string;
}): Promise<SendWhatsappOutput> {
  const url = serverEnv.monitoringWhatsappWebhookUrl;
  if (!url) {
    return {
      ok: false,
      skipped: true,
      provider: "webhook",
      delivered: 0,
      failed: 0,
      reason: "MONITORING_WHATSAPP_WEBHOOK_URL não configurado."
    };
  }

  const response = await fetchWithTimeout({
    url,
    timeoutMs: serverEnv.monitoringWhatsappTimeoutMs,
    init: {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(serverEnv.monitoringWhatsappWebhookToken
          ? {
              Authorization: `Bearer ${serverEnv.monitoringWhatsappWebhookToken}`
            }
          : {})
      },
      body: JSON.stringify({
        message: input.message,
        portal: input.event.portal,
        severity: input.event.severity,
        detectedBy: input.event.detectedBy,
        sourceUrl: input.event.sourceUrl,
        processId: input.event.processId,
        item: input.event.item,
        recipients: input.recipients
      })
    }
  });

  if (!response.ok) {
    whatsappLogger.warn("WhatsApp webhook delivery failed.", {
      status: response.status
    });
    return {
      ok: false,
      skipped: false,
      provider: "webhook",
      delivered: 0,
      failed: Math.max(input.recipients.length, 1)
    };
  }

  return {
    ok: true,
    skipped: false,
    provider: "webhook",
    delivered: Math.max(input.recipients.length, 1),
    failed: 0
  };
}

async function sendViaTwilio(input: {
  recipients: string[];
  message: string;
}): Promise<SendWhatsappOutput> {
  const accountSid = serverEnv.monitoringWhatsappTwilioAccountSid;
  const authToken = serverEnv.monitoringWhatsappTwilioAuthToken;
  const fromRaw = serverEnv.monitoringWhatsappTwilioFrom;
  const from = toTwilioAddress(fromRaw ?? "");

  if (!accountSid || !authToken || !from) {
    return {
      ok: false,
      skipped: true,
      provider: "twilio",
      delivered: 0,
      failed: 0,
      reason:
        "Credenciais Twilio incompletas. Configure MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID, MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN e MONITORING_WHATSAPP_TWILIO_FROM."
    };
  }

  if (input.recipients.length === 0) {
    return {
      ok: false,
      skipped: true,
      provider: "twilio",
      delivered: 0,
      failed: 0,
      reason: "Nenhum destinatário de WhatsApp disponível."
    };
  }

  const endpoint = `https://api.twilio.com/2010-04-01/Accounts/${accountSid}/Messages.json`;
  const auth = Buffer.from(`${accountSid}:${authToken}`).toString("base64");
  let delivered = 0;
  let failed = 0;

  for (const recipient of input.recipients) {
    const to = toTwilioAddress(recipient);
    if (!to) {
      failed += 1;
      continue;
    }

    const body = new URLSearchParams({
      To: to,
      From: from,
      Body: input.message
    });

    if (serverEnv.monitoringWhatsappTwilioStatusCallbackUrl) {
      body.set(
        "StatusCallback",
        serverEnv.monitoringWhatsappTwilioStatusCallbackUrl
      );
    }

    const response = await fetchWithTimeout({
      url: endpoint,
      timeoutMs: serverEnv.monitoringWhatsappTimeoutMs,
      init: {
        method: "POST",
        headers: {
          Authorization: `Basic ${auth}`,
          "Content-Type": "application/x-www-form-urlencoded"
        },
        body
      }
    });

    if (response.ok) {
      delivered += 1;
    } else {
      failed += 1;
      whatsappLogger.warn("Twilio WhatsApp delivery failed.", {
        status: response.status
      });
    }
  }

  return {
    ok: delivered > 0 && failed === 0,
    skipped: false,
    provider: "twilio",
    delivered,
    failed
  };
}

async function sendViaEvolution(input: {
  recipients: string[];
  message: string;
}): Promise<SendWhatsappOutput> {
  const baseUrl = serverEnv.monitoringWhatsappEvolutionBaseUrl;
  const apiKey = serverEnv.monitoringWhatsappEvolutionApiKey;
  const instance = serverEnv.monitoringWhatsappEvolutionInstance;

  if (!baseUrl || !apiKey || !instance) {
    return {
      ok: false,
      skipped: true,
      provider: "evolution",
      delivered: 0,
      failed: 0,
      reason:
        "Credenciais Evolution incompletas. Configure MONITORING_WHATSAPP_EVOLUTION_BASE_URL, MONITORING_WHATSAPP_EVOLUTION_APIKEY e MONITORING_WHATSAPP_EVOLUTION_INSTANCE."
    };
  }

  if (input.recipients.length === 0) {
    return {
      ok: false,
      skipped: true,
      provider: "evolution",
      delivered: 0,
      failed: 0,
      reason: "Nenhum destinatário de WhatsApp disponível."
    };
  }

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/message/sendText/${encodeURIComponent(
    instance
  )}`;
  let delivered = 0;
  let failed = 0;

  for (const recipient of input.recipients) {
    const number = toEvolutionNumber(recipient);
    if (!number) {
      failed += 1;
      continue;
    }

    const response = await fetchWithTimeout({
      url: endpoint,
      timeoutMs: serverEnv.monitoringWhatsappTimeoutMs,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          apikey: apiKey
        },
        body: JSON.stringify({
          number,
          text: input.message
        })
      }
    });

    if (response.ok) {
      delivered += 1;
    } else {
      failed += 1;
      whatsappLogger.warn("Evolution WhatsApp delivery failed.", {
        status: response.status
      });
    }
  }

  return {
    ok: delivered > 0 && failed === 0,
    skipped: false,
    provider: "evolution",
    delivered,
    failed
  };
}

function toOpenWAChatId(value: string) {
  const digits = onlyDigits(value);
  if (!digits) {
    return "";
  }
  return `${digits}@c.us`;
}

async function sendViaOpenWA(input: {
  recipients: string[];
  message: string;
}): Promise<SendWhatsappOutput> {
  const baseUrl = serverEnv.monitoringWhatsappOpenwaBaseUrl;
  const apiKey = serverEnv.monitoringWhatsappOpenwaApiKey;
  const session = serverEnv.monitoringWhatsappOpenwaSession;

  if (!baseUrl || !apiKey) {
    return {
      ok: false,
      skipped: true,
      provider: "openwa",
      delivered: 0,
      failed: 0,
      reason:
        "Credenciais OpenWA incompletas. Configure MONITORING_WHATSAPP_OPENWA_BASE_URL e MONITORING_WHATSAPP_OPENWA_API_KEY."
    };
  }

  if (input.recipients.length === 0) {
    return {
      ok: false,
      skipped: true,
      provider: "openwa",
      delivered: 0,
      failed: 0,
      reason: "Nenhum destinatário de WhatsApp disponível."
    };
  }

  const endpoint = `${baseUrl.replace(/\/+$/, "")}/api/sessions/${encodeURIComponent(session)}/messages/send-text`;
  let delivered = 0;
  let failed = 0;

  for (const recipient of input.recipients) {
    const chatId = toOpenWAChatId(recipient);
    if (!chatId) {
      failed += 1;
      continue;
    }

    const response = await fetchWithTimeout({
      url: endpoint,
      timeoutMs: serverEnv.monitoringWhatsappTimeoutMs,
      init: {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-API-Key": apiKey
        },
        body: JSON.stringify({
          chatId,
          text: input.message
        })
      }
    });

    if (response.ok) {
      delivered += 1;
    } else {
      failed += 1;
      whatsappLogger.warn("OpenWA WhatsApp delivery failed.", {
        status: response.status
      });
    }
  }

  return {
    ok: delivered > 0 && failed === 0,
    skipped: false,
    provider: "openwa",
    delivered,
    failed
  };
}

export async function sendWhatsappMonitoringAlert(input: SendWhatsappInput) {
  if (!isWhatsappEnabled()) {
    return {
      ok: false,
      skipped: true,
      provider: getProvider(),
      delivered: 0,
      failed: 0,
      reason: "MONITORING_WHATSAPP_ENABLED=false"
    } satisfies SendWhatsappOutput;
  }

  const recipients = resolveRecipients(input.userPhone);
  const message = buildAlertMessage(input.event);
  const provider = getProvider();

  try {
    if (provider === "twilio") {
      return await sendViaTwilio({
        recipients,
        message
      });
    }

    if (provider === "evolution") {
      return await sendViaEvolution({
        recipients,
        message
      });
    }

    if (provider === "openwa") {
      return await sendViaOpenWA({
        recipients,
        message
      });
    }

    return await sendViaWebhook({
      event: input.event,
      recipients,
      message
    });
  } catch (error) {
    whatsappLogger.warn("WhatsApp provider delivery failed.", {
      provider,
      error
    });
    return {
      ok: false,
      skipped: false,
      provider,
      delivered: 0,
      failed: Math.max(recipients.length, 1)
    } satisfies SendWhatsappOutput;
  }
}
