import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { ArrowLeft } from "lucide-react";

import { FactualAnalysisScreen } from "@/components/analyses/factual-analysis-screen";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { WorkspaceHeader, WorkspacePage } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { serializeAnalysisDetail } from "@/lib/analysis-view";
import { formatDateTime } from "@/lib/format";
import { buildOpportunityHeaderTitle } from "@/lib/opportunity-display";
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
  const documentPreparationState = diagnostic?.documentPreparationState ?? null;
  const documentUnavailableMessage =
    opportunity
      ? null
      : diagnostic && diagnostic.status !== "OK"
      ? diagnostic.message
      : !analysis.parsedDocument
        ? "Documento original nao localizado para este edital. Reenvie ou reimporte o arquivo para permitir nova extracao."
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
        description={`${analysis.agency} | Edital ${analysis.editalNumber} | Sessão ${formatDateTime(analysis.sessionDate)}`}
        actions={
          <Button asChild variant="outline" className="border-[#E5E7EB]">
            <Link href="/opportunities" className="gap-2">
              <ArrowLeft className="h-4 w-4" />
              Voltar
            </Link>
          </Button>
        }
      />

      <FactualAnalysisScreen
        analysis={analysis}
        documentUnavailableMessage={documentUnavailableMessage}
        documentPreparationState={documentPreparationState}
      />
    </WorkspacePage>
  );
}
