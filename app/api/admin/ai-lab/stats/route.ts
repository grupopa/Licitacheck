import { NextResponse } from "next/server";

import { serverEnv } from "@/server/config/env";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  checkAiLabHealth,
  getAiLabKnowledgeStats,
  resolveAiLabServerApiKey
} from "@/server/services/ai/ai-lab-client";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const enabled = serverEnv.AI_LAB_ENABLED;
    const apiKey = resolveAiLabServerApiKey();
    const hasApiKey = Boolean(apiKey);

    if (!enabled) {
      return NextResponse.json({
        health: false,
        enabled: false,
        hasApiKey,
        stats: null,
        message: "AI_LAB_ENABLED=false. Adicione AI_LAB_ENABLED=true nas variáveis de ambiente do Railway para ativar o AI Lab."
      });
    }

    if (!apiKey) {
      return NextResponse.json({
        health: false,
        enabled: true,
        hasApiKey: false,
        stats: null,
        message: "AI_LAB_ENABLED=true mas nenhuma chave configurada. Adicione AI_LAB_API_KEY ou AI_LAB_ADMIN_KEY nas variáveis do Railway."
      });
    }

    const [health, stats] = await Promise.all([
      checkAiLabHealth(apiKey),
      getAiLabKnowledgeStats(apiKey),
    ]);

    return NextResponse.json({
      health,
      enabled: true,
      hasApiKey: true,
      stats,
      message: health ? null : "AI Lab habilitado mas o serviço não respondeu ao health check. Verifique se o serviço licitacoes-ai-lab está rodando no Railway."
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/ai-lab/stats",
      fallbackMessage: "Falha ao obter status do AI Lab.",
    });
  }
}
