import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdatePortalUserPermissionsSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { updateAdminPortalUserPermissions } from "@/server/admin/admin-service";
import { handleApiRouteError } from "@/server/http/api-response";

type Params = {
  params: Promise<{
    userId: string;
  }>;
};

export async function PATCH(request: Request, { params }: Params) {
  const { userId } = await params;

  try {
    const { admin } = await requireAdminPermissionForApi(request, "TEAM_MANAGE");
    const payload = adminUpdatePortalUserPermissionsSchema.parse(await request.json());
    const permissions = await updateAdminPortalUserPermissions({
      userId,
      permissions: payload.permissions
    });

    revalidatePath("/admin");
    revalidatePath("/admin/equipe");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "admin_user_permissions_updated",
      resourceType: "admin_user",
      resourceId: userId,
      metadata: {
        permissions
      }
    });

    return NextResponse.json(
      {
        ok: true,
        permissions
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
      route: "PATCH /api/admin/users/[userId]/permissions",
      fallbackMessage: "Falha ao atualizar permissões administrativas.",
      context: {
        userId
      }
    });
  }
}
