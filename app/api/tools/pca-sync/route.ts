import { NextResponse } from "next/server";
import { z } from "zod";

import { canAccessToolSuiteFeature, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { syncPcaForOrgao } from "@/server/services/catalog/pca-service";

const bodySchema = z.object({
  orgaoId: z.string().trim().min(14).max(14),
  ano: z.coerce.number().int().min(2020).max(2030).default(new Date().getFullYear()),
  sequencial: z.coerce.number().int().min(1),
});

const pcaSyncLogger = logger.child({ scope: "pca-sync" });

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    const planKey = normalizeAppPlanKey(user.subscription.plan.key);
    if (!canAccessToolSuiteFeature(planKey, "PRICING_AUTOMATION")) {
      return NextResponse.json(
        { error: "Ferramentas avançadas disponíveis apenas nos planos Pro e Enterprise." },
        { status: 403 }
      );
    }

    const body = bodySchema.parse(await request.json());

    pcaSyncLogger.info("PCA sync triggered", {
      userId: user.id,
      orgaoId: body.orgaoId,
      ano: body.ano,
      sequencial: body.sequencial,
    });

    const result = await syncPcaForOrgao(body.orgaoId, body.ano, body.sequencial);

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof z.ZodError) {
      return NextResponse.json(
        { error: "Parâmetros inválidos.", details: error.issues },
        { status: 400 }
      );
    }

    if (error instanceof AppError) {
      return NextResponse.json({ error: error.message }, { status: error.statusCode });
    }

    return handleApiRouteError({
      error,
      route: "POST /api/tools/pca-sync",
      fallbackMessage: "Erro ao sincronizar PCA.",
    });
  }
}
