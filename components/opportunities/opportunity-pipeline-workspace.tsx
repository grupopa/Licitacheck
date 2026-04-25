"use client";

import { useMemo } from "react";
import { Search } from "lucide-react";

import {
  OpportunityPipelineBoard,
  type OpportunityPipelineBoardItem,
  type OpportunityPipelineColumn,
  type OpportunityPipelineManualCard
} from "@/components/opportunities/opportunity-pipeline-board";
import { EmptyState } from "@/components/shared/empty-state";

export function OpportunityPipelineWorkspace({
  initialItems,
  initialManualCards,
  initialColumns
}: {
  initialItems: OpportunityPipelineBoardItem[];
  initialManualCards: OpportunityPipelineManualCard[];
  initialColumns: OpportunityPipelineColumn[];
}) {
  const filteredItems = useMemo(() => {
    return [...initialItems].sort(compareExecutiveItems);
  }, [initialItems]);
  const hasBoardContent = filteredItems.length > 0 || initialManualCards.length > 0;

  return (
    <div className="space-y-4">
      {!hasBoardContent ? (
        <EmptyState
          icon={Search}
          title="Nenhuma licitacao bateu com esse recorte"
          description="Nenhuma licitacao encontrada no pipeline."
        />
      ) : (
        <OpportunityPipelineBoard
          initialItems={filteredItems}
          initialManualCards={initialManualCards}
          initialColumns={initialColumns}
        />
      )}
    </div>
  );
}

function compareExecutiveItems(left: OpportunityPipelineBoardItem, right: OpportunityPipelineBoardItem) {
  const statusDelta = getStatusPriority(right.status) - getStatusPriority(left.status);
  if (statusDelta !== 0) {
    return statusDelta;
  }

  const executiveDelta =
    getExecutivePriority(right.opportunityAssessment?.executiveStatus ?? null) -
    getExecutivePriority(left.opportunityAssessment?.executiveStatus ?? null);
  if (executiveDelta !== 0) {
    return executiveDelta;
  }

  const scoreDelta =
    (right.opportunityAssessment?.commercialScore ?? -1) -
    (left.opportunityAssessment?.commercialScore ?? -1);
  if (scoreDelta !== 0) {
    return scoreDelta;
  }

  const riskDelta = getRiskPriority(left.overallRisk) - getRiskPriority(right.overallRisk);
  if (riskDelta !== 0) {
    return riskDelta;
  }

  const dateDelta = new Date(left.sessionDate).getTime() - new Date(right.sessionDate).getTime();
  if (dateDelta !== 0) {
    return dateDelta;
  }

  return left.agency.localeCompare(right.agency, "pt-BR");
}

function getStatusPriority(status: OpportunityPipelineBoardItem["status"]) {
  if (status === "PENDING_REVIEW") return 3;
  if (status === "OPEN") return 2;
  return 1;
}

function getExecutivePriority(status: string | null) {
  if (status === "PRIORIZAR") return 4;
  if (status === "ENTRAR_COM_CAUTELA") return 3;
  if (status === null) return 2;
  return 1;
}

function getRiskPriority(risk: OpportunityPipelineBoardItem["overallRisk"]) {
  if (risk === "LOW") return 1;
  if (risk === "MEDIUM") return 2;
  return 3;
}
