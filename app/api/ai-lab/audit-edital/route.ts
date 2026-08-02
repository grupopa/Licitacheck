/**
 * POST /api/ai-lab/audit-edital
 * Proxy para o AI Lab: auditoria de edital (30 regras Lei 14.133)
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import {
  auditEdital,
  isEnabled,
  resolveAiLabApiKey,
  type AuditEditalInput
} from "@/server/infra/clients/ai-lab";

const auditEditalBodySchema = z.object({
  texto: z.string().min(100, "Texto do edital muito curto.")
});

export async function POST(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);

    if (!isEnabled()) {
      return NextResponse.json(
        { error: "AI Lab esta desabilitado.", code: "AI_LAB_DISABLED" },
        { status: 503 }
      );
    }

    const parsed = auditEditalBodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados invalidos.", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab nao configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const input: AuditEditalInput = {
      texto: parsed.data.texto
    };

    const result = await auditEdital(input, apiKey);
    if (!result) {
      return NextResponse.json(
        { error: "Erro na auditoria", code: "AI_LAB_AUDIT_FAILED" },
        { status: 502 }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    const status = error instanceof Error && "statusCode" in (error as object)
      ? Number((error as { statusCode?: unknown }).statusCode) || 500
      : 500;

    const message = error instanceof Error ? error.message : "Erro interno ao auditar edital.";

    return NextResponse.json({ error: message }, { status });
  }
}
