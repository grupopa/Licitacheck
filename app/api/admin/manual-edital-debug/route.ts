import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { isAppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { processManualEditalDebug } from "@/server/services/manual-edital-debug/service";
import { assertUploadBufferAllowed } from "@/server/services/storage/upload-security";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const { admin } = await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");
    const formData = await request.formData();
    const file = formData.get("file");
    const title = typeof formData.get("title") === "string" ? String(formData.get("title")) : "";
    const persist = formData.get("persist") === "true";
    const mode = typeof formData.get("mode") === "string" ? String(formData.get("mode")) : "full";

    if (!(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Arquivo PDF obrigatório." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    assertUploadBufferAllowed(file.name, file.type || "application/pdf", buffer);

    const result = await processManualEditalDebug({
      adminUserId: admin.id,
      filename: file.name,
      title,
      buffer,
      persist,
      mode: mode === "extraction" || mode === "analysis" || mode === "ui" ? mode : "full"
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
    if (isAppError(error)) {
      return NextResponse.json(
        {
          error: error.exposeMessage ? error.message : "Falha ao executar inspeção manual do edital.",
          code: error.code,
          details: error.details ?? error.message
        },
        { status: error.statusCode }
      );
    }

    return handleApiRouteError({
      error,
      route: "POST /api/admin/manual-edital-debug",
      fallbackMessage: "Falha ao executar inspeção manual do edital."
    });
  }
}
