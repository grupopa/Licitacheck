import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { isAppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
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

type ReportGenerationResult = {
  degraded: boolean;
  warning: string | null;
};

const FALLBACK_WARNING =
  "Geramos um relatório em modo de contingência com os dados consolidados disponíveis.";

function resolveAiWarning(errorCode: string, aiConfigured: boolean): string {
  if (errorCode === "AI_REPORT_SOURCE_REQUIRED") return FALLBACK_WARNING;
  if (aiConfigured) return "IA indisponível no momento. Tente novamente em instantes.";
  return "AI Lab não está ativo neste ambiente. Configure AI_LAB_ENABLED=true e AI_LAB_API_KEY no Railway para ativar.";
}

async function runFallbackReport(
  userId: string,
  analysisId: string,
  warning: string
): Promise<ReportGenerationResult> {
  try {
    await refreshReport(userId, analysisId, {
      aiMode: "DEFAULT",
      requireAiInsight: false,
      skipAiLab: true
    });
  } catch (fallbackError) {
    logger.warn("Degraded report fallback failed; existing report preserved.", {
      analysisId,
      error: fallbackError
    });
  }
  return { degraded: true, warning };
}

async function runReportGeneration(
  userId: string,
  analysisId: string,
  planHasAi: boolean,
  aiConfigured: boolean
): Promise<ReportGenerationResult> {
  if (!planHasAi) {
    return runFallbackReport(userId, analysisId, FALLBACK_WARNING);
  }
  try {
    await generateAiOnlyReport(userId, analysisId);
    return { degraded: false, warning: null };
  } catch (error) {
    if (
      !isAppError(error) ||
      (error.code !== "AI_REPORT_UNAVAILABLE" && error.code !== "AI_REPORT_SOURCE_REQUIRED")
    ) {
      throw error;
    }
    return runFallbackReport(userId, analysisId, resolveAiWarning(error.code, aiConfigured));
  }
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const routeId = "POST /api/analyses/[id]/generate-ai-report";
  let auditUserContext: { userId: string; planKey: string } | null = null;

  try {
    const user = await requireCurrentUserForApi(request);
    auditUserContext = { userId: user.id, planKey: user.subscription.plan.key };
    await assertAiWriteAllowed({
      userId: user.id,
      ipAddress: resolveRequestIpAddress(request)
    });

    const [analysisSummary, { degraded, warning }] = await Promise.all([
      prisma.analysis.findFirst({
        where: { id, userId: user.id },
        select: { kind: true, caseName: true }
      }),
      runReportGeneration(
        user.id,
        id,
        user.subscription.plan.aiEnabled,
        serverEnv.AI_LAB_ENABLED || serverEnv.AI_ANALYSIS_ENABLED
      )
    ]);

    const analysisPathPrefix =
      analysisSummary?.kind === "OPPORTUNITY_SCOUT" ? "/opportunities" : "/analyses";

    await createUserNotification({
      userId: user.id,
      type: "REPORT_READY",
      title: degraded ? "Relatório gerado em contingência" : "Relatório AI Lab pronto",
      message: degraded
        ? "O relatório foi gerado em modo de contingência. A IA externa estava indisponível no momento."
        : "A análise completa do edital está disponível para consulta.",
      linkUrl: `${analysisPathPrefix}/${id}/report`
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
      details: { degraded, hasWarning: Boolean(warning) }
    });

    return NextResponse.json({ ok: true, degraded, warning });
  } catch (error) {
    if (auditUserContext) {
      await recordAiAccessAudit({
        userId: auditUserContext.userId,
        planKey: auditUserContext.planKey,
        capability: "REPORT",
        route: routeId,
        status: resolveAiAuditStatusFromError(error),
        analysisId: id,
        details: { errorCode: resolveAiAuditErrorCode(error) }
      });
    }

    return handleApiRouteError({
      error,
      route: routeId,
      fallbackMessage: "Falha ao gerar relatório IA.",
      context: { analysisId: id }
    });
  }
}
