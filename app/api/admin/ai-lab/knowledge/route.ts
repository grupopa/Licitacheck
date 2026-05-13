import { NextResponse } from "next/server";

import { requireAdminPermissionForApi } from "@/server/admin/admin-permission-service";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  resolveAiLabServerApiKey,
  uploadAiLabDocument
} from "@/server/services/ai/ai-lab-client";

export async function POST(request: Request) {
  try {
    await requireAdminPermissionForApi(request, "DASHBOARD_VIEW");

    const apiKey = resolveAiLabServerApiKey();
    if (!apiKey) {
      return NextResponse.json({ ok: false, error: "AI_LAB_API_KEY/AI_LAB_ADMIN_KEY não configurada." }, { status: 503 });
    }

    const formData = await request.formData();
    const file = formData.get("document");

    if (!file || !(file instanceof File)) {
      return NextResponse.json({ ok: false, error: "Nenhum arquivo enviado." }, { status: 400 });
    }

    const buffer = Buffer.from(await file.arrayBuffer());
    const result = await uploadAiLabDocument({
      apiKey,
      buffer,
      filename: file.name,
      mimeType: file.type || "application/octet-stream",
    });

    if (!result.ok) {
      return NextResponse.json({ ok: false, error: result.error }, { status: 502 });
    }

    return NextResponse.json({ ok: true });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/admin/ai-lab/knowledge",
      fallbackMessage: "Falha ao fazer upload para a base jurídica.",
    });
  }
}
