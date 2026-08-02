import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  analyzeEdital,
  isCapabilityEnabled,
  isEnabled,
  resolveAiLabApiKey,
  type AnalyzeEditalInput,
} from "@/server/infra/clients/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/ai-lab/analyze-edital",
});

const analyzeEditalBodySchema = z.object({
  analysisId: z.string().min(1, "Campo 'analysisId' é obrigatório."),
  documents: z.array(z.object({
    buffer: z.unknown(),
    filename: z.string(),
    mimeType: z.string(),
  })).min(1, "É necessário ao menos um documento."),
  metadata: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab está desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    if (!isCapabilityEnabled("analysis")) {
      return NextResponse.json(
        { error: "Capacidade de análise não está habilitada.", code: "ANALYSIS_DISABLED" },
        { status: 503 }
      );
    }

    const body = await request.json();
    const parsed = analyzeEditalBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Dados inválidos.",
          code: "VALIDATION_ERROR",
        },
        { status: 400 }
      );
    }

    const input: AnalyzeEditalInput = {
      analysisId: parsed.data.analysisId,
      documents: parsed.data.documents as AnalyzeEditalInput["documents"],
      metadata: parsed.data.metadata,
      userPlan: user.subscription.plan.key,
    };

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab não configurada.", code: "AI_LAB_NO_API_KEY" },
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
