import { NextResponse } from "next/server";
import { z } from "zod";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { runTcuBatchCheck } from "@/server/services/certidoes/tcu-batch-service";
import { serverEnv } from "@/server/config/env";

const batchRequestSchema = z.object({
  cnpjs: z.array(
    z.object({
      cnpj: z.string().min(11).max(18),
      razaoSocial: z.string().nullable().optional()
    })
  ).min(1).max(50, "Máximo de 50 CNPJs por consulta")
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const body = batchRequestSchema.parse(await request.json());

    const result = await runTcuBatchCheck(body.cnpjs, {
      transparenciaApiToken: serverEnv.TRANSPARENCIA_API_TOKEN ?? null,
      concurrency: 3
    });

    return NextResponse.json({
      ...result,
      userId: user.id
    }, {
      headers: { "Cache-Control": "no-store" }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/tools/tcu-batch",
      fallbackMessage: "Falha ao consultar certidões TCU em massa."
    });
  }
}
