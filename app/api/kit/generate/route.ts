import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { generateParticipationKit } from "@/server/services/kit/kit-generator";

const bodySchema = z.object({
  opportunityId: z.string().min(1, "opportunityId é obrigatório."),
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = bodySchema.parse(await request.json());

    const result = await generateParticipationKit({
      oportunidadeId: body.opportunityId,
      usuarioId: user.id,
      incluirDocumentos: true,
    });

    if (!result.sucesso || !result.buffer) {
      return NextResponse.json(
        { ok: false, error: result.erro ?? "Falha ao gerar kit.", checklist: result.checklist, avisos: result.avisos },
        { status: 409 }
      );
    }

    return new NextResponse(new Uint8Array(result.buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename="${result.fileName ?? "kit.zip"}"`,
        "X-Kit-Id": result.kitId ?? "",
      },
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/kit/generate",
      fallbackMessage: "Falha ao gerar kit de participação.",
    });
  }
}
