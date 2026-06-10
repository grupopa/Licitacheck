import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import {
  analyzeRecurso,
  isCapabilityEnabled,
  isEnabled,
  resolveAiLabApiKey,
  type AnalyzeRecursoInput,
} from "@/server/integrations/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/ai-lab/analyze-recurso",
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

    if (!isCapabilityEnabled("recurso")) {
      return NextResponse.json(
        { error: "Capacidade de analise de recurso nao esta habilitada.", code: "RECURSO_DISABLED" },
        { status: 503 }
      );
    }

    const body = (await request.json()) as Partial<AnalyzeRecursoInput>;

    if (!body.analysisId || !body.editalDocuments || !body.concorrenteZipBuffer) {
      return NextResponse.json(
        {
          error: "Campos obrigatorios: analysisId, editalDocuments, concorrenteZipBuffer.",
          code: "VALIDATION_ERROR",
        },
        { status: 400 }
      );
    }

    const input: AnalyzeRecursoInput = {
      analysisId: body.analysisId,
      editalDocuments: body.editalDocuments,
      concorrenteZipBuffer: body.concorrenteZipBuffer,
      concorrenteZipFilename: body.concorrenteZipFilename ?? "concorrente.zip",
      dadosEmpresa: body.dadosEmpresa,
    };

    routeLogger.info("Recurso analysis request received.", {
      userId: user.id,
      analysisId: input.analysisId,
      editalDocCount: input.editalDocuments.length,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab nao configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const result = await analyzeRecurso(input, apiKey);

    return NextResponse.json({
      success: true,
      data: result,
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/ai-lab/analyze-recurso",
      fallbackMessage: "Falha ao analisar recurso administrativo.",
    });
  }
}
