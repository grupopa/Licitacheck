import { NextResponse } from "next/server";

import { adminUpdateDataSubjectRequestSchema } from "@/lib/validators";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { updateAdminDataSubjectRequest } from "@/server/services/privacy/privacy-service";

export async function PATCH(
  request: Request,
  context: {
    params: Promise<{
      id: string;
    }>;
  }
) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "PRIVACY_VIEW");
    const params = await context.params;
    const payload = adminUpdateDataSubjectRequestSchema.parse(await request.json());

    const result = await updateAdminDataSubjectRequest({
      id: params.id,
      adminUserId: admin.id,
      status: payload.status,
      responseText: payload.responseText
    });

    return NextResponse.json(
      {
        ok: true,
        request: result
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
      route: "PATCH /api/admin/privacy/requests/:id",
      fallbackMessage: "Falha ao atualizar solicitacao LGPD."
    });
  }
}
