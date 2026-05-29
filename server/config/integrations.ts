import { serverEnv } from "@/server/config/env";
import type { RuntimeAiProvider } from "@/server/services/ai/ai-provider-config";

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

export function isAiProviderConfigured(provider: RuntimeAiProvider) {
  if (provider === "openai") {
    return hasValue(serverEnv.openaiApiKey);
  }

  if (provider === "groq") {
    return hasValue(serverEnv.groqApiKey);
  }

  if (provider === "deepseek") {
    return hasValue(serverEnv.deepseekApiKey);
  }

  if (provider === "gemini") {
    return hasValue(serverEnv.geminiApiKey);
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

export function getStripeIntegrationStatus(): IntegrationHealthStatus {
  if (!serverEnv.STRIPE_CHECKOUT_ENABLED) {
    return {
      enabled: false,
      configured: true,
      mode: "disabled"
    };
  }

  const configured =
    hasValue(serverEnv.stripeSecretKey) &&
    hasValue(serverEnv.stripePublishableKey) &&
    hasValue(serverEnv.stripeWebhookSecret);

  return {
    enabled: true,
    configured,
    mode: "stripe",
    reason: configured
      ? undefined
      : "Configure STRIPE_SECRET_KEY, NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY e STRIPE_WEBHOOK_SECRET."
  };
}

export function getBillingIntegrationStatus(): IntegrationHealthStatus {
  if (serverEnv.billingProvider === "stripe") {
    return getStripeIntegrationStatus();
  }

  const configured = hasValue(serverEnv.asaasApiKey) && hasValue(serverEnv.asaasWebhookToken);

  return {
    enabled: true,
    configured,
    mode: `asaas:${serverEnv.ASAAS_ENV}`,
    reason: configured ? undefined : "Configure ASAAS_API_KEY e ASAAS_WEBHOOK_TOKEN."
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
    billing: getBillingIntegrationStatus(),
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
      openai: isAiProviderConfigured("openai"),
      deepseek: isAiProviderConfigured("deepseek")
    },
    realProviders: {
      pncp: serverEnv.REAL_PNCP_PROVIDER_ENABLED,
      tcu: serverEnv.REAL_TCU_PROVIDER_ENABLED,
      transparencia: serverEnv.REAL_TRANSPARENCIA_PROVIDER_ENABLED
    },
    connectors: {
      comprasgov: {
        enabled: serverEnv.ENABLE_COMPRASGOV_CONNECTOR,
        configured: true,
        status: serverEnv.ENABLE_COMPRASGOV_CONNECTOR ? "active" : "disabled"
      },
      queridoDiario: {
        enabled: serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR,
        configured: true,
        status: serverEnv.ENABLE_QUERIDO_DIARIO_CONNECTOR ? "experimental" : "disabled"
      },
      prodemge: {
        enabled: serverEnv.ENABLE_PRODEMGE_CONNECTOR,
        configured: true,
        status: serverEnv.ENABLE_PRODEMGE_CONNECTOR ? "experimental" : "disabled"
      },
      tceMg: {
        enabled: serverEnv.ENABLE_TCE_MG_CONNECTOR,
        configured: true,
        status: serverEnv.ENABLE_TCE_MG_CONNECTOR ? "experimental" : "disabled"
      },
      douInlabs: {
        enabled: process.env.OFFICIAL_GAZETTE_INGEST_ENABLED !== "false",
        configured: hasValue(process.env.INLABS_EMAIL) && hasValue(process.env.INLABS_PASSWORD),
        status: process.env.OFFICIAL_GAZETTE_INGEST_ENABLED === "false"
          ? "disabled"
          : hasValue(process.env.INLABS_EMAIL) && hasValue(process.env.INLABS_PASSWORD)
            ? "active"
            : "needs_credentials"
      },
      ceisCnep: {
        enabled: serverEnv.REAL_TRANSPARENCIA_PROVIDER_ENABLED,
        configured: hasValue(serverEnv.TRANSPARENCIA_API_TOKEN),
        status: !serverEnv.REAL_TRANSPARENCIA_PROVIDER_ENABLED
          ? "disabled"
          : hasValue(serverEnv.TRANSPARENCIA_API_TOKEN)
            ? "active"
            : "needs_api_key"
      }
    }
  };
}
