import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { getRadarAnalysisStatus } from "@/server/services/radar/radar-opportunity-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  try {
    const user = await requireCurrentUserForApi(request);
    const { id } = await params;

    const status = await getRadarAnalysisStatus({
      userId: user.id,
      analysisId: id
    });

    if (!status) {
      throw new AppError({
        message: "Análise não localizada.",
        code: "ANALYSIS_NOT_FOUND",
        statusCode: 404,
        exposeMessage: true
      });
    }

    return NextResponse.json(
      {
        success: true,
        analysisId: status.analysisId,
        analysisRunId: status.analysisRunId,
        jobId: status.jobId,
        status: status.lifecycleStatus,
        pipelineStatus: status.pipelineStatus,
        reportSource: status.reportSource,
        reportReady: status.reportReady,
        pdfAvailable: status.pdfAvailable,
        reportUrl: status.reportUrl,
        pdfUrl: status.pdfUrl,
        decision: status.decision,
        summary: status.summary,
        professionalReport: status.professionalReport,
        analysisDocumentBundle: status.analysisDocumentBundle,
        updatedAt: status.updatedAt
      },
      {
        headers: {
          "Cache-Control": "private, no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/analysis/status/[id]",
      fallbackMessage: "Falha ao consultar o status da análise."
    });
  }
}