import { NextResponse } from "next/server";

import { requireApiKeyScope, checkApiKeyRateLimit, recordApiUsage } from "@/server/services/api-keys";
import { prisma } from "@/server/db";

export async function GET(request: Request) {
  const startTime = Date.now();

  const authResult = await requireApiKeyScope(request, "opportunities:read");
  if ("error" in authResult) return authResult.error;

  const { auth } = authResult;

  if (!checkApiKeyRateLimit(auth.apiKeyId, auth.rateLimitPerMin)) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Try again later." },
      { status: 429 }
    );
  }

  const { searchParams } = new URL(request.url);
  const page = Math.max(1, parseInt(searchParams.get("page") ?? "1"));
  const limit = Math.min(100, Math.max(1, parseInt(searchParams.get("limit") ?? "20")));
  const skip = (page - 1) * limit;

  const [items, total] = await Promise.all([
    prisma.analysis.findMany({
      where: {
        userId: auth.workspaceId, // workspaceId maps to owner userId for now
        kind: "OPPORTUNITY_SCOUT",
      },
      select: {
        id: true,
        caseName: true,
        agency: true,
        sessionDate: true,
        publicBiddingModality: true,
        pncpControlNumber: true,
        opportunityPipelineStage: true,
        createdAt: true,
        opportunityAssessment: {
          select: {
            procurementObject: true,
            estimatedTotalValueCents: true,
            competitionLevel: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
      skip,
      take: limit,
    }),
    prisma.analysis.count({
      where: {
        userId: auth.workspaceId,
        kind: "OPPORTUNITY_SCOUT",
      },
    }),
  ]);

  const duration = Date.now() - startTime;
  recordApiUsage(auth, "/v1/opportunities", "GET", 200, duration);

  return NextResponse.json({
    ok: true,
    data: items.map((item) => ({
      id: item.id,
      name: item.caseName,
      agency: item.agency,
      modality: item.publicBiddingModality,
      sessionDate: item.sessionDate,
      pncpNumber: item.pncpControlNumber,
      stage: item.opportunityPipelineStage,
      object: item.opportunityAssessment?.procurementObject,
      estimatedValueCents: item.opportunityAssessment?.estimatedTotalValueCents,
      competition: item.opportunityAssessment?.competitionLevel,
      createdAt: item.createdAt,
    })),
    pagination: {
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    },
  });
}
