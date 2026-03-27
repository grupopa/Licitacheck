import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import { handleChatApiRouteError } from "@/server/services/chat/chat-error-mapper";
import { sanitizeChatDocumentName } from "@/server/services/chat/chat-security";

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
    const detail = await getAnalysisDetail(user.id, id);

    if (!detail) {
      return NextResponse.json(
        {
          error: "Analise nao encontrada."
        },
        {
          status: 404
        }
      );
    }

    return NextResponse.json({
      analysis: {
        id: detail.id,
        kind: detail.kind,
        caseName: detail.caseName,
        agency: detail.agency,
        editalNumber: detail.editalNumber,
        sessionDate: detail.sessionDate.toISOString(),
        status: detail.status,
        overallRisk: detail.overallRisk
      },
      uploadedDocuments: detail.uploadedDocuments.map((document) => ({
        id: document.id,
        originalName: sanitizeChatDocumentName(document.originalName),
        bucket: document.bucket,
        extractionStatus: document.extractionStatus,
        unreadable: document.unreadable,
        uploadedAt: document.uploadedAt.toISOString(),
        fileSizeBytes: document.fileSizeBytes
      }))
    });
  } catch (error) {
    return handleChatApiRouteError({
      error,
      route: "GET /api/analyses/[id]/chat/context",
      fallbackMessage: "Falha ao carregar contexto do chat.",
      context: {
        analysisId: id
      },
      isAdmin
    });
  }
}
