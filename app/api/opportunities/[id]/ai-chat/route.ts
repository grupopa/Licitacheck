import { NextResponse } from "next/server";

import { pipelineAiChatSchema } from "@/lib/validators";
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
  askPipelineChat,
  generatePipelineSummary,
  generateRiskAlerts,
  generateSmartActions,
  interpretSmartSearchQuery
} from "@/server/services/ai/pipeline-chat-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/infra/security/ai-throttle";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

const routeName = "POST /api/opportunities/[id]/ai-chat";

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    await requireCurrentUserForApi(request);
    const url = new URL(request.url);
    const action = url.searchParams.get("action");

    if (action === "summary") {
      const result = await generatePipelineSummary(id);
      return NextResponse.json(result);
    }

    if (action === "actions") {
      const actions = await generateSmartActions(id);
      return NextResponse.json({ actions });
    }

    if (action === "risk-alerts") {
      const alerts = await generateRiskAlerts(id);
      return NextResponse.json({ alerts });
    }

    if (action === "smart-search") {
      const query = url.searchParams.get("query") ?? "";
      const filters = await interpretSmartSearchQuery(query);
      return NextResponse.json({ filters });
    }

    return NextResponse.json(
      { error: "Ação inválida. Use ?action=summary, ?action=actions, ?action=risk-alerts ou ?action=smart-search." },
      { status: 400 }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: `GET /api/opportunities/[id]/ai-chat`,
      fallbackMessage: "Falha ao processar a solicitação.",
      context: { analysisId: id }
    });
  }
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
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
      route: routeName,
      analysisId: id
    });

    const payload = pipelineAiChatSchema.parse(await request.json());

    const result = await askPipelineChat({
      analysisId: id,
      userId: user.id,
      message: payload.message,
      history: payload.history
    });

    await recordAiAccessAudit({
      userId: user.id,
      planKey: user.subscription.plan.key,
      capability: "ASSISTANT",
      route: routeName,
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
        route: routeName,
        status: resolveAiAuditStatusFromError(error),
        analysisId: id,
        details: {
          errorCode: resolveAiAuditErrorCode(error)
        }
      });
    }

    return handleApiRouteError({
      error,
      route: routeName,
      fallbackMessage: "Falha ao gerar resposta do consultor inteligente.",
      context: { analysisId: id }
    });
  }
}
