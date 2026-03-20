import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { radarImportSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { importRadarOpportunity } from "@/server/services/radar/radar-opportunity-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = radarImportSchema.parse(await request.json());
    const result = await importRadarOpportunity({
      userId: user.id,
      numeroControlePncp: payload.numeroControlePncp,
      notes: payload.notes
    });

    revalidatePath("/dashboard");
    revalidatePath("/reports");

    return NextResponse.json(result, {
      status: 201
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/radar/import",
      fallbackMessage: "Falha ao importar oportunidade para análise."
    });
  }
}
