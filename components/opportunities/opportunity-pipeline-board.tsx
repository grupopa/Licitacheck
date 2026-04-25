"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  FileText,
  GripVertical,
  Loader2,
  Pencil,
  Plus,
  Save,
  StickyNote,
  Trash2,
  X
} from "lucide-react";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { StatusBadge } from "@/components/shared/status-badge";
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
  type OpportunityPipelineStage
} from "@/lib/opportunity-pipeline";
import { cn } from "@/lib/utils";
import { RiskIndicator } from "@/components/workspace/ops-components";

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

export type OpportunityPipelineColumn = {
  id: string;
  title: string;
  description: string | null;
  linkedStage: OpportunityPipelineStage | null;
  isSystem: boolean;
  displayOrder: number;
};

export type OpportunityPipelineManualCard = {
  id: string;
  title: string;
  description: string | null;
  columnId: string;
  stage: OpportunityPipelineStage | null;
  createdAt: string;
  updatedAt: string;
};

type OpportunityPipelineCardState = Omit<OpportunityPipelineBoardItem, "opportunityPipelineStage"> & {
  kind: "analysis";
  stage: OpportunityPipelineStage;
};

type ManualPipelineCardState = OpportunityPipelineManualCard & {
  kind: "manual";
};

type BoardCardState = OpportunityPipelineCardState | ManualPipelineCardState;

type DraftManualCard = {
  title: string;
  description: string;
};

type DraftColumn = {
  title: string;
  description: string;
};

const EMPTY_DRAFT_MANUAL_CARD: DraftManualCard = {
  title: "",
  description: ""
};

const EMPTY_DRAFT_COLUMN: DraftColumn = {
  title: "",
  description: ""
};

const COLUMN_THEME_BY_STAGE: Partial<
  Record<
    OpportunityPipelineStage,
    {
      container: string;
      badge: string;
      helper: string;
    }
  >
