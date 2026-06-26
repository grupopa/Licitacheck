import { NextResponse } from "next/server";

import { requireApiKeyScope, checkApiKeyRateLimit, recordApiUsage } from "@/server/services/api-keys";
import { prisma } from "@/server/db";

type Params = {
  params: Promise<{ id: string }>;
};

export async function GET(request: Request, { params }: Params) {
  const startTime = Date.now();
  const { id } = await params;

  const authResult = await requireApiKeyScope(request, "opportunities:read");
  if ("error" in authResult) return authResult.error;

  const { auth } = authResult;

  if (!checkApiKeyRateLimit(auth.apiKeyId, auth.rateLimitPerMin)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      { status: 429 }
    );
  }

  const analysis = await prisma.analysis.findFirst({
    where: {
      id,
      userId: auth.workspaceId,
      kind: "OPPORTUNITY_SCOUT",
    },
    select: {
      id: true,
      caseName: true,
      agency: true,
      sessionDate: true,
      publicBiddingModality: true,
      pncpControlNumber: true,
      pncpVisibleTitle: true,
      pncpEstimatedValue: true,
      opportunityPipelineStage: true,
      editalNumber: true,
      publicBiddingLabel: true,
      createdAt: true,
      opportunityAssessment: {
        select: {
          procurementObject: true,
          estimatedTotalValueCents: true,
          competitionLevel: true,
        },
      },
    },
  });

  const duration = Date.now() - startTime;

  if (!analysis) {
    recordApiUsage(auth, `/v1/opportunities/${id}`, "GET", 404, duration);
    return NextResponse.json({ error: "Opportunity not found" }, { status: 404 });
  }

  recordApiUsage(auth, `/v1/opportunities/${id}`, "GET", 200, duration);

  return NextResponse.json({
    ok: true,
    data: {
      id: analysis.id,
      name: analysis.caseName,
      title: analysis.pncpVisibleTitle,
      agency: analysis.agency,
      modality: analysis.publicBiddingModality,
      editalNumber: analysis.editalNumber,
      sessionDate: analysis.sessionDate,
      pncpNumber: analysis.pncpControlNumber,
      stage: analysis.opportunityPipelineStage,
      object: analysis.opportunityAssessment?.procurementObject,
      estimatedValueCents: analysis.opportunityAssessment?.estimatedTotalValueCents,
      competition: analysis.opportunityAssessment?.competitionLevel,
      publicBiddingLabel: analysis.publicBiddingLabel,
      createdAt: analysis.createdAt,
    },
  });
}
