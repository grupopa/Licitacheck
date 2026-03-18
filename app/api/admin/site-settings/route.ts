import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminUpdateSiteSettingsSchema } from "@/lib/validators";
import { requireCurrentAdminForApi } from "@/server/auth/session";
import { updateAdminSiteSettings } from "@/server/admin/admin-service";
import { handleApiRouteError } from "@/server/http/api-response";

export async function PATCH(request: Request) {
  try {
    await requireCurrentAdminForApi(request);
    const payload = adminUpdateSiteSettingsSchema.parse(await request.json());
    await updateAdminSiteSettings(payload);

    revalidatePath("/");
    revalidatePath("/pricing");
    revalidatePath("/admin");

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/site-settings",
      fallbackMessage: "Falha ao atualizar as informações comerciais."
    });
  }
}
