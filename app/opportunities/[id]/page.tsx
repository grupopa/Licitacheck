import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { OpportunityDetailTabs } from "@/components/opportunities/opportunity-detail-tabs";
import { Breadcrumb } from "@/components/navigation/breadcrumb";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { requireCurrentUser } from "@/server/auth/session";
import {
  getAnalysisDetail,
  getAnalysisDocumentDiagnostic
} from "@/server/services/analysis-service";
import { prisma } from "@/server/infra/database/db";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

function formatAnalysisStatusDescription(status?: string | null) {
  if (status === "deep_analysis_partial") {
    return "Análise parcial realizada com documento técnico. As regras de habilitação e condições jurídicas podem estar no edital principal.";
  }

  if (status === "user_uploaded_edital") {
    return "Análise atualizada com edital enviado.";
  }

  if (status === "extraction_failed") {
    return "Não foi possível ler o documento automaticamente. Envie o edital correto para atualizar a análise.";
  }

  return "Análise preliminar concluída. Não foi possível identificar com segurança o edital principal entre os documentos disponíveis automaticamente. Para analisar habilitação, prazos de entrega, exigências especiais e termo de referência completo, envie o edital correto.";
}

export default async function OpportunityDetailPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const detail = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (detail === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!detail) {
    notFound();
  }

  if (detail.kind !== "OPPORTUNITY_SCOUT") {
    redirect(`/analyses/${detail.id}`);
  }

  const analysis = serializeAnalysisDetail(detail);
  const opportunity = analysis.opportunityAssessment;
  const diagnostic = await getAnalysisDocumentDiagnostic(user.id, id).catch(() => null);

  // Verifica se há relatório profissional do AI Lab salvo em algum snapshot
  const reportSnapshots = await prisma.analysisSnapshot.findMany({
    where: { analysisId: analysis.id },
    orderBy: { createdAt: "desc" },
    take: 5,
    select: { contentSnapshot: true },
  }).catch(() => []);
  let professionalReport: Record<string, any> | null = null;
  for (const snap of reportSnapshots) {
    const cs = snap.contentSnapshot as Record<string, any> | null;
    const aiInsight = cs?.aiInsight as Record<string, any> | null;
    const pr = aiInsight?.professionalReport as Record<string, any> | null;
    if (pr && typeof pr === "object" && Object.keys(pr).length > 0) {
      professionalReport = pr;
      break;
    }
  }
  const hasAiLabReport = Boolean(professionalReport);
  const documentPreparationState = diagnostic?.documentPreparationState ?? null;
  const documentUnavailableMessage =
    opportunity
      ? null
      : diagnostic?.manualCorrectionAction === "UPLOAD_CORRECT_EDITAL"
      ? formatAnalysisStatusDescription(diagnostic.documentAnalysisStatus)
      : diagnostic && diagnostic.status !== "OK"
      ? formatAnalysisStatusDescription(diagnostic.documentAnalysisStatus)
      : !analysis.parsedDocument
        ? "Análise preliminar concluída. Envie o edital correto para atualizar a análise documental."
        : null;

  return (
    <WorkspacePage>
      <div className="mb-4 space-y-3">
        <Breadcrumb
          items={[
            { label: "Oportunidades", href: "/opportunities" },
            { label: analysis.caseName ?? "Licitação" }
          ]}
        />
        <div className="flex items-center justify-between">
          <Button asChild variant="ghost" size="sm" className="text-muted-foreground">
            <Link href="/opportunities" className="gap-1.5">
              <ArrowLeft className="w-4 h-4" />
              Voltar para oportunidades
            </Link>
          </Button>
        </div>
      </div>

      <OpportunityDetailTabs
        analysis={analysis}
        professionalReport={professionalReport}
        documentUnavailableMessage={documentUnavailableMessage}
        documentPreparationState={documentPreparationState}
        agency={analysis.agency}
        object={opportunity?.procurementObject ?? analysis.caseName}
        modality={analysis.publicBiddingModality}
        estimatedValue={opportunity?.estimatedTotalValueCents ? String(opportunity.estimatedTotalValueCents / 100) : null}
        sessionDate={analysis.sessionDate}
        defaultTab={hasAiLabReport ? "relatorio" : "relatorio"}
      />
    </WorkspacePage>
  );
}
