"use client";

import { useMemo } from "react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { Search } from "lucide-react";

import type { OpportunityPipelineBoardItem } from "@/components/opportunities/opportunity-pipeline-board";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";

const ParticipationCommandCenter = dynamic(
  () =>
    import("@/components/opportunities/participation-command-center").then(
      (mod) => mod.ParticipationCommandCenter
    ),
  {
    ssr: false,
    loading: () => <PipelineBoardSkeleton />
  }
);

export function OpportunityPipelineWorkspace({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const filteredItems = useMemo(() => {
    return [...initialItems].sort(compareExecutiveItems);
  }, [initialItems]);
  const hasBoardContent = filteredItems.length > 0;

  return (
    <div className="space-y-4">
      {!hasBoardContent ? (
        <EmptyState
          icon={Search}
          title="Nenhuma licitação ativa em Minhas Licitações"
          description="Quando uma licitação for selecionada no Radar ou enviada para análise, ela entra aqui para decisão, proposta e monitoramento."
          action={
            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button asChild size="sm">
                <Link href="/radar">Buscar no Radar</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/opportunities/new">Analisar novo edital</Link>
              </Button>
              <Button asChild size="sm" variant="outline">
                <Link href="/radar">Importar oportunidade</Link>
              </Button>
            </div>
          }
        />
      ) : (
        <ParticipationCommandCenter initialItems={filteredItems} />
      )}
    </div>
  );
}

function PipelineBoardSkeleton() {
  return (
    <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
      {Array.from({ length: 4 }).map((_, columnIndex) => (
        <div key={columnIndex} className="rounded-2xl border border-white/10 bg-[#0B1220]/80 p-4">
          <div className="h-4 w-28 animate-pulse rounded bg-card/10" />
          <div className="mt-4 space-y-3">
            {Array.from({ length: 3 }).map((__, cardIndex) => (
              <div key={cardIndex} className="rounded-2xl border border-white/10 bg-card/80 p-3">
                <div className="h-3 w-16 animate-pulse rounded bg-card/10" />
                <div className="mt-3 h-4 w-11/12 animate-pulse rounded bg-card/10" />
                <div className="mt-2 h-4 w-8/12 animate-pulse rounded bg-card/10" />
                <div className="mt-4 grid grid-cols-2 gap-2">
                  <div className="h-10 animate-pulse rounded bg-card/10" />
                  <div className="h-10 animate-pulse rounded bg-card/10" />
                </div>
              </div>
            ))}
          </div>
        </div>
      ))}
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
