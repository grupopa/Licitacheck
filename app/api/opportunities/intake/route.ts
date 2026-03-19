import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { opportunityQuickIntakeSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createOpportunityQuickIntakeAnalysis } from "@/server/services/analysis-service";
import { assertUploadBatchAllowed } from "@/server/services/storage/upload-security";

function readOptionalFormValue(formData: FormData, key: string) {
  const value = formData.get(key);
  return typeof value === "string" ? value : undefined;
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const formData = await request.formData();
    const editalFiles = formData
      .getAll("editalFiles")
      .filter((value): value is File => value instanceof File);
    const termFiles = formData
      .getAll("termFiles")
      .filter((value): value is File => value instanceof File);

    if (editalFiles.length === 0 && termFiles.length === 0) {
      return NextResponse.json(
        {
          error: "Envie pelo menos o edital ou o termo de referencia para iniciar a leitura."
        },
        { status: 400 }
      );
    }

    const payload = opportunityQuickIntakeSchema.parse({
      caseName: readOptionalFormValue(formData, "caseName"),
      agency: readOptionalFormValue(formData, "agency"),
      editalNumber: readOptionalFormValue(formData, "editalNumber"),
      sessionDate: readOptionalFormValue(formData, "sessionDate"),
      notes: readOptionalFormValue(formData, "notes")
    });

    assertUploadBatchAllowed([...editalFiles, ...termFiles]);

    const analysis = await createOpportunityQuickIntakeAnalysis({
      userId: user.id,
      ...payload,
      files: [
        ...editalFiles.map((file) => ({
          bucket: "EDITAL" as const,
          file
        })),
        ...termFiles.map((file) => ({
          bucket: "TERMO_REFERENCIA" as const,
          file
        }))
      ]
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");
    revalidatePath("/opportunities");
    revalidatePath(`/opportunities/${analysis.id}`);
    revalidatePath(`/opportunities/${analysis.id}/report`);

    return NextResponse.json({ analysisId: analysis.id }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/opportunities/intake",
      fallbackMessage: "Falha ao iniciar a leitura automatica da oportunidade."
    });
  }
}
