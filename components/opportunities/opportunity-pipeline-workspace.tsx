"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Search } from "lucide-react";

import type { OpportunityPipelineBoardItem } from "@/components/opportunities/opportunity-pipeline-board";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

import { OpportunityPipelineBoard } from "@/components/opportunities/opportunity-pipeline-board";

export function OpportunityPipelineWorkspace({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const filteredItems = useMemo(() => {
    return [...initialItems].sort(compareExecutiveItems);
  }, [initialItems]);

  return (
    <div className="space-y-4">
      <OpportunityPipelineBoard initialItems={filteredItems} />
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

  const leftTime = new Date(left.sessionDate).getTime();
  const rightTime = new Date(right.sessionDate).getTime();
  // Guard NaN — datas inválidas vão para o final
  if (Number.isNaN(leftTime) && Number.isNaN(rightTime)) return 0;
  if (Number.isNaN(leftTime)) return 1;
  if (Number.isNaN(rightTime)) return -1;
  const dateDelta = leftTime - rightTime;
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
