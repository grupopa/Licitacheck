import type { Prisma } from "@prisma/client";

import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { AppError, isAppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";

type AiCapability = "REPORT" | "ASSISTANT" | "CHAT";
type AiAuditStatus = "blocked" | "throttled" | "success" | "degraded" | "failed";

type AiUserContext = {
  id: string;
  subscription: {
    plan: {
      key: string;
      aiEnabled: boolean;
    };
  };
};

type AiAuditPrimitive = string | number | boolean | null;

function buildPlanBlockedMessage(capability: AiCapability) {
  if (capability === "REPORT") {
    return "Seu plano atual não inclui análise com IA. Faça upgrade para o plano Profissional ou Empresa.";
  }

  return "Seu plano atual não inclui assistente de IA. Faça upgrade para o plano Profissional ou Empresa.";
}

function buildAction(status: AiAuditStatus) {
  if (status === "blocked") {
    return "ai_denied_plan";
  }

  if (status === "throttled") {
    return "ai_throttled";
  }

  if (status === "degraded") {
    return "ai_completed_degraded";
  }

  if (status === "failed") {
    return "ai_completed_failed";
  }

  return "ai_completed_success";
}

function sanitizeDetails(
  details?: Record<string, AiAuditPrimitive>
): Record<string, AiAuditPrimitive> | undefined {
  if (!details) {
    return undefined;
  }

  const entries = Object.entries(details).slice(0, 16);
  if (entries.length === 0) {
    return undefined;
  }

  return Object.fromEntries(entries);
}

export function resolveAiAuditErrorCode(error: unknown) {
  if (isAppError(error)) {
    return error.code;
  }

  if (!error || typeof error !== "object") {
    return "UNKNOWN_ERROR";
  }

  const maybeCode = (error as { code?: unknown }).code;
  if (typeof maybeCode === "string" && maybeCode.trim()) {
    return maybeCode.slice(0, 120);
  }

  return "UNKNOWN_ERROR";
}

export function resolveAiAuditStatusFromError(error: unknown): AiAuditStatus {
  if (isAppError(error) && error.code === "AI_RATE_LIMITED") {
    return "throttled";
  }

  return "failed";
}

export async function recordAiAccessAudit(input: {
  userId: string;
  planKey: string;
  capability: AiCapability;
  route: string;
  status: AiAuditStatus;
  analysisId?: string | null;
  details?: Record<string, AiAuditPrimitive>;
}) {
  try {
    await recordAdminAuditLog({
      adminUserId: null,
      action: buildAction(input.status),
      resourceType: "ai_access",
      resourceId: input.userId,
      metadata: {
        userId: input.userId,
        planKey: input.planKey,
        capability: input.capability,
        route: input.route,
        status: input.status,
        analysisId: input.analysisId ?? null,
        details: sanitizeDetails(input.details) ?? null
      } satisfies Prisma.InputJsonObject
    });
  } catch (error) {
    logger.warn("AI access governance logging failed", { error: String(error) });
  }
}

export async function assertAiCapabilityEnabled(input: {
  user: AiUserContext;
  capability: AiCapability;
  route: string;
  analysisId?: string | null;
}) {
  if (input.user.subscription.plan.aiEnabled) {
    return;
  }

  await recordAiAccessAudit({
    userId: input.user.id,
    planKey: input.user.subscription.plan.key,
    capability: input.capability,
    route: input.route,
    status: "blocked",
    analysisId: input.analysisId ?? null
  });

  throw new AppError({
    message: buildPlanBlockedMessage(input.capability),
    code: "PLAN_AI_DISABLED",
    statusCode: 403,
    exposeMessage: true,
    details: {
      planKey: input.user.subscription.plan.key
    }
  });
}
