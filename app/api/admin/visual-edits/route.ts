import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";
import { z } from "zod";

import { recordAdminAuditLog } from "@/server/admin/admin-audit-service";
import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import {
  deleteVisualElementEdit,
  getVisualPageEdits,
  upsertVisualElementEdit
} from "@/server/admin/visual-edit-service";
import { handleApiRouteError } from "@/server/http/api-response";

const pathSchema = z.string().trim().startsWith("/").max(240);
const elementPathSchema = z.string().trim().min(1).max(1200);

const visualEditUpdateSchema = z.object({
  path: pathSchema,
  elementPath: elementPathSchema,
  text: z.string().max(2000).optional(),
  hidden: z.boolean().optional()
});

const visualEditDeleteSchema = z.object({
  path: pathSchema,
  elementPath: elementPathSchema.optional()
});

export async function GET(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "PAGES_EDIT");
    const url = new URL(request.url);
    const path = pathSchema.parse(url.searchParams.get("path") ?? "");
    const edits = await getVisualPageEdits(path);

    return NextResponse.json(
      { edits },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/admin/visual-edits",
      fallbackMessage: "Falha ao carregar edições visuais."
    });
  }
}

export async function PATCH(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "PAGES_EDIT");
    const payload = visualEditUpdateSchema.parse(await request.json());
    const edits = await upsertVisualElementEdit({
      path: payload.path,
      elementPath: payload.elementPath,
      edit: {
        text: payload.text,
        hidden: payload.hidden
      }
    });

    revalidatePath(payload.path);

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "visual_workspace_edit_updated",
      resourceType: "visual_workspace_edit",
      resourceId: `${payload.path}:${payload.elementPath}`,
      metadata: {
        path: payload.path,
        hasText: typeof payload.text === "string",
        hidden: payload.hidden ?? null
      }
    });

    return NextResponse.json(
      { ok: true, edits },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PATCH /api/admin/visual-edits",
      fallbackMessage: "Falha ao salvar edição visual."
    });
  }
}

export async function DELETE(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "PAGES_EDIT");
    const payload = visualEditDeleteSchema.parse(await request.json());
    const edits = await deleteVisualElementEdit({
      path: payload.path,
      elementPath: payload.elementPath
    });

    revalidatePath(payload.path);

    await recordAdminAuditLog({
      adminUserId: admin.id,
      action: "visual_workspace_edit_deleted",
      resourceType: "visual_workspace_edit",
      resourceId: payload.elementPath ? `${payload.path}:${payload.elementPath}` : payload.path,
      metadata: {
        path: payload.path,
        elementPath: payload.elementPath ?? null
      }
    });

    return NextResponse.json(
      { ok: true, edits },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "DELETE /api/admin/visual-edits",
      fallbackMessage: "Falha ao remover edição visual."
    });
  }
}
