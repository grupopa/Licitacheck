import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import {
  analyzeEdital,
  isCapabilityEnabled,
  isEnabled,
  resolveAiLabApiKey,
  type AnalyzeEditalInput,
} from "@/server/integrations/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/ai-lab/analyze-edital",
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab esta desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    if (!isCapabilityEnabled("analysis")) {
      return NextResponse.json(
        { error: "Capacidade de analise nao esta habilitada.", code: "ANALYSIS_DISABLED" },
        { status: 503 }
      );
    }

    const body = (await request.json()) as Partial<AnalyzeEditalInput>;

    if (!body.analysisId || !body.documents || !Array.isArray(body.documents) || body.documents.length === 0) {
      return NextResponse.json(
        {
          error: "Campos obrigatorios: analysisId, documents (array nao vazio).",
          code: "VALIDATION_ERROR",
        },
        { status: 400 }
      );
    }

    const input: AnalyzeEditalInput = {
      analysisId: body.analysisId,
      documents: body.documents,
      metadata: body.metadata,
      userPlan: user.subscription.plan.key,
    };

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab nao configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    routeLogger.info("Edital analysis request received.", {
      userId: user.id,
      analysisId: input.analysisId,
      documentCount: input.documents.length,
      modalidade: input.metadata?.modalidade,
    });

    const result = await analyzeEdital(input, apiKey);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/ai-lab/analyze-edital",
      fallbackMessage: "Falha ao analisar edital.",
    });
  }
}
