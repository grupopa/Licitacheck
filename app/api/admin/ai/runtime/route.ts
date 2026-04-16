import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateAiRuntimeSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { updateAdminAiRuntimeProvider } from "@/server/admin/admin-control-mutation-service";
import { getAdminAiRuntimeSnapshot } from "@/server/admin/admin-control-query-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const snapshot = await getAdminAiRuntimeSnapshot();

    return NextResponse.json(
      {
        ok: true,
        snapshot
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
      route: "GET /api/admin/ai/runtime",
      fallbackMessage: "Falha ao carregar configuração de IA."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const payload = adminUpdateAiRuntimeSchema.parse(await request.json());
    await updateAdminAiRuntimeProvider({
      provider: payload.provider
    });

    revalidatePath("/admin/analises-ia");
    revalidatePath("/admin/configuracoes");
    revalidatePath("/analyses");
    revalidatePath("/opportunities");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_ai_runtime_provider_updated",
      resourceType: "ai_runtime",
      resourceId: "default",
      metadata: {
        provider: payload.provider
      }
    });

    return NextResponse.json(
      {
        ok: true,
        provider: payload.provider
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
      route: "PATCH /api/admin/ai/runtime",
      fallbackMessage: "Falha ao atualizar provedor de IA."
    });
  }
}
