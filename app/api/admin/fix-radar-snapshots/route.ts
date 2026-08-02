import { NextResponse } from "next/server";
import { prisma } from "@/server/infra/database/db";
import { requireCurrentAdminForApi } from "@/server/auth/session";

/**
 * POST /api/admin/fix-radar-snapshots
 *
 * Corrige snapshots do AI Lab PNCP que foram salvos sem sourceVersion e basicInfo
 * completos no finalDecision, causando falha na validação Zod e impedindo o
 * professionalReport de aparecer no frontend.
 */
export async function POST(request: Request) {
  try {
    await requireCurrentAdminForApi(request);
  } catch (error: any) {
    if (error?.code === "UNAUTHORIZED") {
      return NextResponse.json({ error: "Autenticação necessária." }, { status: 401 });
    }
    return NextResponse.json({ error: "Acesso administrativo necessário." }, { status: 403 });
  }

  try {
    // Buscar todos snapshots do AI Lab PNCP
    const snapshots = await prisma.analysisSnapshot.findMany({
      where: {
        title: { startsWith: "AI Lab PNCP" },
      },
      select: { id: true, analysisId: true, title: true, contentSnapshot: true },
    });

    let fixed = 0;
    let alreadyOk = 0;
    let noProfessionalReport = 0;

    for (const snapshot of snapshots) {
      const cs = snapshot.contentSnapshot as Record<string, any> | null;
      if (!cs?.aiInsight) {
        noProfessionalReport++;
        continue;
      }

      const ai = cs.aiInsight as Record<string, any>;
      if (!ai.professionalReport) {
        noProfessionalReport++;
        continue;
      }

      const fd = ai.finalDecision as Record<string, any> | undefined;

      // Já está OK?
      if (fd?.sourceVersion === "v2" && fd?.basicInfo?.dataSessao !== undefined) {
        alreadyOk++;
        continue;
      }

      // Corrigir o finalDecision
      const fixedFinalDecision = {
        decision: fd?.decision ?? "ANALISAR_MANUALMENTE",
        summary: fd?.summary ?? ai.executiveSummary ?? "Análise concluída.",
        basicInfo: {
          objeto: fd?.basicInfo?.objeto ?? null,
          orgao: fd?.basicInfo?.orgao ?? null,
          dataSessao: fd?.basicInfo?.dataSessao ?? null,
          valorEstimado: fd?.basicInfo?.valorEstimado ?? null,
        },
        favorPoints: fd?.favorPoints ?? [],
        attentionPoints: fd?.attentionPoints ?? [],
        sourceVersion: "v2",
      };

      // Garantir appealSupportPoints e cautionNote
      const fixedAiInsight = {
        ...ai,
        finalDecision: fixedFinalDecision,
        appealSupportPoints: ai.appealSupportPoints ?? [],
        cautionNote: ai.cautionNote ?? "Leitura assistiva gerada por IA. Valide os pontos críticos no edital oficial.",
      };

      const fixedContentSnapshot = {
        ...cs,
        aiInsight: fixedAiInsight,
      };

      await prisma.analysisSnapshot.update({
        where: { id: snapshot.id },
        data: { contentSnapshot: fixedContentSnapshot as any },
      });

      fixed++;
    }

    return NextResponse.json({
      ok: true,
      total: snapshots.length,
      fixed,
      alreadyOk,
      noProfessionalReport,
    });
  } catch (error) {
    return NextResponse.json(
      { ok: false, error: (error as Error).message },
      { status: 500 }
    );
  }
}
