import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { serverEnv } from "@/server/config/env";

const actionSchema = z.discriminatedUnion("action", [
  z.object({ action: z.literal("STATUS") }),
  z.object({ action: z.literal("TEST"), phone: z.string().min(10), message: z.string().min(1) })
]);

async function getGatewayStatus(): Promise<{ status: string; number: string | null; uptime: number }> {
  const webhookUrl = serverEnv.monitoringWhatsappWebhookUrl;
  if (!webhookUrl) return { status: "not_configured", number: null, uptime: 0 };

  // Derive health URL from webhook URL (replace /send/text with /health)
  const baseUrl = webhookUrl.replace(/\/send\/text$/, "");
  const healthUrl = `${baseUrl}/health`;

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    const response = await fetch(healthUrl, { signal: controller.signal, cache: "no-store" });
    clearTimeout(timeout);

    if (!response.ok) return { status: "error", number: null, uptime: 0 };
    return await response.json();
  } catch {
    return { status: "offline", number: null, uptime: 0 };
  }
}

async function sendTestMessage(phone: string, message: string): Promise<{ ok: boolean; error?: string; messageId?: string }> {
  const webhookUrl = serverEnv.monitoringWhatsappWebhookUrl;
  const token = serverEnv.monitoringWhatsappWebhookToken;

  if (!webhookUrl) return { ok: false, error: "MONITORING_WHATSAPP_WEBHOOK_URL não configurada." };

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);

    const response = await fetch(webhookUrl, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { "x-api-key": token } : {})
      },
      body: JSON.stringify({ number: phone, text: message }),
      signal: controller.signal
    });

    clearTimeout(timeout);

    if (!response.ok) {
      const data = await response.json().catch(() => ({}));
      return { ok: false, error: data.error || `HTTP ${response.status}` };
    }

    const data = await response.json();
    return { ok: true, messageId: data.messageId };
  } catch (err) {
    return { ok: false, error: err instanceof Error ? err.message : "Erro desconhecido" };
  }
}

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");

    const provider = serverEnv.monitoringWhatsappProvider;
    const gatewayStatus = await getGatewayStatus();

    return NextResponse.json({
      ok: true,
      provider,
      ...gatewayStatus,
      webhookUrl: serverEnv.monitoringWhatsappWebhookUrl || null,
      recipients: serverEnv.monitoringWhatsappRecipients || null
    }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/whatsapp",
      fallbackMessage: "Falha ao consultar status do WhatsApp."
    });
  }
}

export async function POST(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");

    const body = await request.json();
    const parsed = actionSchema.parse(body);

    switch (parsed.action) {
      case "STATUS": {
        const gatewayStatus = await getGatewayStatus();
        return NextResponse.json({ ok: true, ...gatewayStatus });
      }

      case "TEST": {
        const result = await sendTestMessage(parsed.phone, parsed.message);
        if (!result.ok) {
          return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
        }
        return NextResponse.json({ ok: true, message: "Mensagem enviada!", messageId: result.messageId });
      }
    }
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/whatsapp",
      fallbackMessage: "Falha ao executar ação WhatsApp."
    });
  }
}
