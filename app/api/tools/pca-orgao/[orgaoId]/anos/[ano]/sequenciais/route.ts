import { NextResponse } from "next/server";
import { z } from "zod";

import { canAccessToolSuiteFeature, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { listPcaSequenciais } from "@/server/services/catalog/pca-service";

const querySchema = z.object({
  orgaoId: z.string().trim().min(14).max(14),
  ano: z.coerce.number().int().min(2020).max(2030),
});

const seqLogger = logger.child({ scope: "pca-sequenciais" });

export async function GET(
  request: Request,
  { params }: { params: Promise<{ orgaoId: string }> }
) {
  try {
    const user = await requireCurrentUserForApi(request);

    const planKey = normalizeAppPlanKey(user.subscription.plan.key);
    if (!canAccessToolSuiteFeature(planKey, "PRICING_AUTOMATION")) {
      return NextResponse.json(
        { error: "Ferramentas avançadas disponíveis apenas nos planos Pro e Enterprise." },
        { status: 403 }
      );
    }

    const { searchParams } = new URL(request.url);
    const { orgaoId } = await params;
    const ano = Number(searchParams.get("ano") ?? new Date().getFullYear());
    const parsed = querySchema.parse({ orgaoId, ano });

    seqLogger.info("List PCA sequenciais", {
      userId: user.id,
      orgaoId: parsed.orgaoId,
      ano: parsed.ano,
    });

    const sequenciais = await listPcaSequenciais(parsed.orgaoId, parsed.ano);

    return NextResponse.json({ sequenciais }, {
      headers: { "Cache-Control": "public, max-age=300" },
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/tools/pca-orgao/[orgaoId]/anos/[ano]/sequenciais",
      fallbackMessage: "Erro ao buscar sequenciais do PCA.",
    });
  }
}
