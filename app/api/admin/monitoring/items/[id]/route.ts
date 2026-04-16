import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateMonitoringItemSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import {
  deleteAdminMonitoringItemById,
  updateAdminMonitoringItemById
} from "@/server/admin/admin-control-mutation-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const payload = adminUpdateMonitoringItemSchema.parse(await request.json());
    const updated = await updateAdminMonitoringItemById({
      itemId: id,
      status: payload.status,
      priority: payload.priority,
      alertChannels: payload.alertChannels
    });

    revalidatePath("/admin/monitoramento");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_monitoring_item_updated",
      resourceType: "monitoring_item",
      resourceId: id,
      metadata: {
        status: updated.status,
        priority: updated.priority,
        userId: updated.user.id
      }
    });

    return NextResponse.json(
      {
        ok: true,
        item: {
          id: updated.id,
          status: updated.status,
          priority: updated.priority,
          alertChannels: updated.alertChannels,
          updatedAt: updated.updatedAt.toISOString()
        }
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
      route: "PATCH /api/admin/monitoring/items/[id]",
      fallbackMessage: "Falha ao atualizar item de monitoramento.",
      context: {
        monitoringItemId: id
      }
    });
  }
}

export async function DELETE(request: Request, { params }: Params) {
  const { id } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const removed = await deleteAdminMonitoringItemById({
      itemId: id
    });

    revalidatePath("/admin/monitoramento");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_monitoring_item_deleted",
      resourceType: "monitoring_item",
      resourceId: id,
      metadata: {
        userId: removed.userId
      }
    });

    return NextResponse.json(
      {
        ok: true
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
      route: "DELETE /api/admin/monitoring/items/[id]",
      fallbackMessage: "Falha ao remover item de monitoramento.",
      context: {
        monitoringItemId: id
      }
    });
  }
}
