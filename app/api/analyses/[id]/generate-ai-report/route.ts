import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { isAppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  assertAiCapabilityEnabled,
  recordAiAccessAudit,
  resolveAiAuditErrorCode,
  resolveAiAuditStatusFromError
} from "@/server/services/ai/ai-access-governance-service";
import { logger } from "@/server/logging/logger";
import { generateAiOnlyReport, refreshReport } from "@/server/services/analysis-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/security/ai-throttle";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

function resolveAiDegradedWarning(error: unknown, aiConfigured: boolean): string {
  if (isAppError(error) && error.code === "AI_REPORT_SOURCE_REQUIRED") {
    return "Geramos um relatório em modo de contingência com os dados consolidados disponíveis.";
  }

  if (!aiConfigured) {
    return "AI Lab não está ativo neste ambiente. Configure AI_LAB_ENABLED=true e AI_LAB_API_KEY no Railway para ativar.";
  }

  const technicalReason = isAppError(error) ? error.message?.trim() : "";
  const normalizedReason = technicalReason.toLowerCase();

  if (!normalizedReason) {
    return "IA indisponível no momento. Tente novamente em instantes.";
  }

  if (normalizedReason.includes("nenhum provedor de ia disponivel")) {
    return "IA indisponível no momento. Motivo provável: nenhum provedor de IA configurado para este ambiente.";
  }

  if (
    normalizedReason.includes("api_key") ||
    normalizedReason.includes("chave") ||
    normalizedReason.includes("sem permissao")
  ) {
    return "IA indisponível no momento. Motivo provável: credenciais do provedor de IA ausentes, inválidas ou sem permissão.";
  }

  if (normalizedReason.includes("limite") || normalizedReason.includes("429")) {
    return "IA indisponível no momento. Motivo provável: limite de uso do provedor atingido.";
  }

  if (normalizedReason.includes("timeout") || normalizedReason.includes("tempo limite")) {
    return "IA indisponível no momento. Motivo provável: tempo limite excedido no provedor de IA.";
  }

  if (normalizedReason.includes("documento") || normalizedReason.includes("storage")) {
    return "IA indisponível no momento. Motivo provável: falha ao acessar os documentos oficiais para análise.";
  }

  return `IA indisponível no momento. Motivo provável: ${technicalReason}`;
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const routeId = "POST /api/analyses/[id]/generate-ai-report";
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
      capability: "REPORT",
      route: routeId,
      analysisId: id
    });
    const analysisSummary = await prisma.analysis.findFirst({
      where: {
        id,
        userId: user.id
      },
      select: {
        kind: true,
        caseName: true
      }
    });

    const aiConfigured = serverEnv.AI_LAB_ENABLED || serverEnv.AI_ANALYSIS_ENABLED;

    let degraded = false;
    let warning: string | null = null;
    try {
      await generateAiOnlyReport(user.id, id);
    } catch (error) {
      if (
        isAppError(error) &&
        (error.code === "AI_REPORT_UNAVAILABLE" || error.code === "AI_REPORT_SOURCE_REQUIRED")
      ) {
        try {
          await refreshReport(user.id, id, {
            aiMode: "DEFAULT",
            requireAiInsight: false,
            skipAiLab: true
          });
        } catch (fallbackError) {
          // Do not re-throw: existing report (if any) remains visible and the user
          // gets a clear degraded message rather than an opaque 500.
          logger.warn("Degraded report fallback failed; existing report preserved.", {
            analysisId: id,
            error: fallbackError
          });
        }
        degraded = true;
        warning = resolveAiDegradedWarning(error, aiConfigured);
      } else {
        throw error;
      }
    }
    const analysisPathPrefix =
      analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "/opportunities" : "/analyses";
    const reportSuffix = analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "" : "/report";

    await createUserNotification({
      userId: user.id,
      type: "REPORT_READY",
      title: degraded ? "Relatório gerado em contingência" : "Relatório AI Lab pronto",
      message: degraded
        ? "O relatório foi gerado em modo de contingência. A IA externa estava indisponível no momento."
        : "A análise completa do edital está disponível para consulta.",
      linkUrl: `${analysisPathPrefix}/${id}${reportSuffix}`
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);
    revalidatePath("/opportunities");

    await recordAiAccessAudit({
      userId: user.id,
      planKey: user.subscription.plan.key,
      capability: "REPORT",
      route: routeId,
      status: degraded ? "degraded" : "success",
      analysisId: id,
      details: {
        degraded,
        hasWarning: Boolean(warning)
      }
    });

    return NextResponse.json({ ok: true, degraded, warning });
  } catch (error) {
    if (!(isAppError(error) && error.code === "PLAN_AI_DISABLED") && auditUserContext) {
      await recordAiAccessAudit({
        userId: auditUserContext.userId,
        planKey: auditUserContext.planKey,
        capability: "REPORT",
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
      fallbackMessage: "Falha ao gerar relatório IA.",
      context: {
        analysisId: id
      }
    });
  }
}
