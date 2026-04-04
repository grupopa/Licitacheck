import { serverEnv } from "@/server/config/env";

export type IntegrationHealthStatus = {
  enabled: boolean;
  configured: boolean;
  mode?: string;
  reason?: string;
};

function hasValue(value: string | undefined) {
  return Boolean(value && value.trim().length > 0);
}

function getMonitoringWhatsappStatus(): IntegrationHealthStatus {
  if (!serverEnv.MONITORING_WHATSAPP_ENABLED) {
    return {
      enabled: false,
      configured: true,
      mode: "disabled"
    };
  }

  if (serverEnv.monitoringWhatsappProvider === "twilio") {
    const configured =
      hasValue(serverEnv.monitoringWhatsappTwilioAccountSid) &&
      hasValue(serverEnv.monitoringWhatsappTwilioAuthToken) &&
      hasValue(serverEnv.monitoringWhatsappTwilioFrom);

    return {
      enabled: true,
      configured,
      mode: "twilio",
      reason: configured
        ? undefined
        : "Configure MONITORING_WHATSAPP_TWILIO_ACCOUNT_SID, MONITORING_WHATSAPP_TWILIO_AUTH_TOKEN e MONITORING_WHATSAPP_TWILIO_FROM."
    };
  }

  if (serverEnv.monitoringWhatsappProvider === "evolution") {
    const configured =
      hasValue(serverEnv.monitoringWhatsappEvolutionBaseUrl) &&
      hasValue(serverEnv.monitoringWhatsappEvolutionApiKey) &&
      hasValue(serverEnv.monitoringWhatsappEvolutionInstance);

    return {
      enabled: true,
      configured,
      mode: "evolution",
      reason: configured
        ? undefined
        : "Configure MONITORING_WHATSAPP_EVOLUTION_BASE_URL, MONITORING_WHATSAPP_EVOLUTION_APIKEY e MONITORING_WHATSAPP_EVOLUTION_INSTANCE."
    };
  }

  const configured = hasValue(serverEnv.monitoringWhatsappWebhookUrl);
  return {
    enabled: true,
    configured,
    mode: "webhook",
    reason: configured
      ? undefined
      : "Configure MONITORING_WHATSAPP_WEBHOOK_URL when MONITORING_WHATSAPP_PROVIDER=webhook."
  };
}

export function isAiProviderConfigured(provider: "ollama" | "gemini" | "groq" | "openai") {
  if (provider === "gemini") {
    return hasValue(serverEnv.geminiApiKey);
  }

  if (provider === "groq") {
    return hasValue(serverEnv.groqApiKey);
  }

  if (provider === "openai") {
    return hasValue(serverEnv.openaiApiKey);
  }

  return hasValue(serverEnv.OLLAMA_BASE_URL);
}

export function getEmailIntegrationStatus(): IntegrationHealthStatus {
  if (serverEnv.EMAIL_DELIVERY_MODE === "smtp") {
    const configured =
      hasValue(serverEnv.emailFrom) &&
      hasValue(serverEnv.smtpHost) &&
      hasValue(serverEnv.smtpUser) &&
      hasValue(serverEnv.smtpPassword);
    return {
      enabled: true,
      configured,
      mode: "smtp",
      reason: configured
        ? undefined
        : "Configure SMTP_HOST, SMTP_USER, SMTP_PASSWORD e EMAIL_FROM."
    };
  }

  if (serverEnv.EMAIL_DELIVERY_MODE === "brevo_api") {
    const configured = hasValue(serverEnv.emailFrom) && hasValue(serverEnv.brevoApiKey);
    return {
      enabled: true,
      configured,
      mode: "brevo_api",
      reason: configured ? undefined : "Configure BREVO_API_KEY e EMAIL_FROM."
    };
  }

  return {
    enabled: serverEnv.NODE_ENV !== "production",
    configured: serverEnv.NODE_ENV !== "production",
    mode: "file",
    reason:
      serverEnv.NODE_ENV === "production"
        ? "EMAIL_DELIVERY_MODE=file nao e recomendado em producao."
        : "Modo local para desenvolvimento."
  };
}

export function getMercadoPagoIntegrationStatus(): IntegrationHealthStatus {
  if (!serverEnv.MP_CHECKOUT_ENABLED) {
    return {
      enabled: false,
      configured: true,
      mode: "disabled"
    };
  }

  const configured =
    hasValue(serverEnv.mpAccessToken) &&
    hasValue(serverEnv.mpPublicKey) &&
    (hasValue(serverEnv.mpWebhookSecret) || hasValue(serverEnv.mpWebhookToken));

  return {
    enabled: true,
    configured,
    mode: "mercado_pago",
    reason: configured
      ? undefined
      : "Configure MP_ACCESS_TOKEN, NEXT_PUBLIC_MP_PUBLIC_KEY e webhook secret/token."
  };
}

export function getAiIntegrationStatus(): IntegrationHealthStatus {
  if (!serverEnv.AI_ANALYSIS_ENABLED) {
    return {
      enabled: false,
      configured: true,
      mode: "disabled"
    };
  }

  const configured = isAiProviderConfigured(serverEnv.AI_PROVIDER);

  return {
    enabled: true,
    configured,
    mode: serverEnv.AI_PROVIDER,
    reason: configured
      ? undefined
      : `Provedor ${serverEnv.AI_PROVIDER} habilitado sem credenciais/endpoint valido.`
  };
}

export function getIntegrationsHealthSnapshot() {
  return {
    ai: getAiIntegrationStatus(),
    email: getEmailIntegrationStatus(),
    mercadoPago: getMercadoPagoIntegrationStatus(),
    monitoring: {
      enabled: serverEnv.MONITORING_V2_ENABLED,
      configured:
        !serverEnv.MONITORING_V2_ENABLED ||
        Boolean(serverEnv.MONITORING_SECRET_KEY && serverEnv.MONITORING_SECRET_KEY.trim().length > 0),
      mode: "hybrid",
      reason:
        serverEnv.MONITORING_V2_ENABLED && !hasValue(serverEnv.MONITORING_SECRET_KEY)
          ? "Configure MONITORING_SECRET_KEY para criptografar credenciais."
          : undefined,
      whatsapp: getMonitoringWhatsappStatus()
    },
    providers: {
      ollama: isAiProviderConfigured("ollama"),
      gemini: isAiProviderConfigured("gemini"),
      groq: isAiProviderConfigured("groq"),
      openai: isAiProviderConfigured("openai")
    },
    realProviders: {
      pncp: serverEnv.REAL_PNCP_PROVIDER_ENABLED,
      tcu: serverEnv.REAL_TCU_PROVIDER_ENABLED,
      transparencia: serverEnv.REAL_TRANSPARENCIA_PROVIDER_ENABLED
    }
  };
}
