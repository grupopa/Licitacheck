import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminInternalContentUpdateSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import {
  getInternalContent,
  updateInternalContent
} from "@/server/admin/internal-content-service";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "PAGES_EDIT");
    const content = await getInternalContent();

    return NextResponse.json(
      { content },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/internal-content",
      fallbackMessage: "Falha ao carregar conteúdo interno."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "PAGES_EDIT");
    const payload = adminInternalContentUpdateSchema.parse(await request.json());
    const content = await updateInternalContent(payload);

    revalidatePath("/admin/pages");
    revalidatePath("/onboarding");
    revalidatePath("/dashboard");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "internal_content_updated",
      resourceType: "internal_content",
      resourceId: "workspace",
      metadata: {
        updatedAt: new Date().toISOString()
      }
    });

    return NextResponse.json(
      {
        ok: true,
        content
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
      route: "PATCH /api/admin/internal-content",
      fallbackMessage: "Falha ao salvar conteúdo interno."
    });
  }
}
