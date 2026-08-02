import { NextResponse } from "next/server";
import { prisma } from "@/server/infra/database/db";
import { requireCurrentUserForApi } from "@/server/auth/session";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const segments = url.pathname.split("/");
  const analysisId = segments[segments.length - 1];

  if (!analysisId || analysisId === "ai-report-check") {
    return NextResponse.json({ error: "analysisId required" }, { status: 400 });
  }

  // Autenticação: apenas o dono da análise pode ver o relatório
  let userId: string | null = null;
  try {
    const user = await requireCurrentUserForApi(request);
    userId = user.id;
  } catch {
    return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
  }

  try {
    const analysis = await prisma.analysis.findUnique({
      where: { id: analysisId },
      select: { userId: true, opportunityPipelineStage: true, updatedAt: true }
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada." }, { status: 404 });
    }

    // Verifica propriedade: apenas o dono ou admin pode acessar
    if (analysis.userId !== userId) {
      return NextResponse.json({ error: "Acesso negado." }, { status: 403 });
    }

    if (analysis.opportunityPipelineStage === "FAILED") {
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
      error: "Erro interno."
    }, { status: 500 });
  }
}
