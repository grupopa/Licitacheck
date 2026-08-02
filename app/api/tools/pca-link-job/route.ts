import { NextResponse } from "next/server";
import { z } from "zod";

import { canAccessToolSuiteFeature, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { linkPcaItemsToOpportunities } from "@/server/services/catalog/pca-service";

const bodySchema = z.object({
  orgaoId: z.string().trim().min(14).max(14),
  ano: z.coerce.number().int().min(2020).max(2030).default(new Date().getFullYear()),
  similarityThreshold: z.coerce.number().min(0.1).max(1.0).optional(),
  dryRun: z.boolean().optional().default(false),
});

const linkLogger = logger.child({ scope: "pca-link" });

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

    linkLogger.info("PCA link job triggered", {
      userId: user.id,
      orgaoId: body.orgaoId,
      ano: body.ano,
      dryRun: body.dryRun,
    });

    const result = await linkPcaItemsToOpportunities(
      body.orgaoId,
      body.ano,
      {
        similarityThreshold: body.similarityThreshold,
        dryRun: body.dryRun,
      }
    );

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
      route: "POST /api/tools/pca-link-job",
      fallbackMessage: "Erro ao executar link de PCA.",
    });
  }
}
