/**
 * GET /api/radar/org-gastos?cnpj=XXX&ano=2024
 *
 * Detalhe de despesas de um órgão num ano específico via AI Lab.
 * Cache: 6h no AI Lab.
 */

import { NextRequest, NextResponse } from "next/server";
import { getOrgaoGastos } from "@/server/infra/clients/ai-lab";
import { handleApiRouteError } from "@/server/http/api-response";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { logger } from "@/server/infra/logging/logger";

const routeLogger = logger.child({ scope: "org-gastos" });

export async function GET(request: NextRequest) {
  await requireCurrentUserForApi(request);

  const cnpj = request.nextUrl.searchParams.get("cnpj") ?? "";
  const ano = request.nextUrl.searchParams.get("ano");
  const limpo = cnpj.replace(/\D/g, "");

  if (limpo.length !== 14) {
    return NextResponse.json(
      { error: "CNPJ inválido. Use ?cnpj=00000000000000" },
      { status: 400 }
    );
  }

  if (ano && !/^\d{4}$/.test(ano)) {
    return NextResponse.json(
      { error: "Ano inválido. Use ?ano=2024 (4 dígitos)." },
      { status: 400 }
    );
  }

  try {
    const gastos = await getOrgaoGastos(limpo, ano ? parseInt(ano, 10) : undefined);
    return NextResponse.json(gastos);
  } catch (error) {
    routeLogger.error("Erro ao buscar gastos do órgão", { error });
    return handleApiRouteError({
      error,
      route: "org-gastos",
      fallbackMessage: "Erro ao buscar gastos do órgão.",
      context: { cnpj: limpo },
    });
  }
}
