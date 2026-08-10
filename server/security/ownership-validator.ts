import { NextResponse } from "next/server";
import { prisma } from "@/server/database";

export async function validateAnalysisOwnership(params: {
  analysisId: string;
  userId: string;
}): Promise<{ valid: true; analysis: Awaited<ReturnType<typeof prisma.analysis.findUnique>> } | { valid: false; response: NextResponse }> {
  const { analysisId, userId } = params;

  const analysis = await prisma.analysis.findUnique({
    where: { id: analysisId },
    select: { id: true, userId: true }
  });

  if (!analysis) {
    return {
      valid: false,
      response: NextResponse.json({ error: "Recurso não encontrado." }, { status: 404 })
    };
  }

  if (analysis.userId !== userId) {
    return {
      valid: false,
      response: NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    };
  }

  return { valid: true, analysis };
}

export async function validateOpportunityAccess(params: {
  opportunityId: string;
  userId: string;
}): Promise<{ valid: true; opportunity: Awaited<ReturnType<typeof prisma.opportunity.findUnique>> } | { valid: false; response: NextResponse }> {
  const { opportunityId, userId } = params;

  const opportunity = await prisma.opportunity.findUnique({
    where: { id: opportunityId },
    select: { id: true, userId: true }
  });

  if (!opportunity) {
    return {
      valid: false,
      response: NextResponse.json({ error: "Recurso não encontrado." }, { status: 404 })
    };
  }

  if (opportunity.userId !== userId) {
    return {
      valid: false,
      response: NextResponse.json({ error: "Acesso negado." }, { status: 403 })
    };
  }

  return { valid: true, opportunity };
}
