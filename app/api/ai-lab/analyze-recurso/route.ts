import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import {
  analyzeRecurso,
  isCapabilityEnabled,
  isEnabled,
  resolveAiLabApiKey,
  type AnalyzeRecursoInput,
} from "@/server/infra/clients/ai-lab";

const routeLogger = logger.child({
  scope: "api",
  route: "POST /api/ai-lab/analyze-recurso",
});

const analyzeRecursoBodySchema = z.object({
  analysisId: z.string().min(1, "Campo 'analysisId' é obrigatório."),
  editalDocuments: z.array(z.unknown()).min(1, "É necessário ao menos um documento de edital."),
  concorrenteZipBuffer: z.unknown().refine((v) => v != null, "Campo 'concorrenteZipBuffer' é obrigatório."),
  concorrenteZipFilename: z.string().optional(),
  dadosEmpresa: z.record(z.string(), z.unknown()).optional(),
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

    if (!isCapabilityEnabled("recurso")) {
      return NextResponse.json(
        { error: "Capacidade de análise de recurso não está habilitada.", code: "RECURSO_DISABLED" },
        { status: 503 }
      );
    }

    const body = await request.json();
    const parsed = analyzeRecursoBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.error.issues[0]?.message ?? "Dados inválidos.",
          code: "VALIDATION_ERROR",
        },
        { status: 400 }
      );
    }

    const input: AnalyzeRecursoInput = {
      analysisId: parsed.data.analysisId,
      editalDocuments: parsed.data.editalDocuments as AnalyzeRecursoInput["editalDocuments"],
      concorrenteZipBuffer: parsed.data.concorrenteZipBuffer as AnalyzeRecursoInput["concorrenteZipBuffer"],
      concorrenteZipFilename: parsed.data.concorrenteZipFilename ?? "concorrente.zip",
      dadosEmpresa: parsed.data.dadosEmpresa as AnalyzeRecursoInput["dadosEmpresa"],
    };

    routeLogger.info("Recurso analysis request received.", {
      userId: user.id,
      analysisId: input.analysisId,
      editalDocCount: input.editalDocuments.length,
    });

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab não configurada.", code: "AI_LAB_NO_API_KEY" },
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
