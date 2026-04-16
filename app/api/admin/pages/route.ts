import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { adminManagedPageUpdateSchema } from "@/lib/validators";
import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import {
  listManagedPagesForAdmin,
  updateManagedPage
} from "@/server/admin/managed-page-service";
import { handleApiRouteError } from "@/server/http/api-response";

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "PAGES_EDIT");
    const pages = await listManagedPagesForAdmin();

    return NextResponse.json(
      {
        pages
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
      route: "GET /api/admin/pages",
      fallbackMessage: "Falha ao carregar páginas administráveis."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "PAGES_EDIT");
    const payload = adminManagedPageUpdateSchema.parse(await request.json());
    const page = await updateManagedPage({
      pageKey: payload.pageKey,
      html: payload.html,
      isPublished: payload.isPublished,
      updatedByUserId: admin.id
    });

    revalidatePath(page.path);
    revalidatePath("/admin/pages");

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "managed_page_updated",
      resourceType: "managed_page",
      resourceId: page.key,
      metadata: {
        isPublished: page.isPublished,
        updatedAt: page.updatedAt
      }
    });

    return NextResponse.json(
      {
        ok: true,
        page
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
      route: "PATCH /api/admin/pages",
      fallbackMessage: "Falha ao salvar conteúdo HTML da página."
    });
  }
}
