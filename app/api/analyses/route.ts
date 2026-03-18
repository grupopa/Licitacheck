import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { newAnalysisSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createAnalysis } from "@/server/services/analysis-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = newAnalysisSchema.parse(await request.json());
    const analysis = await createAnalysis(user.id, payload);

    revalidatePath("/dashboard");
    revalidatePath("/reports");

    return NextResponse.json({ analysisId: analysis.id }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/analyses",
      fallbackMessage: "Falha ao criar a análise."
    });
  }
}
