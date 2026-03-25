import { NextResponse } from "next/server";

import { analysisAssistantPromptSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  askAnalysisAssistant,
  getAnalysisAssistantHistory
} from "@/server/services/ai/analysis-assistant-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const url = new URL(request.url);
    const limitValue = Number(url.searchParams.get("limit") ?? "20");
    const limit = Number.isFinite(limitValue) ? limitValue : 20;
    const items = await getAnalysisAssistantHistory({
      userId: user.id,
      analysisId: id,
      limit
    });

    return NextResponse.json({
      items
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/analyses/[id]/assistant",
      fallbackMessage: "Falha ao carregar o historico do assistente.",
      context: {
        analysisId: id
      }
    });
  }
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = analysisAssistantPromptSchema.parse(await request.json());
    const result = await askAnalysisAssistant({
      userId: user.id,
      analysisId: id,
      question: payload.question,
      mode: payload.mode
    });

    return NextResponse.json(result);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analyses/[id]/assistant",
      fallbackMessage: "Falha ao gerar a resposta assistida para esta analise.",
      context: {
        analysisId: id
      }
    });
  }
}
