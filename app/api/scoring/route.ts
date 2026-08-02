import { NextResponse } from "next/server";
import { z } from "zod";

import { getCurrentUserFromRequest } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { scoringFacade } from "@/server/core/scoring";
import type { OpportunityScoreInput } from "@/server/core/scoring";
import { prisma } from "@/server/infra/database/db";

const querySchema = z.object({
  opportunityId: z.string().min(1),
});

/**
 * Feature flag: SCORING_ENGINE_V2
 * - "true" → Engine B (new facade)
 * - "false" → Engine A (legacy calculateScore)
 * - unset → Engine A (safe default)
 */
const USE_ENGINE_V2 = process.env.SCORING_ENGINE_V2 === "true";

export async function GET(request: Request) {
  try {
    const user = await getCurrentUserFromRequest(request);
    const { searchParams } = new URL(request.url);
    const parsed = querySchema.parse({
      opportunityId: searchParams.get("opportunityId"),
    });

    if (!user) {
      return NextResponse.json({
        ok: true,
        score: null,
        requiresAuth: true,
      });
    }

    if (USE_ENGINE_V2) {
      // Engine B path: fetch opportunity, build input, use facade
      const opportunity = await prisma.radarOpportunityIndex.findUnique({
        where: { numeroControlePncp: parsed.opportunityId },
        select: {
          numeroControlePncp: true,
          objetoCompra: true,
          agency: true,
          valorTotalEstimado: true,
          dataEncerramentoProposta: true,
          dataPublicacaoPncp: true,
          modalidadeNome: true,
          normalizedItemCount: true,
          normalizedItemsQuality: true,
          editalAvailable: true,
          portalStatus: true,
          processingStage: true,
        },
      });

      if (!opportunity) {
        return NextResponse.json({
          ok: true,
          score: null,
          error: "Oportunidade não encontrada",
        });
      }

      const isWeakObjectTitle =
        !opportunity.objetoCompra || opportunity.objetoCompra.trim().length < 15;

      const input: OpportunityScoreInput = {
        id: opportunity.numeroControlePncp,
        displayTitle: opportunity.objetoCompra || "Sem título",
        objectText: opportunity.objetoCompra || "",
        isWeakObjectTitle,
        estimatedValue: opportunity.valorTotalEstimado,
        openingAt: opportunity.dataPublicacaoPncp,
        closingAt: opportunity.dataEncerramentoProposta,
        modality: opportunity.modalidadeNome,
        normalizedItemCount: opportunity.normalizedItemCount,
        editalAvailable: opportunity.editalAvailable,
        portalStatus: opportunity.portalStatus,
      };

      const result = await scoringFacade.score(
        parsed.opportunityId,
        input,
        null,
        { now: new Date() }
      );

      return NextResponse.json({
        ok: true,
        score: result.score,
        cached: result.fromCache,
        engine: "v2",
      });
    }

    // Engine A path (legacy)
    const { calculateScore } = await import("@/server/services/scoring");
    const score = await calculateScore(parsed.opportunityId, user.id);
    return NextResponse.json({
      ok: true,
      score,
      cached: false,
      engine: "v1",
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/scoring",
      fallbackMessage: "Falha ao calcular score.",
    });
  }
}
