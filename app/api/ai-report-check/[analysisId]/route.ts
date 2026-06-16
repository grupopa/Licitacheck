import { NextResponse } from "next/server";
import { prisma } from "@/server/db";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const segments = url.pathname.split("/");
  const analysisId = segments[segments.length - 1]; // last segment is the ID
  
  if (!analysisId || analysisId === "ai-report-check") {
    return NextResponse.json({ error: "analysisId required" }, { status: 400 });
  }

  try {
    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      select: { opportunityPipelineStage: true }
    });

    if (analysis?.opportunityPipelineStage === "FAILED") {
      return NextResponse.json({
        ok: false,
        failed: true,
        message: "Analise falhou no pipeline. Tente reenviar o edital para nova tentativa."
      });
    }

    const snapshots = await prisma.analysisSnapshot.findMany({
      where: { analysisId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { contentSnapshot: true },
    });

    for (const snapshot of snapshots) {
      const cs = snapshot.contentSnapshot as Record<string, any> | null;
      const aiInsight = cs?.aiInsight as Record<string, any> | null;
      if (aiInsight?.professionalReport) {
        return NextResponse.json({
          ok: true,
          professionalReport: aiInsight.professionalReport,
        });
      }
    }

    return NextResponse.json({ ok: false });
  } catch (error) {
    return NextResponse.json({ 
      ok: false, 
      error: (error as Error).message 
    }, { status: 500 });
  }
}
