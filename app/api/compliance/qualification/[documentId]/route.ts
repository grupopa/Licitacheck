import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { qualificationDocumentUpdateSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { updateQualificationDocumentOperationalData } from "@/server/services/compliance/qualification-center-service";

type Params = {
  params: Promise<{
    documentId: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { documentId } = await params;

  try {
    const user = await requireCurrentUserForApi(request);
    const payload = qualificationDocumentUpdateSchema.parse(await request.json());
    const issueDate =
      payload.issueDate === undefined
        ? undefined
        : payload.issueDate
          ? new Date(payload.issueDate)
          : null;
    const expiryDate =
      payload.expiryDate === undefined
        ? undefined
        : payload.expiryDate
          ? new Date(payload.expiryDate)
          : null;
    const updated = await updateQualificationDocumentOperationalData({
      userId: user.id,
      documentId,
      validationStatus: payload.validationStatus,
      internalNote:
        payload.internalNote === undefined
          ? undefined
          : payload.internalNote.trim().length > 0
            ? payload.internalNote.trim()
            : null,
      issueDate,
      expiryDate
    });

    revalidatePath("/ferramentas/habilitacao");
    revalidatePath("/analyses");
    revalidatePath("/opportunities");
    revalidatePath("/dashboard");
    revalidatePath("/onboarding");

    return NextResponse.json({
      ok: true,
      document: updated
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/compliance/qualification/[documentId]",
      fallbackMessage: "Falha ao atualizar metadados do documento de habilitacao.",
      context: {
        documentId
      }
    });
  }
}
