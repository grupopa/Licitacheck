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
      select: { opportunityPipelineStage: true, updatedAt: true }
    });

    if (analysis?.opportunityPipelineStage === "FAILED") {
      return NextResponse.json({
        ok: false,
        failed: true,
        message: "Análise falhou no pipeline. Tente reenviar o edital para nova tentativa."
      });
    }

    const snapshots = await prisma.analysisSnapshot.findMany({
      where: { analysisId },
      orderBy: { createdAt: "desc" },
      take: 5,
      select: { contentSnapshot: true, generatedAt: true },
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

    // Se o snapshot existe mas não tem professionalReport e já passou 5 minutos,
    // considerar como falha para o frontend parar de fazer polling.
    if (snapshots.length > 0 && analysis?.updatedAt) {
      const elapsedMs = Date.now() - new Date(analysis.updatedAt).getTime();
      if (elapsedMs > 5 * 60 * 1000) {
        return NextResponse.json({
          ok: false,
          failed: true,
          message: "A análise do AI Lab não produziu um relatório após 5 minutos. Tente reenviar o edital."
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
