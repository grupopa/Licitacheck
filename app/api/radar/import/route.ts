import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { radarImportSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { importRadarOpportunity } from "@/server/services/radar/radar-opportunity-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = radarImportSchema.parse(await request.json());
    const result = await importRadarOpportunity({
      userId: user.id,
      numeroControlePncp: payload.numeroControlePncp,
      notes: payload.notes
    });

    await createUserNotification({
      userId: user.id,
      type: "RADAR_IMPORTED",
      title: "Importacao do Radar",
      message:
        result.asyncProcessing
          ? "Licitacao adicionada às Minhas Licitações. Documentos e leitura automatica seguem em segundo plano."
          : result.warnings.length > 0
          ? `Importacao concluida com ${result.importedFiles} arquivo(s) e ${result.warnings.length} alerta(s).`
          : `Importacao concluida com ${result.importedFiles} arquivo(s) processado(s).`,
      linkUrl: `/opportunities/${result.analysisId}`
    });

    revalidatePath("/dashboard");
    revalidatePath("/analyses");

    return NextResponse.json(result, {
      status: 201
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/radar/import",
      fallbackMessage: "Falha ao importar licitação para análise."
    });
  }
}
