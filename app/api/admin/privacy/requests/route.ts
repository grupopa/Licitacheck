import { NextResponse } from "next/server";

import { adminDataSubjectRequestQuerySchema } from "@/lib/validators";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import { listAdminDataSubjectRequests } from "@/server/services/privacy/privacy-service";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "PRIVACY_VIEW");

    const { searchParams } = new URL(request.url);
    const payload = adminDataSubjectRequestQuerySchema.parse({
      page: searchParams.get("page"),
      pageSize: searchParams.get("pageSize"),
      status: searchParams.get("status") ?? undefined
    });

    const result = await listAdminDataSubjectRequests({
      page: payload.page,
      pageSize: payload.pageSize,
      status: payload.status ?? null
    });

    return NextResponse.json(
      {
        ok: true,
        result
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
      route: "GET /api/admin/privacy/requests",
      fallbackMessage: "Falha ao consultar solicitacoes LGPD."
    });
  }
}
