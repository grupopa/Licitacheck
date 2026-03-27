"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState, useTransition } from "react";
import { ArrowRight, Check, GripVertical, X } from "lucide-react";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { StatusBadge } from "@/components/shared/status-badge";
import { RiskIndicator } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import {
  normalizeOpportunityPipelineStage,
  OPPORTUNITY_PIPELINE_COLUMNS,
  type OpportunityPipelineStage
} from "@/lib/opportunity-pipeline";
import { cn } from "@/lib/utils";

export type OpportunityPipelineBoardItem = {
  id: string;
  caseName: string;
  agency: string;
  sessionDate: string;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  opportunityPipelineStage: string | null;
  opportunityAssessment: {
    commercialScore: number | null;
    estimatedTotalValueCents: number | null;
  } | null;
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

export function OpportunityPipelineBoard({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<OpportunityPipelineCardState[]>(() =>
    initialItems.map((item) => ({
      ...item,
      stage: toRenderablePipelineStage(normalizeOpportunityPipelineStage(item.opportunityPipelineStage))
    }))
  );
  const [draggingAnalysisId, setDraggingAnalysisId] = useState<string | null>(null);
  const [dropTargetStage, setDropTargetStage] = useState<OpportunityPipelineStage | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [deletingAnalysisId, setDeletingAnalysisId] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const groupedByStage = useMemo(() => {
    const groups = Object.fromEntries(
      VISIBLE_PIPELINE_COLUMNS.map((column) => [column.id, [] as OpportunityPipelineCardState[]])
    ) as Record<OpportunityPipelineStage, OpportunityPipelineCardState[]>;

    for (const item of items) {
      groups[toRenderablePipelineStage(item.stage)].push(item);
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
      `Excluir a oportunidade "${targetItem.caseName}"? Essa acao nao pode ser desfeita.`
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
        throw new Error(payload?.error ?? "Falha ao excluir oportunidade.");
      }

      router.refresh();
    } catch (error) {
      setItems(previousItems);
      setMoveError(error instanceof Error ? error.message : "Falha ao excluir oportunidade.");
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
                <div className="mb-3 border-b border-[#E5E7EB] pb-3">
                  <p className="text-sm font-semibold text-[#0B0F1A]">{column.label}</p>
                  <p className="mt-1 text-xs text-[#475467]">{column.hint}</p>
                  <p className="mt-2 text-xs font-semibold text-[#9CA3AF]">
                    {itemsInColumn.length} item(ns)
                  </p>
                </div>

                <div className="space-y-3">
                  {itemsInColumn.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-white px-2 py-4 text-center text-xs text-[#9CA3AF]">
                      Sem itens
                    </div>
                  ) : (
                    itemsInColumn.map((analysis) => (
                      <article
                        key={analysis.id}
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
                          "rounded-lg border border-[#E5E7EB] bg-white px-3 py-3",
                          draggingAnalysisId === analysis.id && "opacity-70"
                        )}
                      >
                        <div className="mb-2 flex items-center justify-between">
                          <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#9CA3AF]">
                            <GripVertical className="h-3.5 w-3.5" />
                            Arraste
                          </span>
                          <button
                            type="button"
                            title="Excluir oportunidade"
                            disabled={isPending || deletingAnalysisId === analysis.id}
                            onMouseDown={(event) => event.stopPropagation()}
                            onClick={(event) => {
                              event.preventDefault();
                              event.stopPropagation();
                              void handleDelete(analysis.id);
                            }}
                            className="inline-flex h-6 w-6 items-center justify-center rounded-full border border-[#E5E7EB] text-[#98A2B3] transition-colors hover:border-[#FCA5A5] hover:bg-[#FEF2F2] hover:text-[#DC2626] disabled:cursor-not-allowed disabled:opacity-50"
                          >
                            <X className="h-3.5 w-3.5" />
                          </button>
                        </div>

                        <Link
                          href={`/opportunities/${analysis.id}` as Route}
                          className="block transition-colors hover:bg-[#F8FAFC]"
                        >
                          <p className="line-clamp-2 text-sm font-semibold text-[#0B0F1A]">
                            {analysis.caseName}
                          </p>
                          <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#475467]">
                            {analysis.agency}
                          </p>
                          <p className="mt-1 text-[11px] text-[#9CA3AF]">
                            {formatDateTime(analysis.sessionDate)}
                          </p>

                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <StatusBadge status={analysis.status} />
                          </div>

                          <div className="mt-2">
                            <RiskIndicator level={mapRiskLevel(analysis.overallRisk)} />
                          </div>

                          {typeof analysis.opportunityAssessment?.commercialScore === "number" ? (
                            <p className="mt-2 text-xs text-[#475467]">
                              Score {analysis.opportunityAssessment.commercialScore}/100
                            </p>
                          ) : null}

                          {analysis.opportunityAssessment?.estimatedTotalValueCents ? (
                            <p className="mt-1 text-xs font-medium text-[#0B0F1A]">
                              {formatCurrencyBRL(
                                analysis.opportunityAssessment.estimatedTotalValueCents
                              )}
                            </p>
                          ) : null}
                        </Link>

                        <div className="mt-3 grid grid-cols-2 gap-2">
                          {analysis.stage !== "APROVADA" ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isPending || deletingAnalysisId === analysis.id}
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                void updateItemStage(analysis.id, "APROVADA");
                              }}
                              className="h-8 w-full justify-center gap-1 border-[#BBF7D0] bg-[#F0FDF4] px-2.5 text-xs text-[#166534] hover:bg-[#DCFCE7]"
                            >
                              <Check className="h-3.5 w-3.5" />
                              Aprovar
                            </Button>
                          ) : null}
                          {analysis.stage !== "DESCARTADA" ? (
                            <Button
                              type="button"
                              variant="outline"
                              size="sm"
                              disabled={isPending || deletingAnalysisId === analysis.id}
                              onClick={(event) => {
                                event.preventDefault();
                                event.stopPropagation();
                                void updateItemStage(analysis.id, "DESCARTADA");
                              }}
                              className="h-8 w-full justify-center gap-1 border-[#FECACA] bg-[#FEF2F2] px-2.5 text-xs text-[#991B1B] hover:bg-[#FEE2E2]"
                            >
                              <X className="h-3.5 w-3.5" />
                              Rejeitar
                            </Button>
                          ) : null}
                          <Button asChild variant="outline" size="sm" className="h-8 w-full px-2.5 text-xs">
                            <Link
                              href={`/opportunities/${analysis.id}` as Route}
                              className="flex w-full items-center justify-center gap-1"
                            >
                              Abrir analise
                              <ArrowRight className="h-3.5 w-3.5" />
                            </Link>
                          </Button>
                          <GenerateAiReportButton
                            analysisId={analysis.id}
                            idleLabel="Gerar IA"
                            pendingLabel="Gerando..."
                            size="sm"
                            className="h-8 w-full px-2.5 text-xs"
                            errorClassName="max-w-[140px]"
                          />
                        </div>
                      </article>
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
  if (value === "LOW") {
    return "LOW" as const;
  }

  if (value === "HIGH") {
    return "HIGH" as const;
  }

  return "MEDIUM" as const;
}
