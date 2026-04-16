import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminRunMonitoringItemSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { runAdminMonitoringItemById } from "@/server/admin/admin-control-mutation-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const payload = adminRunMonitoringItemSchema.parse(await request.json().catch(() => ({})));
    const result = await runAdminMonitoringItemById({
      itemId: id,
      maxEvents: payload.maxEvents
    });

    revalidatePath("/admin/monitoramento");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_monitoring_item_run_now",
      resourceType: "monitoring_item",
      resourceId: id,
      metadata: {
        userId: result.item.userId,
        maxEvents: payload.maxEvents ?? null
      }
    });

    return NextResponse.json(
      {
        ok: true,
        result: result.result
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
      route: "POST /api/admin/monitoring/items/[id]/run",
      fallbackMessage: "Falha ao executar item de monitoramento.",
      context: {
        monitoringItemId: id
      }
    });
  }
}
