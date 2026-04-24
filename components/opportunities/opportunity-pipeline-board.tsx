"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import { Check, FileText, GripVertical, Loader2, X } from "lucide-react";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { RiskIndicator } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import {
  resolveDecisionLabel,
  sanitizeOpportunityDisplayName,
  summarizeOpportunityObject,
  type ExecutiveStatusValue
} from "@/lib/opportunity-display";
import {
  normalizeOpportunityPipelineStage,
  OPPORTUNITY_PIPELINE_COLUMNS,
  type OpportunityPipelineStage
} from "@/lib/opportunity-pipeline";
import { cn } from "@/lib/utils";

export type OpportunityPipelineBoardItem = {
  id: string;
  caseName: string;
  editalNumber: string;
  agency: string;
  procurementObject: string | null;
  sessionDate: string;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  opportunityPipelineStage: string | null;
  opportunityAssessment: {
    commercialScore: number | null;
    estimatedTotalValueCents: number | null;
    executiveStatus: ExecutiveStatusValue;
  } | null;
  isProcessing?: boolean;
};

type OpportunityPipelineCardState = Omit<OpportunityPipelineBoardItem, "opportunityPipelineStage"> & {
  stage: OpportunityPipelineStage;
};

const HIDDEN_PIPELINE_STAGES = new Set<OpportunityPipelineStage>([
  "NOVA_OPORTUNIDADE",
  "EM_TRIAGEM"
]);

const VISIBLE_PIPELINE_COLUMNS = OPPORTUNITY_PIPELINE_COLUMNS.filter(
  (column) => !HIDDEN_PIPELINE_STAGES.has(column.id)
);

const COLUMN_THEME: Record<
  OpportunityPipelineStage,
  {
    container: string;
    badge: string;
    helper: string;
  }
> = {
  NOVA_OPORTUNIDADE: {
    container: "border-[#DBEAFE] bg-[#EFF6FF]",
    badge: "bg-[#DBEAFE] text-[#1D4ED8]",
    helper: "text-[#475467]"
  },
  EM_TRIAGEM: {
    container: "border-[#E0E7FF] bg-[#EEF2FF]",
    badge: "bg-[#E0E7FF] text-[#4338CA]",
    helper: "text-[#475467]"
  },
  EM_ANALISE: {
    container: "border-[#DBEAFE] bg-[#F8FBFF]",
    badge: "bg-[#DBEAFE] text-[#1D4ED8]",
    helper: "text-[#475467]"
  },
  APROVADA: {
    container: "border-[#BBF7D0] bg-[#F0FDF4]",
    badge: "bg-[#DCFCE7] text-[#166534]",
    helper: "text-[#166534]"
  },
  DESCARTADA: {
    container: "border-[#FECACA] bg-[#FEF2F2]",
    badge: "bg-[#FEE2E2] text-[#B42318]",
    helper: "text-[#B42318]"
  },
  ACOMPANHAMENTO: {
    container: "border-[#CCFBF1] bg-[#F0FDFA]",
    badge: "bg-[#CCFBF1] text-[#0F766E]",
    helper: "text-[#0F766E]"
  }
};

