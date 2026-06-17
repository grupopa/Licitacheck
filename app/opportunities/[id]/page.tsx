import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { FactualAnalysisScreen } from "@/components/analyses/factual-analysis-screen";
import { OpportunityAssistantSection } from "@/components/opportunities/opportunity-assistant-section";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { buildOpportunityHeaderTitle } from "@/lib/opportunity-display";
import { resolveOpportunityDisplaySessionDate } from "@/lib/opportunity-date-display";
import { requireCurrentUser } from "@/server/auth/session";
import {
  getAnalysisDetail,
  getAnalysisDocumentDiagnostic
} from "@/server/services/analysis-service";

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
  const displaySessionDate = resolveOpportunityDisplaySessionDate(analysis);
  const diagnostic = await getAnalysisDocumentDiagnostic(user.id, id).catch(() => null);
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
      <WorkspaceHeader
        eyebrow="Decisão"
        title={buildOpportunityHeaderTitle({
          caseName: analysis.caseName,
          editalNumber: analysis.editalNumber,
          procurementObject: opportunity?.procurementObject,
          agency: analysis.agency
        })}
        description={[
          analysis.agency,
          analysis.publicBiddingLabel ?? analysis.editalNumber
            ? `Licitação: ${analysis.publicBiddingLabel ?? analysis.editalNumber}`
            : null,
          displaySessionDate ? `Sessão ${displaySessionDate}` : null
        ].filter(Boolean).join(" | ")}
        actions={
          <Button asChild variant="outline" className="border-border">
            <Link href="/opportunities" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </Link>
          </Button>
        }
      />

      {/* Seção isolada: análise preliminar + chat interativo */}
      <OpportunityAssistantSection
        analysisId={analysis.id}
        agency={analysis.agency}
        object={opportunity?.procurementObject ?? analysis.caseName}
        modality={analysis.publicBiddingModality}
        estimatedValue={opportunity?.estimatedTotalValueCents ? String(opportunity.estimatedTotalValueCents / 100) : null}
        sessionDate={analysis.sessionDate}
      />

      <FactualAnalysisScreen
        analysis={analysis}
        documentUnavailableMessage={documentUnavailableMessage}
        documentPreparationState={documentPreparationState}
      />
    </WorkspacePage>
  );
}
