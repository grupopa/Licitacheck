import { NextResponse } from "next/server";
import { z } from "zod";

import { canAccessToolSuiteFeature, normalizeAppPlanKey } from "@/lib/tool-suite-access";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";
import { searchPcaItens } from "@/server/services/catalog/pca-service";

const querySchema = z.object({
  q: z.string().trim().max(220).optional().default(""),
  orgaoId: z.string().trim().optional(),
  natureza: z.string().trim().optional(),
  status: z.enum(["planejado", "licitado", "cancelado"]).optional(),
  ano: z.coerce.number().int().min(2020).max(2030).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(30),
});

const pcaSearchLogger = logger.child({ scope: "pca-search" });

export async function GET(request: Request) {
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
    const params = querySchema.parse(Object.fromEntries(searchParams));

    pcaSearchLogger.info("PCA search", {
      userId: user.id,
      q: params.q,
      orgaoId: params.orgaoId,
    });

    const result = await searchPcaItens({
      query: params.q,
      orgaoId: params.orgaoId,
      naturezaItem: params.natureza,
      status: params.status,
      ano: params.ano,
      page: params.page,
      pageSize: params.pageSize,
    });

    return NextResponse.json(result, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/tools/pca-items",
      fallbackMessage: "Erro ao buscar itens de PCA.",
    });
  }
}
