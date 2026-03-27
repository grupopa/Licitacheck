import { NextResponse } from "next/server";

import { adminUpdatePrivacyIncidentSchema } from "@/lib/validators";
import { requireCurrentAdminForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { updatePrivacyIncident } from "@/server/services/privacy/privacy-service";

export async function PATCH(
  request: Request,
  context: {
    params: Promise<{
      id: string;
    }>;
  }
) {
  try {
    const adminUser = await requireCurrentAdminForApi(request);
    const params = await context.params;
    const payload = adminUpdatePrivacyIncidentSchema.parse(await request.json());

    const updated = await updatePrivacyIncident({
      incidentId: params.id,
      adminUserId: adminUser.id,
      status: payload.status,
      description: payload.description
    });

    return NextResponse.json(
      {
        ok: true,
        incident: updated
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/privacy/incidents/:id",
      fallbackMessage: "Falha ao atualizar incidente de privacidade."
    });
  }
}
