import { redirect } from "next/navigation";
import { prisma } from "@/server/infra/database/db";

interface PageProps {
  params: Promise<{ analysisId: string }>;
}

export default async function AiLabReportRedirectPage({ params }: PageProps) {
  const { analysisId } = await params;

  const analysis = await prisma.analysis.findUnique({
    where: { id: analysisId },
    select: { kind: true },
  }).catch(() => null);

  if (analysis?.kind === "OPPORTUNITY_SCOUT") {
    redirect(`/opportunities/${analysisId}?tab=relatorio`);
  }

  redirect(`/analyses/${analysisId}`);
}