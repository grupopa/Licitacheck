import { NextResponse } from "next/server";

import { analysisAssistantPromptSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { isAppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  assertAiCapabilityEnabled,
  recordAiAccessAudit,
  resolveAiAuditErrorCode,
  resolveAiAuditStatusFromError
} from "@/server/services/ai/ai-access-governance-service";
import {
  askAnalysisAssistant,
  getAnalysisAssistantHistory
} from "@/server/services/ai/analysis-assistant-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/infra/security/ai-throttle";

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
  const routeId = "POST /api/analyses/[id]/assistant";
  let auditUserContext: { userId: string; planKey: string } | null = null;

  try {
    const user = await requireCurrentUserForApi(request);
    auditUserContext = {
      userId: user.id,
      planKey: user.subscription.plan.key
    };
    await assertAiWriteAllowed({
      userId: user.id,
      ipAddress: resolveRequestIpAddress(request)
    });
    await assertAiCapabilityEnabled({
      user,
      capability: "ASSISTANT",
      route: routeId,
      analysisId: id
    });
    const payload = analysisAssistantPromptSchema.parse(await request.json());
    const result = await askAnalysisAssistant({
      userId: user.id,
      analysisId: id,
      question: payload.question,
      mode: payload.mode
    });

    await recordAiAccessAudit({
      userId: user.id,
      planKey: user.subscription.plan.key,
      capability: "ASSISTANT",
      route: routeId,
      status: result.provider === "deterministic" ? "degraded" : "success",
      analysisId: id,
      details: {
        provider: result.provider,
        model: result.model ?? null
      }
    });

    return NextResponse.json(result);
  } catch (error) {
    if (!(isAppError(error) && error.code === "PLAN_AI_DISABLED") && auditUserContext) {
      await recordAiAccessAudit({
        userId: auditUserContext.userId,
        planKey: auditUserContext.planKey,
        capability: "ASSISTANT",
        route: routeId,
        status: resolveAiAuditStatusFromError(error),
        analysisId: id,
        details: {
          errorCode: resolveAiAuditErrorCode(error)
        }
      });
    }

    return handleApiRouteError({
      error,
      route: routeId,
      fallbackMessage: "Falha ao gerar a resposta assistida para esta análise.",
      context: {
        analysisId: id
      }
    });
  }
}
