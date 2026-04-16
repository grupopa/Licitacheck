import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateSiteSettingsSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { updateAdminSiteSettings } from "@/server/admin/admin-service";
import { handleApiRouteError } from "@/server/http/api-response";

export async function PATCH(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const payload = adminUpdateSiteSettingsSchema.parse(await request.json());
    await updateAdminSiteSettings(payload);

    revalidatePath("/");
    revalidatePath("/pricing");
    revalidatePath("/admin");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "site_settings_updated",
      resourceType: "site_settings",
      resourceId: "default",
      metadata: {
        aiProvider: payload.aiProvider,
        marketingHeroTitle: payload.marketingHeroTitle
      }
    });

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/site-settings",
      fallbackMessage: "Falha ao atualizar as informações comerciais."
    });
  }
}