export function OpportunityPipelineBoard({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<OpportunityPipelineCardState[]>(() =>
    mapInitialPipelineItems(initialItems)
  );
  const [draggingAnalysisId, setDraggingAnalysisId] = useState<string | null>(null);
  const [dropTargetStage, setDropTargetStage] = useState<OpportunityPipelineStage | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [deletingAnalysisId, setDeletingAnalysisId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setItems(mapInitialPipelineItems(initialItems));
  }, [initialItems]);

  const groupedByStage = useMemo(() => {
    const groups = Object.fromEntries(
      VISIBLE_PIPELINE_COLUMNS.map((column) => [column.id, [] as OpportunityPipelineCardState[]])
    ) as Record<OpportunityPipelineStage, OpportunityPipelineCardState[]>;

    for (const item of items) {
      groups[toRenderablePipelineStage(item.stage)].push(item);
    }

    for (const column of VISIBLE_PIPELINE_COLUMNS) {
      groups[column.id].sort(comparePipelineCards);
    }

    return groups;
  }, [items]);

  const handleDropToStage = (targetStage: OpportunityPipelineStage) => {
    if (!draggingAnalysisId || isPending) {
      return;
    }

    void updateItemStage(draggingAnalysisId, targetStage);
    setDraggingAnalysisId(null);
    setDropTargetStage(null);
  };

  const updateItemStage = async (
    analysisId: string,
    targetStage: OpportunityPipelineStage
  ) => {
    const sourceItem = items.find((item) => item.id === analysisId);
    if (!sourceItem) {
      return;
    }

    if (sourceItem.stage === targetStage) {
      return;
    }

    const previousItems = items;
    const optimisticItems = moveItemToStage({
      items: previousItems,
      analysisId,
      targetStage
    });

    setItems(optimisticItems);
    setMoveError(null);

    startTransition(async () => {
      try {
        const response = await fetch(`/api/opportunities/${analysisId}/pipeline-stage`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            stage: targetStage
          })
        });

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as
            | {
                error?: string;
              }
            | null;
          throw new Error(payload?.error ?? "Falha ao salvar etapa do pipeline.");
        }

        router.refresh();
      } catch (error) {
        setItems(previousItems);
        setMoveError(error instanceof Error ? error.message : "Falha ao salvar etapa do pipeline.");
      }
    });
  };

  const handleDelete = async (analysisId: string) => {
    const targetItem = items.find((item) => item.id === analysisId);
    if (!targetItem || deletingAnalysisId || isPending) {
      return;
    }

    const confirmed = window.confirm(
      `Excluir "${buildBoardCardTitle(targetItem)}"? Essa ação não pode ser desfeita.`
    );
    if (!confirmed) {
      return;
    }

    const previousItems = items;
    setDeletingAnalysisId(analysisId);
    setMoveError(null);
    setItems((current) => current.filter((item) => item.id !== analysisId));

    try {
      const response = await fetch(`/api/opportunities/${analysisId}`, {
        method: "DELETE"
      });

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as
          | {
              error?: string;
            }
          | null;
        throw new Error(payload?.error ?? "Falha ao excluir licitacao.");
      }

      router.refresh();
    } catch (error) {
      setItems(previousItems);
      setMoveError(error instanceof Error ? error.message : "Falha ao excluir licitacao.");
    } finally {
      setDeletingAnalysisId(null);
    }
  };

  return (
    <div className="space-y-3">
      {isPending ? (
        <p className="text-xs font-medium text-[#2563EB]">Salvando etapa no pipeline...</p>
      ) : null}
      {moveError ? (
        <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B42318]">
          {moveError}
        </p>
      ) : null}

      <div className="overflow-x-auto">
        <div className="grid min-w-[1100px] grid-cols-4 gap-4 xl:min-w-0">
          {VISIBLE_PIPELINE_COLUMNS.map((column) => {
            const itemsInColumn = groupedByStage[column.id];
            const isDropTarget = dropTargetStage === column.id;
            const theme = COLUMN_THEME[column.id];

            return (
              <div
                key={column.id}
                className={cn(
                  "rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3 transition-colors",
                  isDropTarget && "border-[#93C5FD] bg-[#EFF6FF]"
                )}
                onDragEnter={(event) => {
                  if (!draggingAnalysisId || isPending) {
                    return;
                  }

                  event.preventDefault();
                  setDropTargetStage(column.id);
                }}
                onDragOver={(event) => {
                  if (!draggingAnalysisId || isPending) {
                    return;
                  }

                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dropTargetStage !== column.id) {
                    setDropTargetStage(column.id);
                  }
                }}
                onDragLeave={() => {
                  if (dropTargetStage === column.id) {
                    setDropTargetStage(null);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  handleDropToStage(column.id);
                }}
              >
                <div className={cn("mb-3 rounded-xl border px-3 py-3", theme.container)}>
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-sm font-semibold text-[#0B0F1A]">{column.label}</p>
                      <p className="mt-1 text-xs text-[#475467]">{column.hint}</p>
                    </div>
                    <span
                      className={cn(
                        "inline-flex min-w-[2rem] items-center justify-center rounded-full px-2 py-1 text-xs font-semibold",
                        theme.badge
                      )}
                    >
                      {itemsInColumn.length}
                    </span>
                  </div>
                  <p className={cn("mt-2 text-[11px] font-medium", theme.helper)}>
                    {itemsInColumn.length > 1
                      ? "Itens mais relevantes aparecem primeiro."
                      : itemsInColumn.length === 1
                        ? "1 licitacao nesta etapa."
                        : "Arraste uma licitacao para esta etapa."}
                   </p>
                 </div>

                 <div className="space-y-3">
                   {itemsInColumn.length === 0 ? (
                     <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-white px-3 py-5 text-center text-xs text-[#98A2B3]">
                      Nenhuma licitacao nesta etapa.
                     </div>
                   ) : (
                     itemsInColumn.map((analysis) => (
                       <PipelineOpportunityCard
                        key={analysis.id}
                        analysis={analysis}
                        draggingAnalysisId={draggingAnalysisId}
                        deletingAnalysisId={deletingAnalysisId}
                        isPending={isPending}
                        setDraggingAnalysisId={setDraggingAnalysisId}
                        setDropTargetStage={setDropTargetStage}
                        setMoveError={setMoveError}
                        onDelete={handleDelete}
                        onApprove={(analysisId) => updateItemStage(analysisId, "APROVADA")}
                        onReject={(analysisId) => updateItemStage(analysisId, "DESCARTADA")}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>
    </div>
  );
}

function mapInitialPipelineItems(initialItems: OpportunityPipelineBoardItem[]) {
  return initialItems.map((item) => ({
    ...item,
    stage: toRenderablePipelineStage(normalizeOpportunityPipelineStage(item.opportunityPipelineStage))
  }));
}

function PipelineOpportunityCard({
  analysis,
  draggingAnalysisId,
  deletingAnalysisId,
  isPending,
  setDraggingAnalysisId,
  setDropTargetStage,
  setMoveError,
  onDelete,
  onApprove,
  onReject
}: {
  analysis: OpportunityPipelineCardState;
  draggingAnalysisId: string | null;
  deletingAnalysisId: string | null;
  isPending: boolean;
  setDraggingAnalysisId: (value: string | null) => void;
  setDropTargetStage: (value: OpportunityPipelineStage | null) => void;
  setMoveError: (value: string | null) => void;
  onDelete: (analysisId: string) => Promise<void>;
  onApprove: (analysisId: string) => Promise<void>;
  onReject: (analysisId: string) => Promise<void>;
}) {
  const displayTitle = buildBoardCardTitle(analysis);
  const decision = resolveDecisionLabel(
    analysis.opportunityAssessment?.commercialScore ?? null,
    analysis.opportunityAssessment?.executiveStatus ?? null
  );
  const objectPreview =
    analysis.procurementObject && analysis.procurementObject.trim().length > 0
      ? summarizeOpportunityObject(analysis.procurementObject, 120)
      : null;
  const scoreLabel =
    decision.tone === "success"
      ? "Boa oportunidade"
      : decision.tone === "warning"
        ? "Vale analisar"
        : "Risco alto";
  const showInternalStatus = analysis.status !== "OPEN";
  const showApprove = analysis.stage !== "APROVADA";
  const showReject = analysis.stage !== "DESCARTADA";
  const decisionGridClass =
    showApprove && showReject ? "grid-cols-2" : "grid-cols-1";
  const accent = getDecisionAccentClasses(decision.tone, analysis.overallRisk);

  return (
    <article
      draggable={!isPending}
      onDragStart={(event) => {
        if (isPending) {
          event.preventDefault();
          return;
        }

        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", analysis.id);
        setDraggingAnalysisId(analysis.id);
        setMoveError(null);
      }}
      onDragEnd={() => {
        setDraggingAnalysisId(null);
        setDropTargetStage(null);
      }}
      className={cn(
        "rounded-xl border border-[#E5E7EB] bg-white px-3 py-3 shadow-[0_8px_24px_-20px_rgba(15,23,42,0.35)] transition-shadow hover:shadow-[0_14px_28px_-22px_rgba(15,23,42,0.38)]",
        accent.card,
        draggingAnalysisId === analysis.id && "opacity-70"
      )}
    >
      <div className="mb-2 flex items-center justify-between">
        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9CA3AF]">
          <GripVertical className="h-3.5 w-3.5" />
          Mover
        </span>
        <button
          type="button"
          title="Excluir item"
          disabled={isPending || deletingAnalysisId === analysis.id}
          onMouseDown={(event) => event.stopPropagation()}
          onClick={(event) => {
            event.preventDefault();
            event.stopPropagation();
            void onDelete(analysis.id);
          }}
          className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#E5E7EB] text-[#98A2B3] transition-colors hover:border-[#FCA5A5] hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:cursor-not-allowed disabled:opacity-50"
        >
          <X className="h-3.5 w-3.5" />
        </button>
      </div>

      <Link
        href={`/opportunities/${analysis.id}` as Route}
        className="block rounded-lg transition-colors hover:bg-[#F8FAFC]"
      >
        <div className="flex flex-wrap items-center gap-1.5">
          {analysis.editalNumber ? (
            <span className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-[#475467]">
              Edital {analysis.editalNumber}
            </span>
          ) : null}
          {showInternalStatus ? <StatusBadge status={analysis.status} /> : null}
          {analysis.isProcessing ? (
            <span className="inline-flex items-center gap-1 rounded-full border border-[#BFDBFE] bg-[#EFF6FF] px-2 py-1 text-[11px] font-semibold text-[#1D4ED8]">
              <Loader2 className="h-3 w-3 animate-spin" />
              Dados em analise
            </span>
          ) : null}
        </div>

        <p className="line-clamp-2 text-sm font-semibold text-[#0B0F1A]">{displayTitle}</p>
        {objectPreview ? (
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#475467]">{objectPreview}</p>
        ) : null}
        {analysis.isProcessing ? (
          <p className="mt-2 rounded-lg border border-[#DBEAFE] bg-[#F8FBFF] px-2.5 py-2 text-[11px] font-medium text-[#1D4ED8]">
            Os dados do edital ainda estao sendo analisados. A analise completa aparecera automaticamente quando terminar.
          </p>
        ) : null}
        <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[#9CA3AF]">
          <span className="line-clamp-1">{analysis.agency}</span>
          <span>•</span>
          <span>{formatDateTime(analysis.sessionDate)}</span>
        </div>

        <div className={cn("mt-3 rounded-xl border px-3 py-2", accent.panel)}>
          <div className="flex items-center justify-between gap-2">
            <p className={cn("text-[11px] font-semibold uppercase tracking-[0.16em]", accent.eyebrow)}>
              Decisão
            </p>
            <span className={cn("text-xs font-semibold", accent.value)}>{scoreLabel}</span>
          </div>
          <p className={cn("mt-1 text-sm font-semibold", accent.value)}>{decision.label}</p>
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2">
          <RiskIndicator level={mapRiskLevel(analysis.overallRisk)} />
          {analysis.opportunityAssessment?.estimatedTotalValueCents ? (
            <span className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-white px-2.5 py-1 text-xs font-semibold text-[#0B0F1A]">
              {formatCurrencyBRL(analysis.opportunityAssessment.estimatedTotalValueCents)}
            </span>
          ) : null}
        </div>
      </Link>

      <div className="mt-3 space-y-2">
        <div className={cn("grid gap-2", decisionGridClass)}>
          {showApprove ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending || deletingAnalysisId === analysis.id}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void onApprove(analysis.id);
              }}
              className="h-8 w-full justify-center gap-1 border-[#BBF7D0] bg-[#F0FDF4] px-2.5 text-xs text-[#166534] hover:bg-[#DCFCE7]"
            >
              <Check className="h-3.5 w-3.5" />
              Aprovar
            </Button>
          ) : null}
          {showReject ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={isPending || deletingAnalysisId === analysis.id}
              onClick={(event) => {
                event.preventDefault();
                event.stopPropagation();
                void onReject(analysis.id);
              }}
              className="h-8 w-full justify-center gap-1 border-[#FECACA] bg-[#FEF2F2] px-2.5 text-xs text-[#991B1B] hover:bg-[#FEE2E2]"
            >
              <X className="h-3.5 w-3.5" />
              Descartar
            </Button>
          ) : null}
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Button
            asChild
            variant="ghost"
            size="sm"
            className="h-8 w-full justify-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#0B0F1A] hover:bg-[#EEF2FF]"
          >
            <Link
              href={`/opportunities/${analysis.id}` as Route}
              className="flex w-full items-center justify-center gap-1"
            >
              <FileText className="h-3.5 w-3.5" />
              Abrir análise
            </Link>
          </Button>

          <GenerateAiReportButton
            analysisId={analysis.id}
            idleLabel="Atualizar análise"
            pendingLabel="Gerando..."
            variant="ghost"
            size="sm"
            className="h-8 w-full justify-center gap-1 rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#0B0F1A] hover:bg-[#FFF7ED]"
            errorClassName="max-w-[160px]"
          />
        </div>
      </div>
    </article>
  );
}

function moveItemToStage(input: {
  items: OpportunityPipelineCardState[];
  analysisId: string;
  targetStage: OpportunityPipelineStage;
}) {
  const sourceIndex = input.items.findIndex((item) => item.id === input.analysisId);
  if (sourceIndex === -1) {
    return input.items;
  }

  const next = [...input.items];
  const [current] = next.splice(sourceIndex, 1);

  if (!current) {
    return input.items;
  }

  return [
    {
      ...current,
      stage: toRenderablePipelineStage(input.targetStage)
    },
    ...next
  ];
}

function toRenderablePipelineStage(stage: OpportunityPipelineStage): OpportunityPipelineStage {
  if (stage === "NOVA_OPORTUNIDADE" || stage === "EM_TRIAGEM") {
    return "EM_ANALISE";
  }

  return stage;
}

function mapRiskLevel(value: "LOW" | "MEDIUM" | "HIGH") {
  if (value === "LOW") return "LOW" as const;
  if (value === "HIGH") return "HIGH" as const;
  return "MEDIUM" as const;
}

function comparePipelineCards(left: OpportunityPipelineCardState, right: OpportunityPipelineCardState) {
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

  const dateDelta =
    new Date(left.sessionDate).getTime() - new Date(right.sessionDate).getTime();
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

function getExecutivePriority(status: ExecutiveStatusValue) {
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

function getDecisionAccentClasses(
  tone: "success" | "warning" | "danger" | "neutral",
  risk: OpportunityPipelineBoardItem["overallRisk"]
) {
  if (tone === "success") {
    return {
      card: "border-l-4 border-l-[#22C55E]",
      panel: "border-[#BBF7D0] bg-[#F0FDF4]",
      eyebrow: "text-[#166534]",
      value: "text-[#166534]"
    };
  }

  if (tone === "danger" || risk === "HIGH") {
    return {
      card: "border-l-4 border-l-[#EF4444]",
      panel: "border-[#FECACA] bg-[#FEF2F2]",
      eyebrow: "text-[#B42318]",
      value: "text-[#991B1B]"
    };
  }

  if (tone === "warning" || risk === "MEDIUM") {
    return {
      card: "border-l-4 border-l-[#F59E0B]",
      panel: "border-[#FDE68A] bg-[#FFFBEB]",
      eyebrow: "text-[#92400E]",
      value: "text-[#92400E]"
    };
  }

  return {
    card: "border-l-4 border-l-[#CBD5E1]",
    panel: "border-[#E5E7EB] bg-[#F8FAFC]",
    eyebrow: "text-[#667085]",
    value: "text-[#0B0F1A]"
  };
}

function buildBoardCardTitle(
  item: Pick<
    OpportunityPipelineBoardItem,
    "caseName" | "editalNumber" | "procurementObject" | "agency"
  >
) {
  return sanitizeOpportunityDisplayName({
    caseName: item.caseName,
    editalNumber: item.editalNumber,
    procurementObject: item.procurementObject,
    agency: item.agency,
    maxLength: 76
  });
}
