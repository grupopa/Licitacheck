import { NextResponse } from "next/server";

import {
  chatMessagesQuerySchema,
  chatSendMessageSchema
} from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { isAppError } from "@/server/errors/app-error";
import {
  assertAiCapabilityEnabled,
  recordAiAccessAudit,
  resolveAiAuditErrorCode,
  resolveAiAuditStatusFromError
} from "@/server/services/ai/ai-access-governance-service";
import { handleChatApiRouteError } from "@/server/services/chat/chat-error-mapper";
import {
  listChatMessages,
  sendChatMessage
} from "@/server/services/chat/chat-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/infra/security/ai-throttle";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;
  let isAdmin = false;

  try {
    const user = await requireCurrentUserForApi(request);
    isAdmin = user.role === "ADMIN";
    const url = new URL(request.url);
    const query = chatMessagesQuerySchema.parse({
      sessionId: url.searchParams.get("sessionId") ?? "",
      limit: url.searchParams.get("limit") ?? undefined
    });
    const items = await listChatMessages({
      userId: user.id,
      analysisId: id,
      sessionId: query.sessionId,
      limit: query.limit
    });

    return NextResponse.json({
      items
    });
  } catch (error) {
    return handleChatApiRouteError({
      error,
      route: "GET /api/analyses/[id]/chat/messages",
      fallbackMessage: "Falha ao carregar mensagens do chat.",
      context: {
        analysisId: id
      },
      isAdmin
    });
  }
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const routeId = "POST /api/analyses/[id]/chat/messages";
  let isAdmin = false;
  let auditUserContext: { userId: string; planKey: string } | null = null;

  try {
    const user = await requireCurrentUserForApi(request);
    isAdmin = user.role === "ADMIN";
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
      capability: "CHAT",
      route: routeId,
      analysisId: id
    });
    const payload = chatSendMessageSchema.parse(await request.json().catch(() => ({})));
    const result = await sendChatMessage({
      userId: user.id,
      analysisId: id,
      sessionId: payload.sessionId,
      message: payload.message,
      mode: payload.mode
    });

    await recordAiAccessAudit({
      userId: user.id,
      planKey: user.subscription.plan.key,
      capability: "CHAT",
      route: routeId,
      status: result.meta.provider === "deterministic" ? "degraded" : "success",
      analysisId: id,
      details: {
        provider: result.meta.provider,
        model: result.meta.model ?? null,
        retrievedChunks: result.meta.retrievedChunks,
        attempts: result.meta.attempts
      }
    });

    return NextResponse.json(result);
  } catch (error) {
    if (!(isAppError(error) && error.code === "PLAN_AI_DISABLED") && auditUserContext) {
      await recordAiAccessAudit({
        userId: auditUserContext.userId,
        planKey: auditUserContext.planKey,
        capability: "CHAT",
        route: routeId,
        status: resolveAiAuditStatusFromError(error),
        analysisId: id,
        details: {
          errorCode: resolveAiAuditErrorCode(error)
        }
      });
    }

    return handleChatApiRouteError({
      error,
      route: routeId,
      fallbackMessage: "Falha ao enviar mensagem para o chat.",
      context: {
        analysisId: id
      },
      isAdmin
    });
  }
}
