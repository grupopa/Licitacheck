import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { getAnalysisDocumentDiagnostic } from "@/server/services/analysis-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function GET(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const diagnostic = await getAnalysisDocumentDiagnostic(user.id, id);

    return NextResponse.json({
      ok: true,
      diagnostic
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/analyses/[id]/document-diagnostic",
      fallbackMessage: "Falha ao inspecionar o documento original.",
      context: {
        analysisId: id
      }
    });
  }
}
