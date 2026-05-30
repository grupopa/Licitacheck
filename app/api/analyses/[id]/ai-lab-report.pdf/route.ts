import { NextResponse } from "next/server";

import { readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  downloadAiLabEditalReportPdf,
  getOrProvisionAiLabKey,
} from "@/server/services/ai/ai-lab-client";
import { getAnalysisDetail, refreshReport } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const routeId = "GET /api/analyses/[id]/ai-lab-report.pdf";

  try {
    const { id } = await params;
    const user = await requireCurrentUserForApi(request);
    let analysis = await getAnalysisDetail(user.id, id);

    if (!analysis) {
      throw new AppError({
        message: "Análise não localizada.",
        code: "ANALYSIS_NOT_FOUND",
        statusCode: 404,
        exposeMessage: true,
      });
    }

    const latestReport = analysis.generatedReports[0];
    let aiInsight = latestReport?.contentSnapshot
      ? readAiInsightFromSnapshot(latestReport.contentSnapshot)
      : null;

    const hasFinalAiLabReport = Boolean(
      aiInsight?.aiLabAnalysisRunId ||
      aiInsight?.aiLabPdfAvailable ||
      aiInsight?.aiLabProfessionalReport
    );

    if (!hasFinalAiLabReport) {
      await refreshReport(user.id, id, {
        aiMode: "AI_ONLY",
        requireAiInsight: false,
        aiLabResponseSource: "pdf-route-reconciliation"
      }).catch(() => null);

      analysis = await getAnalysisDetail(user.id, id);
      aiInsight = analysis?.generatedReports[0]?.contentSnapshot
        ? readAiInsightFromSnapshot(analysis.generatedReports[0].contentSnapshot)
        : null;
    }

    if (!aiInsight) {
      throw new AppError({
        message: "Relatório final ainda não disponível.",
        code: "AI_REPORT_NOT_FOUND",
        statusCode: 409,
        exposeMessage: true,
      });
    }

    if (!aiInsight.aiLabAnalysisRunId && !aiInsight.aiLabProfessionalReport) {
      throw new AppError({
        message: "Relatório final ainda não disponível.",
        code: "AI_REPORT_NOT_READY",
        statusCode: 409,
        exposeMessage: true,
      });
    }

    const aiLabKey = await getOrProvisionAiLabKey({
      userId: user.id,
      userName: user.name,
      userEmail: user.email,
      plan: user.subscription.plan.key,
      currentKey: user.aiLabApiKey ?? null,
    });

    if (!aiLabKey) {
      throw new AppError({
        message: "Serviço de PDF do AI LAB indisponível para sua conta.",
        code: "AI_LAB_KEY_UNAVAILABLE",
        statusCode: 503,
        exposeMessage: true,
      });
    }

    const pdf = await downloadAiLabEditalReportPdf({
      apiKey: aiLabKey,
      analysisId: id,
      analysisRunId: aiInsight.aiLabAnalysisRunId ?? null,
      professionalReport: aiInsight.aiLabProfessionalReport ?? null,
      documentSelection: aiInsight.aiLabDocumentSelection ?? null,
      rawResponse: aiInsight.aiLabRawResponse ?? null,
    });

    if (!pdf) {
      throw new AppError({
        message: "Relatório final ainda não disponível.",
        code: "AI_LAB_PDF_UNAVAILABLE",
        statusCode: 409,
        exposeMessage: true,
      });
    }

    const content = pdf.content.buffer.slice(
      pdf.content.byteOffset,
      pdf.content.byteOffset + pdf.content.byteLength
    ) as ArrayBuffer;

    return new NextResponse(content, {
      status: 200,
      headers: {
        "Content-Type": "application/pdf",
        "Content-Disposition": `attachment; filename=\"${pdf.filename}\"`,
        "Cache-Control": "private, no-store",
      },
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: routeId,
      fallbackMessage: "Falha ao baixar o relatório PDF do AI LAB.",
    });
  }
}
