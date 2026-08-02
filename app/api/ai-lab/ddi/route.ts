/**
 * POST /api/ai-lab/ddi
 * Proxy para o AI Lab: Due Diligence de Integridade
 */

import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import {
  dueDiligence,
  isEnabled,
  resolveAiLabApiKey,
  type DueDiligenceInput
} from "@/server/infra/clients/ai-lab";

const ddiBodySchema = z.object({
  cnpj: z.string().min(14, "CNPJ e obrigatorio."),
  dados_receita: z.unknown().optional(),
  ceis: z.unknown().optional(),
  cnep: z.unknown().optional()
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

    const parsed = ddiBodySchema.safeParse(await request.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Dados invalidos.", code: "VALIDATION_ERROR" },
        { status: 400 }
      );
    }

    const cnpjLimpo = parsed.data.cnpj.replace(/\D/g, "");
    if (cnpjLimpo.length !== 14) {
      return NextResponse.json({ error: "CNPJ invalido." }, { status: 400 });
    }

    const apiKey = await resolveAiLabApiKey({});
    if (!apiKey) {
      return NextResponse.json(
        { error: "Chave de API do AI Lab nao configurada.", code: "AI_LAB_NO_API_KEY" },
        { status: 503 }
      );
    }

    const input: DueDiligenceInput = {
      cnpj: cnpjLimpo,
      dados_receita: parsed.data.dados_receita,
      ceis: parsed.data.ceis,
      cnep: parsed.data.cnep
    };

    const result = await dueDiligence(input, apiKey);
    if (!result) {
      return NextResponse.json(
        { error: "Erro na Due Diligence", code: "AI_LAB_DDI_FAILED" },
        { status: 502 }
      );
    }

    return NextResponse.json(result);
  } catch (error) {
    const status = error instanceof Error && "statusCode" in (error as object)
      ? Number((error as { statusCode?: unknown }).statusCode) || 500
      : 500;

    const message = error instanceof Error ? error.message : "Erro interno na Due Diligence.";

    return NextResponse.json({ error: message }, { status });
  }
}
