import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { newOpportunityAnalysisSchema } from "@/lib/validators";
import { sanitizeOpportunityDisplayName } from "@/lib/opportunity-display";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import {
  formatPublicBiddingDisplay,
  resolvePublicBiddingIdentityFromAnalysis,
} from "@/server/domain/bidding/resolve-bidding-identity";
import { resolveEffectiveEventDate } from "@/lib/opportunity-date-display";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { createOpportunityAnalysis, listOpportunityAnalyses } from "@/server/services/analysis-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const analyses = await listOpportunityAnalyses(user.id);

    const items = analyses.map((analysis) => {
      const publicIdentity = resolvePublicBiddingIdentityFromAnalysis(analysis);

      return {
        id: analysis.id,
        caseName: sanitizeOpportunityDisplayName({
          caseName: analysis.caseName,
          editalNumber: formatPublicBiddingDisplay(publicIdentity),
          procurementObject: analysis.opportunityAssessment?.procurementObject,
          agency: analysis.agency,
        }),
        editalNumber: formatPublicBiddingDisplay(publicIdentity),
        pncpControlNumber: analysis.pncpControlNumber,
        agency: analysis.agency,
        procurementObject: analysis.opportunityAssessment?.procurementObject ?? null,
        sessionDate: analysis.sessionDate.toISOString(),
        effectiveEventDate: resolveEffectiveEventDate(analysis).toISOString(),
        displaySessionDate: resolveOpportunityDisplaySessionDate(analysis),
        status: analysis.status,
        overallRisk: analysis.overallRisk,
        opportunityPipelineStage: analysis.opportunityPipelineStage,
        hasPendingProposal: analysis.proposals.length > 0,
        hasActiveBidAutomation: Boolean(analysis.bidProfile?.isEnabled),
        opportunityAssessment: {
          commercialScore: analysis.opportunityAssessment?.commercialScore ?? null,
          estimatedTotalValueCents: analysis.opportunityAssessment?.estimatedTotalValueCents ?? null,
          executiveStatus: analysis.opportunityAssessment?.executiveStatus ?? null,
          submissionMethod: analysis.opportunityAssessment?.submissionMethod ?? "UNKNOWN",
          submissionUrl: analysis.opportunityAssessment?.submissionUrl ?? null,
          submissionEmail: analysis.opportunityAssessment?.submissionEmail ?? null,
          submissionInstructions: analysis.opportunityAssessment?.submissionInstructions ?? null,
        },
      };
    });

    return NextResponse.json({ items });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/opportunities",
      fallbackMessage: "Falha ao listar licitações."
    });
  }
}

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = newOpportunityAnalysisSchema.parse(await request.json());
    const analysis = await createOpportunityAnalysis(user.id, payload);

    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_CREATED",
      title: "Analise criada",
      message: `O caso ${payload.caseName} foi registrado com sucesso.`,
      linkUrl: `/opportunities/${analysis.id}`
    });
    await createUserNotification({
      userId: user.id,
      type: "ANALYSIS_UPDATED",
      title: "Analise inicial pronta",
      message: "A leitura inicial já está disponível para revisão.",
      linkUrl: `/opportunities/${analysis.id}`
    });

    revalidatePath("/dashboard");
    revalidatePath("/analyses");
    revalidatePath("/opportunities");

    return NextResponse.json({ analysisId: analysis.id }, { status: 201 });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/opportunities",
      fallbackMessage: "Falha ao criar a análise de licitação."
    });
  }
}