> = {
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

const CUSTOM_COLUMN_THEME = {
  container: "border-[#E9D7FE] bg-[#FCFAFF]",
  badge: "bg-[#F4EBFF] text-[#6941C6]",
  helper: "text-[#6941C6]"
};

export function OpportunityPipelineBoard({
  initialItems,
  initialManualCards,
  initialColumns
}: {
  initialItems: OpportunityPipelineBoardItem[];
  initialManualCards: OpportunityPipelineManualCard[];
  initialColumns: OpportunityPipelineColumn[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<OpportunityPipelineCardState[]>(() =>
    mapInitialPipelineItems(initialItems)
  );
  const [manualCards, setManualCards] = useState<ManualPipelineCardState[]>(() =>
    mapInitialManualCards(initialManualCards)
  );
  const [columns, setColumns] = useState<OpportunityPipelineColumn[]>(() =>
    sortColumns(initialColumns)
  );
  const [draggingCard, setDraggingCard] = useState<{ id: string; kind: BoardCardState["kind"] } | null>(null);
  const [dropTargetColumnId, setDropTargetColumnId] = useState<string | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [deletingAnalysisId, setDeletingAnalysisId] = useState<string | null>(null);
  const [deletingManualCardId, setDeletingManualCardId] = useState<string | null>(null);
  const [editingManualCardId, setEditingManualCardId] = useState<string | null>(null);
  const [manualDrafts, setManualDrafts] = useState<Record<string, DraftManualCard>>({});
  const [creatingCardColumnId, setCreatingCardColumnId] = useState<string | null>(null);
  const [creatingCardDraft, setCreatingCardDraft] = useState<DraftManualCard>(EMPTY_DRAFT_MANUAL_CARD);
  const [creatingColumn, setCreatingColumn] = useState(false);
  const [creatingColumnDraft, setCreatingColumnDraft] = useState<DraftColumn>(EMPTY_DRAFT_COLUMN);
  const [editingColumnId, setEditingColumnId] = useState<string | null>(null);
  const [columnDrafts, setColumnDrafts] = useState<Record<string, DraftColumn>>({});
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setItems(mapInitialPipelineItems(initialItems));
  }, [initialItems]);

  useEffect(() => {
    setManualCards(mapInitialManualCards(initialManualCards));
  }, [initialManualCards]);

  useEffect(() => {
    setColumns(sortColumns(initialColumns));
  }, [initialColumns]);

  const groupedByColumn = useMemo(() => {
    const groups = Object.fromEntries(
      columns.map((column) => [column.id, [] as BoardCardState[]])
    ) as Record<string, BoardCardState[]>;

    for (const item of items) {
      const systemColumn = columns.find(
        (column) => column.linkedStage === toRenderablePipelineStage(item.stage)
      );
      if (!systemColumn) {
        continue;
      }

      groups[systemColumn.id]?.push(item);
    }

    for (const card of manualCards) {
      groups[card.columnId]?.push(card);
    }

    for (const column of columns) {
      groups[column.id]?.sort(compareBoardCards);
    }

    return groups;
  }, [columns, items, manualCards]);

  const handleDropToColumn = (targetColumnId: string) => {
    if (!draggingCard || isPending) {
      return;
    }

    if (draggingCard.kind === "analysis") {
      const targetColumn = columns.find((column) => column.id === targetColumnId);
      if (!targetColumn?.linkedStage) {
        setMoveError("Licitacoes do sistema só podem ser movidas para colunas oficiais do fluxo.");
      } else {
        void updateAnalysisStage(draggingCard.id, targetColumn.linkedStage);
      }
    } else {
      void updateManualCard(draggingCard.id, { columnId: targetColumnId });
    }

    setDraggingCard(null);
    setDropTargetColumnId(null);
  };

  const updateAnalysisStage = async (analysisId: string, targetStage: OpportunityPipelineStage) => {
    const sourceItem = items.find((item) => item.id === analysisId);
    if (!sourceItem || sourceItem.stage === targetStage) {
      return;
    }

    const previousItems = items;
    const optimisticItems = moveAnalysisItemToStage({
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
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(payload?.error ?? "Falha ao salvar etapa do pipeline.");
        }

        router.refresh();
      } catch (error) {
        setItems(previousItems);
        setMoveError(error instanceof Error ? error.message : "Falha ao salvar etapa do pipeline.");
      }
    });
  };

  const updateManualCard = async (
    cardId: string,
    payload: {
      title?: string;
      description?: string;
      columnId?: string;
    }
  ) => {
    const sourceCard = manualCards.find((item) => item.id === cardId);
    if (!sourceCard) {
      return;
    }

    const nextTitle = payload.title ?? sourceCard.title;
    if (!nextTitle.trim()) {
      setMoveError("Informe um título para o card manual.");
      return;
    }

    const previousCards = manualCards;
    const optimisticCards = manualCards.map((card) =>
      card.id === cardId
        ? {
            ...card,
            title: nextTitle.trim(),
            description:
              payload.description === undefined ? card.description : payload.description.trim() || null,
            columnId: payload.columnId ?? card.columnId
          }
        : card
    );

    setManualCards(optimisticCards);
    setMoveError(null);

    startTransition(async () => {
      try {
        const response = await fetch(`/api/opportunities/manual-cards/${cardId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "Falha ao atualizar card manual.");
        }

        setEditingManualCardId(null);
        router.refresh();
      } catch (error) {
        setManualCards(previousCards);
        setMoveError(error instanceof Error ? error.message : "Falha ao atualizar card manual.");
      }
    });
  };

  const createManualCard = async (columnId: string) => {
    if (isPending) {
      return;
    }

    const title = creatingCardDraft.title.trim();
    if (title.length < 3) {
      setMoveError("Use pelo menos 3 caracteres no título do card.");
      return;
    }

    setMoveError(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/opportunities/manual-cards", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            title,
            description: creatingCardDraft.description.trim(),
            columnId
          })
        });

        const body = (await response.json().catch(() => null)) as
          | { error?: string; card?: OpportunityPipelineManualCard }
          | null;

        if (!response.ok || !body?.card) {
          throw new Error(body?.error ?? "Falha ao criar card manual.");
        }

        setManualCards((current) => [mapManualCard(body.card as OpportunityPipelineManualCard), ...current]);
        setCreatingCardColumnId(null);
        setCreatingCardDraft(EMPTY_DRAFT_MANUAL_CARD);
        router.refresh();
      } catch (error) {
        setMoveError(error instanceof Error ? error.message : "Falha ao criar card manual.");
      }
    });
  };

  const deleteManualCard = async (cardId: string) => {
    const targetCard = manualCards.find((card) => card.id === cardId);
    if (!targetCard || deletingManualCardId || isPending) {
      return;
    }

    const confirmed = window.confirm(`Excluir o card manual "${targetCard.title}"?`);
    if (!confirmed) {
      return;
    }

    const previousCards = manualCards;
    setDeletingManualCardId(cardId);
    setMoveError(null);
    setManualCards((current) => current.filter((card) => card.id !== cardId));

    try {
      const response = await fetch(`/api/opportunities/manual-cards/${cardId}`, {
        method: "DELETE"
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Falha ao excluir card manual.");
      }

      router.refresh();
    } catch (error) {
      setManualCards(previousCards);
      setMoveError(error instanceof Error ? error.message : "Falha ao excluir card manual.");
    } finally {
      setDeletingManualCardId(null);
    }
  };

  const createColumn = async () => {
    if (isPending) {
      return;
    }

    const title = creatingColumnDraft.title.trim();
    if (title.length < 2) {
      setMoveError("Use pelo menos 2 caracteres no nome da coluna.");
      return;
    }

    setMoveError(null);

    startTransition(async () => {
      try {
        const response = await fetch("/api/opportunities/columns", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            title,
            description: creatingColumnDraft.description.trim()
          })
        });

        const body = (await response.json().catch(() => null)) as
          | { error?: string; column?: OpportunityPipelineColumn }
          | null;

        if (!response.ok || !body?.column) {
          throw new Error(body?.error ?? "Falha ao criar coluna do kanban.");
        }

        const createdColumn = body.column;
        setColumns((current) => sortColumns([...current, createdColumn]));
        setCreatingColumn(false);
        setCreatingColumnDraft(EMPTY_DRAFT_COLUMN);
        router.refresh();
      } catch (error) {
        setMoveError(error instanceof Error ? error.message : "Falha ao criar coluna do kanban.");
      }
    });
  };

  const updateColumn = async (
    columnId: string,
    payload: {
      title?: string;
      description?: string;
      direction?: "left" | "right";
    }
  ) => {
    const previousColumns = columns;
    const optimisticColumns =
      payload.direction !== undefined
        ? moveColumn(columns, columnId, payload.direction)
        : columns.map((column) =>
            column.id === columnId
              ? {
                  ...column,
                  title: payload.title === undefined ? column.title : payload.title.trim(),
                  description:
                    payload.description === undefined
                      ? column.description
                      : payload.description.trim() || null
                }
              : column
          );

    setColumns(optimisticColumns);
    setMoveError(null);

    startTransition(async () => {
      try {
        const response = await fetch(`/api/opportunities/columns/${columnId}`, {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify(payload)
        });

        if (!response.ok) {
          const body = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(body?.error ?? "Falha ao atualizar coluna do kanban.");
        }

        if (payload.direction === undefined) {
          setEditingColumnId(null);
        }
        router.refresh();
      } catch (error) {
        setColumns(previousColumns);
        setMoveError(error instanceof Error ? error.message : "Falha ao atualizar coluna do kanban.");
      }
    });
  };

  const deleteColumn = async (column: OpportunityPipelineColumn) => {
    if (column.isSystem || isPending) {
      return;
    }

    const confirmed = window.confirm(
      `Excluir a coluna "${column.title}"? Os cards manuais dela voltarão para "Em análise".`
    );
    if (!confirmed) {
      return;
    }

    const previousColumns = columns;
    const previousCards = manualCards;

    setColumns((current) => current.filter((item) => item.id !== column.id));
    setManualCards((current) =>
      current.map((card) =>
        card.columnId === column.id
          ? {
              ...card,
              columnId:
                columns.find((item) => item.linkedStage === "EM_ANALISE")?.id ??
                card.columnId
            }
          : card
      )
    );
    setMoveError(null);

    try {
      const response = await fetch(`/api/opportunities/columns/${column.id}`, {
        method: "DELETE"
      });

      if (!response.ok) {
        const body = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(body?.error ?? "Falha ao excluir coluna do kanban.");
      }

      router.refresh();
    } catch (error) {
      setColumns(previousColumns);
      setManualCards(previousCards);
      setMoveError(error instanceof Error ? error.message : "Falha ao excluir coluna do kanban.");
    }
  };

  const handleDeleteAnalysis = async (analysisId: string) => {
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
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error ?? "Falha ao excluir licitação.");
      }

      router.refresh();
    } catch (error) {
      setItems(previousItems);
      setMoveError(error instanceof Error ? error.message : "Falha ao excluir licitação.");
    } finally {
      setDeletingAnalysisId(null);
    }
  };

  return (
    <div className="space-y-3">
      {isPending ? (
        <p className="text-xs font-medium text-[#2563EB]">Salvando alterações no kanban...</p>
      ) : null}
      {moveError ? (
        <p className="rounded-lg border border-[#FECACA] bg-[#FEF2F2] px-3 py-2 text-xs text-[#B42318]">
          {moveError}
        </p>
      ) : null}

      <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-4 py-3 text-xs text-[#475467]">
        Você pode mover colunas, criar colunas novas e usar cards manuais para organizar o fluxo do seu jeito.
      </div>

      <div className="flex justify-end">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={() => {
            setCreatingColumn((current) => !current);
            setCreatingColumnDraft(EMPTY_DRAFT_COLUMN);
            setMoveError(null);
          }}
          className="h-8 gap-1 rounded-full border border-[#D0D5DD] bg-white px-3 text-xs text-[#0B0F1A] hover:bg-[#EEF2FF]"
        >
          <Plus className="h-3.5 w-3.5" />
          Nova coluna
        </Button>
      </div>

      {creatingColumn ? (
        <ColumnEditor
          title={creatingColumnDraft.title}
          description={creatingColumnDraft.description}
          onTitleChange={(value) =>
            setCreatingColumnDraft((current) => ({
              ...current,
              title: value
            }))
          }
          onDescriptionChange={(value) =>
            setCreatingColumnDraft((current) => ({
              ...current,
              description: value
            }))
          }
          onCancel={() => {
            setCreatingColumn(false);
            setCreatingColumnDraft(EMPTY_DRAFT_COLUMN);
          }}
          onSave={() => void createColumn()}
          isPending={isPending}
          saveLabel="Adicionar coluna"
        />
      ) : null}

      <div className="overflow-x-auto">
        <div
          className="grid gap-4"
          style={{
            gridTemplateColumns: `repeat(${Math.max(columns.length, 1)}, minmax(260px, 1fr))`,
            minWidth: `${Math.max(columns.length, 1) * 280}px`
          }}
        >
          {columns.map((column) => {
            const itemsInColumn = groupedByColumn[column.id] ?? [];
            const isDropTarget = dropTargetColumnId === column.id;
            const theme =
              (column.linkedStage ? COLUMN_THEME_BY_STAGE[column.linkedStage] : undefined) ??
              CUSTOM_COLUMN_THEME;

            return (
              <div
                key={column.id}
                className={cn(
                  "rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] p-3 transition-colors",
                  isDropTarget && "border-[#93C5FD] bg-[#EFF6FF]"
                )}
                onDragEnter={(event) => {
                  if (!draggingCard || isPending) {
                    return;
                  }

                  event.preventDefault();
                  setDropTargetColumnId(column.id);
                }}
                onDragOver={(event) => {
                  if (!draggingCard || isPending) {
                    return;
                  }

                  const canDrop =
                    draggingCard.kind === "manual" || column.linkedStage !== null;
                  if (!canDrop) {
                    return;
                  }

                  event.preventDefault();
                  event.dataTransfer.dropEffect = "move";
                  if (dropTargetColumnId !== column.id) {
                    setDropTargetColumnId(column.id);
                  }
                }}
                onDragLeave={() => {
                  if (dropTargetColumnId === column.id) {
                    setDropTargetColumnId(null);
                  }
                }}
                onDrop={(event) => {
                  event.preventDefault();
                  handleDropToColumn(column.id);
                }}
              >
                <div className={cn("mb-3 rounded-xl border px-3 py-3", theme.container)}>
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-[#0B0F1A]">{column.title}</p>
                      <p className="mt-1 text-xs text-[#475467]">
                        {column.description?.trim() || (column.isSystem ? "Coluna oficial do fluxo." : "Coluna personalizada do seu kanban.")}
                      </p>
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

                  <div className="mt-3 flex flex-wrap items-center gap-2">
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending}
                      onClick={() => void updateColumn(column.id, { direction: "left" })}
                      className="h-7 w-7 rounded-full border border-[#D0D5DD] bg-white p-0 text-[#344054] hover:bg-[#EEF2FF]"
                    >
                      <ArrowLeft className="h-3.5 w-3.5" />
                    </Button>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending}
                      onClick={() => void updateColumn(column.id, { direction: "right" })}
                      className="h-7 w-7 rounded-full border border-[#D0D5DD] bg-white p-0 text-[#344054] hover:bg-[#EEF2FF]"
                    >
                      <ArrowRight className="h-3.5 w-3.5" />
                    </Button>
                    {!column.isSystem ? (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isPending}
                          onClick={() => {
                            setEditingColumnId(column.id);
                            setColumnDrafts((current) => ({
                              ...current,
                              [column.id]: {
                                title: column.title,
                                description: column.description ?? ""
                              }
                            }));
                          }}
                          className="h-7 w-7 rounded-full border border-[#D0D5DD] bg-white p-0 text-[#6941C6] hover:bg-[#F4EBFF]"
                        >
                          <Pencil className="h-3.5 w-3.5" />
                        </Button>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          disabled={isPending}
                          onClick={() => void deleteColumn(column)}
                          className="h-7 w-7 rounded-full border border-[#FECACA] bg-white p-0 text-[#DC2626] hover:bg-[#FEF2F2]"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </>
                    ) : null}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={isPending}
                      onClick={() => {
                        setCreatingCardColumnId((current) => (current === column.id ? null : column.id));
                        setCreatingCardDraft(EMPTY_DRAFT_MANUAL_CARD);
                        setMoveError(null);
                      }}
                      className="ml-auto h-7 gap-1 rounded-full border border-[#D0D5DD] bg-white px-2.5 text-[11px] text-[#0B0F1A] hover:bg-[#EEF2FF]"
                    >
                      <Plus className="h-3.5 w-3.5" />
                      Novo card
                    </Button>
                  </div>
                </div>

                {editingColumnId === column.id ? (
                  <ColumnEditor
                    title={columnDrafts[column.id]?.title ?? column.title}
                    description={columnDrafts[column.id]?.description ?? column.description ?? ""}
                    onTitleChange={(value) =>
                      setColumnDrafts((current) => ({
                        ...current,
                        [column.id]: {
                          title: value,
                          description: current[column.id]?.description ?? column.description ?? ""
                        }
                      }))
                    }
                    onDescriptionChange={(value) =>
                      setColumnDrafts((current) => ({
                        ...current,
                        [column.id]: {
                          title: current[column.id]?.title ?? column.title,
                          description: value
                        }
                      }))
                    }
                    onCancel={() => {
                      setEditingColumnId(null);
                      setColumnDrafts((current) => {
                        const next = { ...current };
                        delete next[column.id];
                        return next;
                      });
                    }}
                    onSave={() =>
                      void updateColumn(column.id, {
                        title: columnDrafts[column.id]?.title ?? column.title,
                        description: columnDrafts[column.id]?.description ?? column.description ?? ""
                      })
                    }
                    isPending={isPending}
                    saveLabel="Salvar coluna"
                  />
                ) : null}

                {creatingCardColumnId === column.id ? (
                  <ManualCardEditor
                    title={creatingCardDraft.title}
                    description={creatingCardDraft.description}
                    onTitleChange={(value) =>
                      setCreatingCardDraft((current) => ({
                        ...current,
                        title: value
                      }))
                    }
                    onDescriptionChange={(value) =>
                      setCreatingCardDraft((current) => ({
                        ...current,
                        description: value
                      }))
                    }
                    onCancel={() => {
                      setCreatingCardColumnId(null);
                      setCreatingCardDraft(EMPTY_DRAFT_MANUAL_CARD);
                    }}
                    onSave={() => void createManualCard(column.id)}
                    isPending={isPending}
                    saveLabel="Adicionar card"
                  />
                ) : null}

                <div className="space-y-3">
                  {itemsInColumn.length === 0 ? (
                    <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-white px-3 py-5 text-center text-xs text-[#98A2B3]">
                      Nenhum item nesta coluna.
                    </div>
                  ) : (
                    itemsInColumn.map((item) =>
                      item.kind === "analysis" ? (
                        <PipelineOpportunityCard
                          key={item.id}
                          analysis={item}
                          draggingCard={draggingCard}
                          deletingAnalysisId={deletingAnalysisId}
                          isPending={isPending}
                          setDraggingCard={setDraggingCard}
                          setDropTargetColumnId={setDropTargetColumnId}
                          setMoveError={setMoveError}
                          onDelete={handleDeleteAnalysis}
                          onApprove={(analysisId) => updateAnalysisStage(analysisId, "APROVADA")}
                          onReject={(analysisId) => updateAnalysisStage(analysisId, "DESCARTADA")}
                        />
                      ) : (
                        <ManualPipelineCard
                          key={item.id}
                          card={item}
                          draggingCard={draggingCard}
                          deletingManualCardId={deletingManualCardId}
                          editingManualCardId={editingManualCardId}
                          draft={manualDrafts[item.id] ?? EMPTY_DRAFT_MANUAL_CARD}
                          isPending={isPending}
                          setDraggingCard={setDraggingCard}
                          setDropTargetColumnId={setDropTargetColumnId}
                          onStartEdit={() => {
                            setEditingManualCardId(item.id);
                            setManualDrafts((current) => ({
                              ...current,
                              [item.id]: {
                                title: item.title,
                                description: item.description ?? ""
                              }
                            }));
                          }}
                          onCancelEdit={() => {
                            setEditingManualCardId(null);
                            setManualDrafts((current) => {
                              const next = { ...current };
                              delete next[item.id];
                              return next;
                            });
                          }}
                          onDraftChange={(draft) =>
                            setManualDrafts((current) => ({
                              ...current,
                              [item.id]: draft
                            }))
                          }
                          onSave={(draft) =>
                            void updateManualCard(item.id, {
                              title: draft.title,
                              description: draft.description
                            })
                          }
                          onDelete={() => void deleteManualCard(item.id)}
                        />
                      )
                    )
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

function mapInitialPipelineItems(initialItems: OpportunityPipelineBoardItem[]): OpportunityPipelineCardState[] {
  return initialItems.map((item) => ({
    ...item,
    kind: "analysis",
    stage: toRenderablePipelineStage(normalizeOpportunityPipelineStage(item.opportunityPipelineStage))
  }));
}

function mapInitialManualCards(initialManualCards: OpportunityPipelineManualCard[]): ManualPipelineCardState[] {
  return initialManualCards.map(mapManualCard);
}

function mapManualCard(card: OpportunityPipelineManualCard): ManualPipelineCardState {
  return {
    ...card,
    kind: "manual"
  };
}

function sortColumns(columns: OpportunityPipelineColumn[]) {
  return [...columns].sort((left, right) => left.displayOrder - right.displayOrder);
}

function moveColumn(
  columns: OpportunityPipelineColumn[],
  columnId: string,
  direction: "left" | "right"
) {
  const next = sortColumns(columns);
  const index = next.findIndex((column) => column.id === columnId);
  if (index === -1) {
    return next;
  }

  const swapIndex = direction === "left" ? index - 1 : index + 1;
  if (swapIndex < 0 || swapIndex >= next.length) {
    return next;
  }

  const target = next[index];
  const swap = next[swapIndex];
  if (!target || !swap) {
    return next;
  }

  next[index] = {
    ...swap,
    displayOrder: target.displayOrder
  };
  next[swapIndex] = {
    ...target,
    displayOrder: swap.displayOrder
  };

  return sortColumns(next);
}

function PipelineOpportunityCard({
  analysis,
  draggingCard,
  deletingAnalysisId,
  isPending,
  setDraggingCard,
  setDropTargetColumnId,
  setMoveError,
  onDelete,
  onApprove,
  onReject
}: {
  analysis: OpportunityPipelineCardState;
  draggingCard: { id: string; kind: BoardCardState["kind"] } | null;
  deletingAnalysisId: string | null;
  isPending: boolean;
  setDraggingCard: (value: { id: string; kind: BoardCardState["kind"] } | null) => void;
  setDropTargetColumnId: (value: string | null) => void;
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
  const decisionGridClass = showApprove && showReject ? "grid-cols-2" : "grid-cols-1";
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
        setDraggingCard({
          id: analysis.id,
          kind: "analysis"
        });
        setMoveError(null);
      }}
      onDragEnd={() => {
        setDraggingCard(null);
        setDropTargetColumnId(null);
      }}
      className={cn(
        "rounded-xl border border-[#E5E7EB] bg-white px-3 py-3 shadow-[0_8px_24px_-20px_rgba(15,23,42,0.35)] transition-shadow hover:shadow-[0_14px_28px_-22px_rgba(15,23,42,0.38)]",
        accent.card,
        draggingCard?.id === analysis.id && draggingCard.kind === "analysis" && "opacity-70"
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
              Dados em análise
            </span>
          ) : null}
        </div>

        <p className="mt-2 line-clamp-2 text-sm font-semibold text-[#0B0F1A]">{displayTitle}</p>
        {objectPreview ? (
          <p className="mt-1 line-clamp-2 text-xs leading-5 text-[#475467]">{objectPreview}</p>
        ) : null}
        {analysis.isProcessing ? (
          <p className="mt-2 rounded-lg border border-[#DBEAFE] bg-[#F8FBFF] px-2.5 py-2 text-[11px] font-medium text-[#1D4ED8]">
            Os dados do edital ainda estão sendo analisados. A análise completa aparecerá automaticamente quando terminar.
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

function ManualPipelineCard({
  card,
  draggingCard,
  deletingManualCardId,
  editingManualCardId,
  draft,
  isPending,
  setDraggingCard,
  setDropTargetColumnId,
  onStartEdit,
  onCancelEdit,
  onDraftChange,
  onSave,
  onDelete
}: {
  card: ManualPipelineCardState;
  draggingCard: { id: string; kind: BoardCardState["kind"] } | null;
  deletingManualCardId: string | null;
  editingManualCardId: string | null;
  draft: DraftManualCard;
  isPending: boolean;
  setDraggingCard: (value: { id: string; kind: BoardCardState["kind"] } | null) => void;
  setDropTargetColumnId: (value: string | null) => void;
  onStartEdit: () => void;
  onCancelEdit: () => void;
  onDraftChange: (draft: DraftManualCard) => void;
  onSave: (draft: DraftManualCard) => void;
  onDelete: () => void;
}) {
  const isEditing = editingManualCardId === card.id;

  return (
    <article
      draggable={!isPending && !isEditing}
      onDragStart={(event) => {
        if (isPending || isEditing) {
          event.preventDefault();
          return;
        }

        event.dataTransfer.effectAllowed = "move";
        event.dataTransfer.setData("text/plain", card.id);
        setDraggingCard({
          id: card.id,
          kind: "manual"
        });
      }}
      onDragEnd={() => {
        setDraggingCard(null);
        setDropTargetColumnId(null);
      }}
      className={cn(
        "rounded-xl border border-[#D6BBFB] bg-[#FCFAFF] px-3 py-3 shadow-[0_8px_24px_-20px_rgba(15,23,42,0.35)]",
        draggingCard?.id === card.id && draggingCard.kind === "manual" && "opacity-70"
      )}
    >
      {isEditing ? (
        <ManualCardEditor
          title={draft.title}
          description={draft.description}
          onTitleChange={(value) => onDraftChange({ ...draft, title: value })}
          onDescriptionChange={(value) => onDraftChange({ ...draft, description: value })}
          onCancel={onCancelEdit}
          onSave={() => onSave(draft)}
          isPending={isPending}
          saveLabel="Salvar card"
        />
      ) : (
        <>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.14em] text-[#7A5AF8]">
              <StickyNote className="h-3.5 w-3.5" />
              Card manual
            </div>
            <div className="flex items-center gap-1">
              <button
                type="button"
                disabled={isPending}
                onClick={onStartEdit}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#E9D7FE] bg-white text-[#7A5AF8] hover:bg-[#F4EBFF] disabled:cursor-not-allowed disabled:opacity-50"
                title="Editar card"
              >
                <Pencil className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                disabled={isPending || deletingManualCardId === card.id}
                onClick={onDelete}
                className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[#FECACA] bg-white text-[#DC2626] hover:bg-[#FEF2F2] disabled:cursor-not-allowed disabled:opacity-50"
                title="Excluir card"
              >
                <Trash2 className="h-3.5 w-3.5" />
              </button>
            </div>
          </div>

          <div className="mt-3 flex items-center gap-1 text-[11px] text-[#6941C6]">
            <GripVertical className="h-3.5 w-3.5" />
            Arraste para reorganizar sua operação
          </div>
          <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">{card.title}</p>
          {card.description ? (
            <p className="mt-1 whitespace-pre-wrap text-xs leading-5 text-[#475467]">
              {card.description}
            </p>
          ) : (
            <p className="mt-1 text-xs text-[#98A2B3]">
              Sem descrição. Use este card para lembrar um próximo passo interno.
            </p>
          )}
          <div className="mt-3 text-[11px] text-[#6941C6]">
            Atualizado em {formatDateTime(card.updatedAt)}
          </div>
        </>
      )}
    </article>
  );
}

function ManualCardEditor({
  title,
  description,
  onTitleChange,
  onDescriptionChange,
  onCancel,
  onSave,
  isPending,
  saveLabel
}: {
  title: string;
  description: string;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
  isPending: boolean;
  saveLabel: string;
}) {
  return (
    <div className="mb-3 rounded-xl border border-[#D6BBFB] bg-white p-3">
      <div className="space-y-2">
        <input
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder="Ex.: Separar documentos do balanço"
          className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0B0F1A] outline-none transition focus:border-[#7A5AF8]"
          maxLength={120}
        />
        <textarea
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          placeholder="Detalhe o que precisa ser feito, por quem ou qual pendência ainda falta."
          className="min-h-[90px] w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0B0F1A] outline-none transition focus:border-[#7A5AF8]"
          maxLength={1000}
        />
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={onCancel}
          className="h-8 gap-1 border border-[#E5E7EB] bg-white px-3 text-xs text-[#475467]"
        >
          <X className="h-3.5 w-3.5" />
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={isPending}
          onClick={onSave}
          className="h-8 gap-1 bg-[#7A5AF8] px-3 text-xs text-white hover:bg-[#6941C6]"
        >
          <Save className="h-3.5 w-3.5" />
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}

function ColumnEditor({
  title,
  description,
  onTitleChange,
  onDescriptionChange,
  onCancel,
  onSave,
  isPending,
  saveLabel
}: {
  title: string;
  description: string;
  onTitleChange: (value: string) => void;
  onDescriptionChange: (value: string) => void;
  onCancel: () => void;
  onSave: () => void;
  isPending: boolean;
  saveLabel: string;
}) {
  return (
    <div className="rounded-xl border border-[#E9D7FE] bg-[#FCFAFF] p-3">
      <div className="space-y-2">
        <input
          value={title}
          onChange={(event) => onTitleChange(event.target.value)}
          placeholder="Ex.: Aguardando documentos"
          className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0B0F1A] outline-none transition focus:border-[#7A5AF8]"
          maxLength={60}
        />
        <input
          value={description}
          onChange={(event) => onDescriptionChange(event.target.value)}
          placeholder="Ex.: Pendências internas ou validações comerciais"
          className="w-full rounded-lg border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#0B0F1A] outline-none transition focus:border-[#7A5AF8]"
          maxLength={160}
        />
      </div>
      <div className="mt-3 flex items-center justify-end gap-2">
        <Button
          type="button"
          variant="ghost"
          size="sm"
          disabled={isPending}
          onClick={onCancel}
          className="h-8 gap-1 border border-[#E5E7EB] bg-white px-3 text-xs text-[#475467]"
        >
          <X className="h-3.5 w-3.5" />
          Cancelar
        </Button>
        <Button
          type="button"
          size="sm"
          disabled={isPending}
          onClick={onSave}
          className="h-8 gap-1 bg-[#7A5AF8] px-3 text-xs text-white hover:bg-[#6941C6]"
        >
          <Save className="h-3.5 w-3.5" />
          {saveLabel}
        </Button>
      </div>
    </div>
  );
}

function moveAnalysisItemToStage(input: {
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

function compareBoardCards(left: BoardCardState, right: BoardCardState) {
  if (left.kind === "analysis" && right.kind === "analysis") {
    return comparePipelineCards(left, right);
  }

  if (left.kind === "manual" && right.kind === "manual") {
    return new Date(right.updatedAt).getTime() - new Date(left.updatedAt).getTime();
  }

  return left.kind === "manual" ? -1 : 1;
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
