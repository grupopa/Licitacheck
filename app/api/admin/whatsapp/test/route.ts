import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { sendOpenWAText, formatPhoneToOpenWAChatId } from "@/lib/openwa-client";
import { serverEnv } from "@/server/config/env";

const testSchema = z.object({
  phone: z.string().trim().min(10).max(20),
  message: z.string().trim().max(1000).optional()
});

export async function POST(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "TEAM_MANAGE");

    if (serverEnv.monitoringWhatsappProvider !== "openwa") {
      return NextResponse.json(
        { ok: false, error: "Provider WhatsApp não é OpenWA." },
        { status: 400 }
      );
    }

    const body = await request.json();
    const parsed = testSchema.parse(body);

    const chatId = formatPhoneToOpenWAChatId(parsed.phone);
    if (!chatId) {
      return NextResponse.json(
        { ok: false, error: "Número de telefone inválido." },
        { status: 400 }
      );
    }

    const text = parsed.message || "✅ Teste de integração LicitaCheck via OpenWA. Conexão funcionando!";

    const result = await sendOpenWAText({ chatId, text });

    if (!result.ok) {
      return NextResponse.json(
        { ok: false, error: result.error ?? "Falha ao enviar mensagem." },
        { status: 502 }
      );
    }

    return NextResponse.json({
      ok: true,
      messageId: result.messageId,
      message: "Mensagem enviada com sucesso."
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/whatsapp/test",
      fallbackMessage: "Falha ao enviar mensagem de teste."
    });
  }
}
