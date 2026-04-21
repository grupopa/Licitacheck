import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { reextractDocument } from "@/server/services/analysis-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const routeLogger = logger.child({
    scope: "api",
    route: "POST /api/analyses/[id]/reextract",
    editalId: id,
    analysisId: id
  });

  routeLogger.info("Starting document reextraction route.", {
    editalId: id
  });

  try {
    const user = await requireCurrentUserForApi(request);
    routeLogger.info("Document reextraction route received authenticated user.", {
      editalId: id,
      userId: user.id
    });

    await reextractDocument(user.id, id);

    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_UPDATED",
      title: "Documento reextraido",
      message: "O OCR/layout foi executado novamente e uma nova versao parseada foi congelada.",
      linkUrl: `/opportunities/${id}`
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);
    revalidatePath(`/opportunities/${id}`);
    revalidatePath(`/opportunities/${id}/report`);
    revalidatePath("/opportunities");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analyses/[id]/reextract",
      fallbackMessage: "Falha ao reextrair o documento.",
      context: {
        analysisId: id
      }
    });
  }
}
