/**
 * OpenWA API Client
 *
 * Client library for interacting with the self-hosted OpenWA WhatsApp API Gateway.
 * Handles session management, message sending (text + media), and webhook configuration.
 *
 * @see https://github.com/rmyndharis/OpenWA
 */

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const openwaLogger = logger.child({ scope: "openwa-client" });

type OpenWAConfig = {
  baseUrl: string;
  apiKey: string;
  session: string;
  timeoutMs: number;
};

function getConfig(): OpenWAConfig {
  return {
    baseUrl: (serverEnv.monitoringWhatsappOpenwaBaseUrl ?? "").replace(/\/+$/, ""),
    apiKey: serverEnv.monitoringWhatsappOpenwaApiKey ?? "",
    session: serverEnv.monitoringWhatsappOpenwaSession,
    timeoutMs: serverEnv.monitoringWhatsappTimeoutMs
  };
}

function buildHeaders(apiKey: string): Record<string, string> {
  return {
    "Content-Type": "application/json",
    "X-API-Key": apiKey
  };
}

async function fetchWithTimeout(url: string, init: RequestInit, timeoutMs: number) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (error) {
    if (error instanceof Error && error.name === "AbortError") {
      throw new Error(`OpenWA request timed out after ${timeoutMs}ms: ${url}`);
    }
    throw error;
  } finally {
    clearTimeout(timeout);
  }
}

// --- Session Management ---

export type OpenWASessionStatus = {
  id: string;
  name: string;
  status: "disconnected" | "connecting" | "connected" | "qr_ready";
  qrCode?: string;
};

export async function createOpenWASession(): Promise<{ ok: boolean; sessionId?: string; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({ name: config.session })
      },
      config.timeoutMs
    );

    if (response.ok || response.status === 409) {
      const data = await response.json();
      return { ok: true, sessionId: data.id ?? config.session };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    openwaLogger.warn("Failed to create OpenWA session.", { status: response.status, error: errorText });
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA session creation error.", { error });
    return { ok: false, error: String(error) };
  }
}

export async function startOpenWASession(): Promise<{ ok: boolean; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}/start`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey)
      },
      config.timeoutMs
    );

    if (response.ok) {
      return { ok: true };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    openwaLogger.warn("Failed to start OpenWA session.", { status: response.status, error: errorText });
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA session start error.", { error });
    return { ok: false, error: String(error) };
  }
}

export async function getOpenWASessionQR(): Promise<{ ok: boolean; qrCode?: string; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}/qr`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "GET",
        headers: buildHeaders(config.apiKey)
      },
      config.timeoutMs
    );

    if (response.ok) {
      const data = await response.json();
      return { ok: true, qrCode: data.qr ?? data.qrCode ?? data.data };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA QR fetch error.", { error });
    return { ok: false, error: String(error) };
  }
}

export async function getOpenWASessionStatus(): Promise<{ ok: boolean; status?: string; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "GET",
        headers: buildHeaders(config.apiKey)
      },
      config.timeoutMs
    );

    if (response.ok) {
      const data = await response.json();
      return { ok: true, status: data.status ?? "unknown" };
    }

    if (response.status === 404) {
      return { ok: true, status: "not_created" };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA status fetch error.", { error });
    return { ok: false, error: String(error) };
  }
}

export async function disconnectOpenWASession(): Promise<{ ok: boolean; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}/stop`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey)
      },
      config.timeoutMs
    );

    if (response.ok) {
      return { ok: true };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA disconnect error.", { error });
    return { ok: false, error: String(error) };
  }
}

// --- Message Sending ---

export async function sendOpenWAText(input: {
  chatId: string;
  text: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}/messages/send-text`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          chatId: input.chatId,
          text: input.text
        })
      },
      config.timeoutMs
    );

    if (response.ok) {
      const data = await response.json();
      return { ok: true, messageId: data.id ?? data.messageId };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    openwaLogger.warn("OpenWA text send failed.", { status: response.status });
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA text send error.", { error });
    return { ok: false, error: String(error) };
  }
}

export async function sendOpenWAMedia(input: {
  chatId: string;
  mediaUrl: string;
  caption?: string;
  fileName?: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}/messages/send-media`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          chatId: input.chatId,
          mediaUrl: input.mediaUrl,
          caption: input.caption ?? "",
          fileName: input.fileName
        })
      },
      config.timeoutMs
    );

    if (response.ok) {
      const data = await response.json();
      return { ok: true, messageId: data.id ?? data.messageId };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    openwaLogger.warn("OpenWA media send failed.", { status: response.status });
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA media send error.", { error });
    return { ok: false, error: String(error) };
  }
}

export async function sendOpenWADocument(input: {
  chatId: string;
  documentUrl: string;
  fileName: string;
  caption?: string;
}): Promise<{ ok: boolean; messageId?: string; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}/messages/send-media`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          chatId: input.chatId,
          mediaUrl: input.documentUrl,
          fileName: input.fileName,
          caption: input.caption ?? ""
        })
      },
      config.timeoutMs
    );

    if (response.ok) {
      const data = await response.json();
      return { ok: true, messageId: data.id ?? data.messageId };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    openwaLogger.warn("OpenWA document send failed.", { status: response.status });
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA document send error.", { error });
    return { ok: false, error: String(error) };
  }
}

// --- Webhook Configuration ---

export async function setupOpenWAWebhook(input: {
  webhookUrl: string;
  events?: string[];
  secret?: string;
}): Promise<{ ok: boolean; error?: string }> {
  const config = getConfig();
  const url = `${config.baseUrl}/api/sessions/${encodeURIComponent(config.session)}/webhooks`;

  try {
    const response = await fetchWithTimeout(
      url,
      {
        method: "POST",
        headers: buildHeaders(config.apiKey),
        body: JSON.stringify({
          url: input.webhookUrl,
          events: input.events ?? ["message.received", "session.status"],
          secret: input.secret
        })
      },
      config.timeoutMs
    );

    if (response.ok) {
      return { ok: true };
    }

    const errorText = await response.text().catch(() => "Unknown error");
    openwaLogger.warn("OpenWA webhook setup failed.", { status: response.status });
    return { ok: false, error: `HTTP ${response.status}: ${errorText}` };
  } catch (error) {
    openwaLogger.error("OpenWA webhook setup error.", { error });
    return { ok: false, error: String(error) };
  }
}

// --- Utility ---

export function formatPhoneToOpenWAChatId(phone: string): string {
  const digits = phone.replace(/\D+/g, "");
  if (!digits) return "";
  return `${digits}@c.us`;
}
