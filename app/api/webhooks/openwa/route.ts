import { NextResponse } from "next/server";
import { headers } from "next/headers";
import crypto from "crypto";

import { serverEnv } from "@/server/config/env";
import { logger } from "@/server/logging/logger";

const webhookLogger = logger.child({ scope: "openwa-webhook" });

/**
 * Webhook endpoint for receiving events from OpenWA.
 * Events include: message.received, session.status, message.ack, etc.
 *
 * Configure in OpenWA:
 *   POST /api/sessions/{session}/webhooks
 *   { "url": "{APP_BASE_URL}/api/webhooks/openwa", "events": ["message.received", "session.status"] }
 */
export async function POST(request: Request) {
  try {
    const headersList = await headers();
    const signature = headersList.get("x-webhook-signature") ?? headersList.get("x-hmac-signature");
    const webhookSecret = serverEnv.monitoringWebhookSecret;

    // Verify HMAC signature if secret is configured
    const rawBody = await request.text();

    if (webhookSecret && signature) {
      const expectedSignature = crypto
        .createHmac("sha256", webhookSecret)
        .update(rawBody)
        .digest("hex");

      const isValid =
        signature === expectedSignature ||
        signature === `sha256=${expectedSignature}`;

      if (!isValid) {
        webhookLogger.warn("OpenWA webhook signature mismatch.");
        return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
      }
    }

    const payload = JSON.parse(rawBody);
    const event = payload.event ?? payload.type ?? "unknown";

    webhookLogger.info("OpenWA webhook received.", {
      event,
      sessionId: payload.sessionId ?? payload.session
    });

    switch (event) {
      case "message.received":
        await handleIncomingMessage(payload);
        break;

      case "session.status":
        await handleSessionStatus(payload);
        break;

      case "message.ack":
        // Message delivery acknowledgment - log only
        webhookLogger.debug("Message ACK received.", {
          messageId: payload.messageId ?? payload.data?.id
        });
        break;

      default:
        webhookLogger.debug("Unhandled OpenWA webhook event.", { event });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    webhookLogger.error("OpenWA webhook processing error.", { error });
    return NextResponse.json({ ok: false }, { status: 500 });
  }
}

async function handleIncomingMessage(payload: Record<string, unknown>) {
  const data = (payload.data ?? payload) as Record<string, unknown>;
  const from = (data.from ?? data.chatId ?? "") as string;
  const body = (data.body ?? data.text ?? data.message ?? "") as string;
  const messageType = (data.type ?? "text") as string;

  webhookLogger.info("Incoming WhatsApp message.", {
    from,
    type: messageType,
    bodyPreview: body.slice(0, 100)
  });

  // Auto-reply for common commands
  const normalizedBody = body.trim().toLowerCase();

  if (normalizedBody === "status" || normalizedBody === "/status") {
    // Could integrate with monitoring status check
    webhookLogger.info("Status command received from WhatsApp.", { from });
  }

  if (normalizedBody === "ajuda" || normalizedBody === "/ajuda" || normalizedBody === "help") {
    webhookLogger.info("Help command received from WhatsApp.", { from });
  }

  // Future: implement command routing, chatbot, or forward to support
}

async function handleSessionStatus(payload: Record<string, unknown>) {
  const data = (payload.data ?? payload) as Record<string, unknown>;
  const status = (data.status ?? data.state ?? "unknown") as string;
  const sessionId = (data.sessionId ?? data.session ?? payload.sessionId) as string;

  webhookLogger.info("OpenWA session status changed.", {
    sessionId,
    status
  });

  // Future: could update a database record or send admin notification
  // when session disconnects unexpectedly
  if (status === "disconnected" || status === "logged_out") {
    webhookLogger.warn("OpenWA session disconnected.", { sessionId, status });
  }
}
