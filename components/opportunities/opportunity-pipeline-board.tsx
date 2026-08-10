"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  ArrowRight,
  Building2,
  Calendar,
  CheckCircle2,
  ChevronDown,
  Clock,
  DollarSign,
  Filter,
  GripVertical,
  LayoutGrid,
  List,
  Loader2,
  MoreHorizontal,
  Paperclip,
  Search,
  Sparkles,
  TrendingUp,
  X
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { FeedbackModal } from "@/components/opportunities/feedback-modal";
import { formatCurrencyBRL } from "@/lib/format";
import {
  resolveDecisionLabel,
  sanitizeOpportunityDisplayName,
  type ExecutiveStatusValue
} from "@/lib/opportunity-display";
import {
  normalizeOpportunityPipelineStage,
  type OpportunityPipelineStage
} from "@/lib/opportunity-pipeline";
import { cn } from "@/lib/utils";

// ─── Types ───────────────────────────────────────────────────────────────────

export type OpportunityPipelineBoardItem = {
  id: string;
  caseName: string;
  editalNumber: string;
  pncpControlNumber: string | null;
  agency: string;
  procurementObject: string | null;
  sessionDate: string;
  effectiveEventDate?: string;
  displaySessionDate: string;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  opportunityPipelineStage: string | null;
  hasPendingProposal?: boolean;
  hasActiveBidAutomation?: boolean;
  attachmentsCount?: number;
  opportunityAssessment: {
    commercialScore: number | null;
    estimatedTotalValueCents: number | null;
    executiveStatus: ExecutiveStatusValue;
    submissionMethod: "ONLINE" | "EMAIL" | "IN_PERSON" | "UNKNOWN" | null;
    submissionUrl: string | null;
    submissionEmail: string | null;
    submissionInstructions: string | null;
  } | null;
  aiFinalDecision?: string | null;
  isProcessing?: boolean;
};

export type OpportunityPipelineCardState = Omit<
  OpportunityPipelineBoardItem,
  "opportunityPipelineStage"
> & {
  stage: OpportunityPipelineStage;
};

type DecisionStageId =
  | "EM_ANALISE"
  | "VAMOS_PARTICIPAR"
  | "PROPOSTA_ENVIADA"
  | "AGUARDANDO_RESULTADO"
  | "GANHA"
  | "EM_EXECUCAO";

// ─── Constants ───────────────────────────────────────────────────────────────

export const DECISION_STAGE_TO_PIPELINE_STAGE: Record<
  DecisionStageId,
  OpportunityPipelineStage
> = {
  EM_ANALISE: "EM_ANALISE",
  VAMOS_PARTICIPAR: "APROVADA",
  PROPOSTA_ENVIADA: "PROPOSTA_ENVIADA",
  AGUARDANDO_RESULTADO: "RESULTADO_LICITACAO",
  GANHA: "GANHA",
  EM_EXECUCAO: "EM_ENTREGA"
};

const DECISION_STAGES: Array<{
  id: DecisionStageId;
  title: string;
  accent: string;
}> = [
  { id: "EM_ANALISE", title: "Em Análise", accent: "border-t-amber-400" },
  { id: "VAMOS_PARTICIPAR", title: "Vamos Participar", accent: "border-t-emerald-400" },
  { id: "PROPOSTA_ENVIADA", title: "Proposta Enviada", accent: "border-t-blue-400" },
  { id: "AGUARDANDO_RESULTADO", title: "Aguardando Resultado", accent: "border-t-violet-400" },
  { id: "GANHA", title: "Ganha", accent: "border-t-teal-400" },
  { id: "EM_EXECUCAO", title: "Em Execução", accent: "border-t-cyan-400" }
];

export const MANUAL_STAGE_OPTIONS: Array<{
  id: DecisionStageId;
  label: string;
  targetStage: OpportunityPipelineStage;
}> = DECISION_STAGES.map((stage) => ({
  id: stage.id,
  label: stage.title,
  targetStage: DECISION_STAGE_TO_PIPELINE_STAGE[stage.id]
}));

// ─── Helpers ─────────────────────────────────────────────────────────────────

function mapInitialPipelineItems(
  initialItems: OpportunityPipelineBoardItem[]
): OpportunityPipelineCardState[] {
  return initialItems.map((item) => ({
    ...item,
    stage: normalizeOpportunityPipelineStage(item.opportunityPipelineStage)
  }));
}

function resolveDecisionStage(item: OpportunityPipelineCardState): DecisionStageId {
  if (item.stage === "GANHA" || item.status === "COMPLETED") return "GANHA";
  if (
    item.stage === "EM_ENTREGA" ||
    item.stage === "CONTRATADA" ||
    item.stage === "HOMOLOGADA" ||
    item.stage === "FINALIZADA"
  )
    return "EM_EXECUCAO";
  if (item.stage === "RESULTADO_LICITACAO") return "AGUARDANDO_RESULTADO";
  if (item.stage === "PROPOSTA_ENVIADA") return "PROPOSTA_ENVIADA";
  if (
    item.stage === "APROVADA" ||
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  )
    return "VAMOS_PARTICIPAR";
  if (item.stage === "ACOMPANHAMENTO") return "AGUARDANDO_RESULTADO";
  return "EM_ANALISE";
}

function buildCardTitle(
  item: Pick<OpportunityPipelineBoardItem, "caseName" | "editalNumber" | "procurementObject" | "agency">
) {
  return sanitizeOpportunityDisplayName({
    caseName: item.caseName,
    editalNumber: item.editalNumber,
    procurementObject: item.procurementObject,
    agency: item.agency,
    maxLength: 72
  });
}

function computeRank(item: OpportunityPipelineCardState): number {
  const value = item.opportunityAssessment?.estimatedTotalValueCents ?? 0;
  const valueScore = Math.min(40, Math.log10(Math.max(value / 100, 1)) * 8.5);
  const score = item.opportunityAssessment?.commercialScore ?? 40;
  const executiveBonus =
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
      ? 18
      : item.opportunityAssessment?.executiveStatus === "ENTRAR_COM_CAUTELA"
        ? 8
        : item.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
          ? -20
          : 0;
  return valueScore + score * 0.42 + executiveBonus;
}

function resolveRiskLabel(risk: "LOW" | "MEDIUM" | "HIGH"): string {
  if (risk === "LOW") return "Baixo";
  if (risk === "MEDIUM") return "Médio";
  return "Alto";
}

// ─── Main Component ──────────────────────────────────────────────────────────

export function OpportunityPipelineBoard({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const router = useRouter();

  const [items, setItems] = useState<OpportunityPipelineCardState[]>(() =>
    mapInitialPipelineItems(initialItems)
  );
  const [query, setQuery] = useState("");
  const [viewMode, setViewMode] = useState<"board" | "list">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("pipeline-view-mode");
      if (saved === "list" || saved === "board") return saved;
    }
    return "board";
  });
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [updatingStageId, setUpdatingStageId] = useState<string | null>(null);
  const [toast, setToast] = useState<{
    message: string;
    type: "success" | "error" | "info";
  } | null>(null);
  const [feedbackModal, setFeedbackModal] = useState<{
    analysisId: string;
    targetStage: OpportunityPipelineStage;
    itemName: string;
  } | null>(null);

  useEffect(() => {
    localStorage.setItem("pipeline-view-mode", viewMode);
  }, [viewMode]);

  useEffect(() => {
    setItems(mapInitialPipelineItems(initialItems));
  }, [initialItems]);

  const toastTimerRef = useRef<NodeJS.Timeout | null>(null);

  const showToast = useCallback(
    (message: string, type: "success" | "error" | "info" = "info") => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      setToast({ message, type });
      toastTimerRef.current = setTimeout(() => setToast(null), 3000);
    },
    []
  );

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  const activeItems = useMemo(
    () =>
      items
        .filter((item) => item.stage !== "DESCARTADA")
        .sort((a, b) => computeRank(b) - computeRank(a)),
    [items]
  );

  const visibleItems = useMemo(() => {
    const term = query.trim().toLowerCase();
    if (!term) return activeItems;
    return activeItems.filter((item) => {
      const haystack = [item.editalNumber, item.caseName, item.agency, item.procurementObject ?? ""]
        .join(" ")
        .toLowerCase();
      return haystack.includes(term);
    });
  }, [query, activeItems]);

  const groupedItems = useMemo(() => {
    const groups = Object.fromEntries(
      DECISION_STAGES.map((s) => [s.id, [] as OpportunityPipelineCardState[]])
    ) as Record<DecisionStageId, OpportunityPipelineCardState[]>;
    for (const item of visibleItems) {
      groups[resolveDecisionStage(item)].push(item);
    }
    return groups;
  }, [visibleItems]);

  const selectedItem = useMemo(
    () => activeItems.find((item) => item.id === selectedId) ?? null,
    [activeItems, selectedId]
  );

  // ─── Stage transition logic ──────────────────────────────────────────────────

  const updatePipelineStage = async (
    analysisId: string,
    targetStage: OpportunityPipelineStage,
    options: { refresh?: boolean } = {}
  ): Promise<boolean> => {
    const previousItems = [...items];
    setUpdatingStageId(analysisId);

    setItems((prev) =>
      prev.map((item) =>
        item.id === analysisId ? { ...item, stage: targetStage } : item
      )
    );

    try {
      const response = await fetch(
        `/api/opportunities/${analysisId}/pipeline-stage`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: targetStage })
        }
      );

      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as {
          error?: string;
        } | null;
        throw new Error(
          payload?.error ?? "Falha ao atualizar a decisão estratégica."
        );
      }

      if ((options.refresh ?? true) && targetStage !== "DESCARTADA") {
        router.refresh();
      }
      return true;
    } catch (error) {
      setItems(previousItems);
      showToast(
        error instanceof Error
          ? error.message
          : "Falha ao atualizar a decisão estratégica.",
        "error"
      );
      return false;
    } finally {
      setUpdatingStageId(null);
    }
  };

  const handleFeedbackDone = async (
    analysisId: string,
    targetStage: OpportunityPipelineStage,
    result: string | null,
    reason: string | null
  ) => {
    setFeedbackModal(null);
    if (result) {
      const resultLabel =
        result === "GANHOU"
          ? "Ganhamos!"
          : result === "PERDEU"
            ? "Perdemos"
            : result === "SEM_RESULTADO"
              ? "Sem resultado"
              : "Não participamos";
      showToast(
        `Resultado registrado: ${resultLabel}`,
        result === "GANHOU" ? "success" : result === "PERDEU" ? "error" : "info"
      );
      void fetch(`/api/opportunities/${analysisId}/feedback`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          participated: result !== "NAO_PARTICIPOU",
          result,
          reason
        })
      }).catch(() => undefined);
    }
    await updatePipelineStage(analysisId, targetStage);
  };

  const handleStrategicAction = async (
    analysisId: string,
    targetStage: OpportunityPipelineStage
  ) => {
    if (targetStage === "GANHA") {
      const item = items.find((candidate) => candidate.id === analysisId);
      setFeedbackModal({
        analysisId,
        targetStage,
        itemName: item ? buildCardTitle(item) : "esta licitação"
      });
      return;
    }
    return updatePipelineStage(analysisId, targetStage);
  };

  const handleDropOnStage = (stageId: DecisionStageId, droppedId: string | null) => {
    const analysisId = droppedId ?? draggingId;
    if (!analysisId) return;
    void handleStrategicAction(analysisId, DECISION_STAGE_TO_PIPELINE_STAGE[stageId]);
    setDraggingId(null);
  };

  const handleIgnore = async (analysisId: string) => {
    const confirmed = window.confirm("Deseja realmente ignorar esta licitação?");
    if (!confirmed) return;
    await updatePipelineStage(analysisId, "DESCARTADA");
    setDrawerOpen(false);
    setSelectedId(null);
    showToast("Licitação ignorada", "info");
  };

  const openDrawer = (id: string) => {
    setSelectedId(id);
    setDrawerOpen(true);
  };

  const closeDrawer = () => {
    setDrawerOpen(false);
    setSelectedId(null);
  };

  // ─── Render ────────────────────────────────────────────────────────────────────

  return (
    <div className="min-h-full bg-muted/50 px-4 pb-6 pt-6 text-foreground sm:px-6">
      {/* Toast */}
      {toast && (
        <div
          className={cn(
            "fixed bottom-4 right-4 z-[100] rounded-2xl border px-4 py-3 shadow-xl",
            toast.type === "success" && "border-emerald-200 bg-emerald-50 text-emerald-700",
            toast.type === "error" && "border-rose-200 bg-rose-50 text-rose-700",
            toast.type === "info" && "border-blue-200 bg-blue-50 text-blue-700"
          )}
        >
          <p className="text-sm font-medium">{toast.message}</p>
        </div>
      )}

      {/* Header */}
      <div className="mx-auto w-full">
        <header className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <h1 className="text-xl font-bold tracking-tight text-foreground">
              Minhas Licitações
            </h1>
          </div>

          <div className="flex items-center gap-2">
            <label className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
              <input
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar licitações..."
                aria-label="Buscar licitações"
                className="h-9 w-[240px] rounded-xl border border-border bg-background pl-9 pr-3 text-sm outline-none placeholder:text-muted-foreground transition-all focus:border-blue-400 focus:ring-2 focus:ring-blue-100"
              />
              {query && (
                <button
                  type="button"
                  onClick={() => setQuery("")}
                  className="absolute right-2 top-1/2 -translate-y-1/2 text-muted-foreground hover:text-foreground"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </label>

            <div className="flex items-center rounded-xl border border-border bg-background">
              <button
                type="button"
                onClick={() => setViewMode("board")}
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-l-xl transition-all duration-200",
                  viewMode === "board"
                    ? "bg-blue-50 text-blue-600"
                    : "text-muted-foreground hover:text-foreground"
                )}
                aria-label="Visualização em board"
              >
                <LayoutGrid className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={cn(
                  "flex h-9 w-9 items-center justify-center rounded-r-xl transition-all duration-200",
                  viewMode === "list"
                    ? "bg-blue-50 text-blue-600"
                    : "text-muted-foreground hover:text-foreground"
                )}
                aria-label="Visualização em lista"
              >
                <List className="h-4 w-4" />
              </button>
            </div>
          </div>
        </header>

        {/* Board View */}
        {viewMode === "board" ? (
          <div className="space-y-3">
            {/* Primeira fileira: EM_ANALISE, VAMOS_PARTICIPAR, PROPOSTA_ENVIADA */}
            <div className="grid grid-cols-3 gap-4">
              {DECISION_STAGES.slice(0, 3).map((stage) => (
                <BoardColumn
                  key={stage.id}
                  stage={stage}
                  items={groupedItems[stage.id]}
                  draggingId={draggingId}
                  updatingStageId={updatingStageId}
                  onDragStart={setDraggingId}
                  onDrop={(droppedId) => handleDropOnStage(stage.id, droppedId)}
                  onCardClick={openDrawer}
                />
              ))}
            </div>
            {/* Segunda fileira: AGUARDANDO_RESULTADO, GANHA, EM_EXECUCAO */}
            <div className="grid grid-cols-3 gap-4">
              {DECISION_STAGES.slice(3, 6).map((stage) => (
                <BoardColumn
                  key={stage.id}
                  stage={stage}
                  items={groupedItems[stage.id]}
                  draggingId={draggingId}
                  updatingStageId={updatingStageId}
                  onDragStart={setDraggingId}
                  onDrop={(droppedId) => handleDropOnStage(stage.id, droppedId)}
                  onCardClick={openDrawer}
                />
              ))}
            </div>
          </div>
        ) : (
          /* List View */
          <div className="space-y-1">
            {DECISION_STAGES.map((stage) => {
              const stageItems = groupedItems[stage.id];
              if (stageItems.length === 0) return null;
              return (
                <div key={stage.id} className="mb-5">
                  <div className={cn("mb-2 flex items-center gap-2 border-t-2 pt-2", stage.accent)}>
                    <span className="text-sm font-medium text-foreground">
                      {stage.title}
                    </span>
                    <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-medium tabular-nums text-muted-foreground">
                      {stageItems.length}
                    </span>
                  </div>
                  <div className="space-y-1">
                    {stageItems.map((item) => (
                      <ListRow
                        key={item.id}
                        item={item}
                        isUpdating={updatingStageId === item.id}
                        onClick={() => openDrawer(item.id)}
                      />
                    ))}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Detail Drawer */}
      {drawerOpen && selectedItem && (
        <DetailDrawer
          item={selectedItem}
          updatingStageId={updatingStageId}
          onClose={closeDrawer}
          onMoveStage={(targetStage) =>
            void handleStrategicAction(selectedItem.id, targetStage)
          }
          onIgnore={() => void handleIgnore(selectedItem.id)}
        />
      )}

      {/* Feedback Modal */}
      {feedbackModal && (
        <FeedbackModal
          analysisId={feedbackModal.analysisId}
          targetStage={feedbackModal.targetStage}
          itemName={feedbackModal.itemName}
          onDone={(result, reason) =>
            void handleFeedbackDone(
              feedbackModal.analysisId,
              feedbackModal.targetStage,
              result,
              reason
            )
          }
          onSkip={() =>
            void handleFeedbackDone(
              feedbackModal.analysisId,
              feedbackModal.targetStage,
              null,
              null
            )
          }
        />
      )}
    </div>
  );
}

// ─── Board Column ────────────────────────────────────────────────────────────

function BoardColumn({
  stage,
  items,
  draggingId,
  updatingStageId,
  onDragStart,
  onDrop,
  onCardClick
}: {
  stage: { id: DecisionStageId; title: string; accent: string };
  items: OpportunityPipelineCardState[];
  draggingId: string | null;
  updatingStageId: string | null;
  onDragStart: (id: string) => void;
  onDrop: (droppedId: string | null) => void;
  onCardClick: (id: string) => void;
}) {
  const [dragOver, setDragOver] = useState(false);

  return (
    <div
      className={cn(
        "flex min-w-0 flex-col rounded-2xl border border-border bg-background/60 transition-all duration-200",
        dragOver && "border-blue-300 bg-blue-50/50 shadow-md"
      )}
      onDragOver={(e) => {
        e.preventDefault();
        setDragOver(true);
      }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault();
        setDragOver(false);
        const droppedId = e.dataTransfer.getData("text/plain") || null;
        onDrop(droppedId);
      }}
    >
      {/* Column Header */}
      <div className={cn("border-t-2 px-3 pb-2 pt-3", stage.accent)}>
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-foreground">{stage.title}</span>
          <span className="rounded-full bg-muted px-2 py-0.5 text-xs font-semibold tabular-nums text-muted-foreground">
            {items.length}
          </span>
        </div>
      </div>

      {/* Cards */}
      <div className="flex flex-1 flex-col gap-2 overflow-y-auto px-2 pb-2" style={{ maxHeight: "calc(100vh - 200px)" }}>
        {items.length === 0 ? (
          <p className="py-8 text-center text-xs text-muted-foreground">
            Nenhuma licitação
          </p>
        ) : (
          items.map((item) => (
            <BoardCard
              key={item.id}
              item={item}
              isDragging={draggingId === item.id}
              isUpdating={updatingStageId === item.id}
              onDragStart={() => onDragStart(item.id)}
              onClick={() => onCardClick(item.id)}
            />
          ))
        )}
      </div>
    </div>
  );
}

// ─── Board Card ──────────────────────────────────────────────────────────────

function BoardCard({
  item,
  isDragging,
  isUpdating,
  onDragStart,
  onClick
}: {
  item: OpportunityPipelineCardState;
  isDragging: boolean;
  isUpdating: boolean;
  onDragStart: () => void;
  onClick: () => void;
}) {
  const title = buildCardTitle(item);
  const value = item.opportunityAssessment?.estimatedTotalValueCents;
  const riskColor = {
    LOW: "bg-emerald-100 text-emerald-700 border-emerald-200",
    MEDIUM: "bg-amber-100 text-amber-700 border-amber-200",
    HIGH: "bg-rose-100 text-rose-700 border-rose-200"
  }[item.overallRisk];

  const riskLabel = {
    LOW: "Baixo",
    MEDIUM: "Médio",
    HIGH: "Alto"
  }[item.overallRisk];

  return (
    <div
      draggable
      onDragStart={(e) => {
        e.dataTransfer.setData("text/plain", item.id);
        onDragStart();
      }}
      onClick={onClick}
      className={cn(
        "group cursor-pointer rounded-xl border bg-background p-5 shadow-sm transition-all duration-200 hover:shadow-lg min-h-[140px]",
        isDragging && "opacity-50 scale-95",
        isUpdating && "pointer-events-none opacity-60",
        item.overallRisk === "HIGH" && "border-rose-200 hover:border-rose-300",
        item.overallRisk === "MEDIUM" && "border-amber-200 hover:border-amber-300",
        item.overallRisk === "LOW" && "border-emerald-200 hover:border-emerald-300"
      )}
    >
      {isUpdating && (
        <div className="mb-2 flex items-center gap-1.5 text-xs text-muted-foreground">
          <Loader2 className="h-3 w-3 animate-spin" />
          Movendo...
        </div>
      )}

      {/* Linha 1: Título + Risco */}
      <div className="flex items-start justify-between gap-2 mb-3">
        <p className="text-sm font-semibold leading-snug text-foreground flex-1">
          {title}
        </p>
        <span className={cn("text-xs font-semibold px-2 py-1 rounded-full border shrink-0", riskColor)}>
          {riskLabel}
        </span>
      </div>

      {/* Linha 2: Órgão */}
      <div className="flex items-center gap-1.5 text-sm text-muted-foreground mb-3">
        <Building2 className="h-4 w-4 shrink-0" />
        <span className="truncate font-medium">{item.agency}</span>
      </div>

      {/* Linha 3: Valor + Data + Anexos */}
      <div className="flex items-center justify-between gap-3 pt-2 border-t border-border">
        <div className="flex items-center gap-2">
          {value ? (
            <span className="text-sm font-bold text-blue-600 tabular-nums">
              {formatCurrencyBRL(value)}
            </span>
          ) : (
            <span className="text-xs text-muted-foreground">Valor não informado</span>
          )}
        </div>
        <div className="flex items-center gap-2">
          {item.attachmentsCount && item.attachmentsCount > 0 && (
            <span className="flex items-center gap-1 text-blue-600 text-xs">
              <Paperclip className="h-3.5 w-3.5" />
              {item.attachmentsCount}
            </span>
          )}
          <span className="flex items-center gap-1 text-xs text-muted-foreground">
            <Calendar className="h-3.5 w-3.5" />
            {item.displaySessionDate}
          </span>
        </div>
      </div>
    </div>
  );
}

// ─── List Row ────────────────────────────────────────────────────────────────

function ListRow({
  item,
  isUpdating,
  onClick
}: {
  item: OpportunityPipelineCardState;
  isUpdating: boolean;
  onClick: () => void;
}) {
  const title = buildCardTitle(item);
  const value = item.opportunityAssessment?.estimatedTotalValueCents;

  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-4 rounded-xl border border-transparent bg-background px-4 py-3 text-left transition-all duration-200 hover:border-border hover:shadow-sm",
        isUpdating && "pointer-events-none opacity-60"
      )}
    >
      <GripVertical className="h-4 w-4 shrink-0 text-muted-foreground" />

      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium text-foreground">{title}</p>
        <p className="mt-0.5 truncate text-xs text-muted-foreground">{item.agency}</p>
      </div>

      <div className="flex shrink-0 items-center gap-4 text-xs text-muted-foreground">
        {item.attachmentsCount && item.attachmentsCount > 0 ? (
          <span className="flex items-center gap-1 text-blue-600">
            <Paperclip className="h-3 w-3" />
            {item.attachmentsCount}
          </span>
        ) : null}
        {value ? (
          <span className="font-semibold tabular-nums text-blue-600">
            {formatCurrencyBRL(value)}
          </span>
        ) : null}
        <span className="flex items-center gap-1">
          <Calendar className="h-3 w-3" />
          {item.displaySessionDate}
        </span>
      </div>

      {isUpdating && <Loader2 className="h-4 w-4 shrink-0 animate-spin text-muted-foreground" />}
    </button>
  );
}

// ─── Detail Drawer ───────────────────────────────────────────────────────────

function DetailDrawer({
  item,
  updatingStageId,
  onClose,
  onMoveStage,
  onIgnore
}: {
  item: OpportunityPipelineCardState;
  updatingStageId: string | null;
  onClose: () => void;
  onMoveStage: (stage: OpportunityPipelineStage) => void;
  onIgnore: () => void;
}) {
  const title = buildCardTitle(item);
  const value = item.opportunityAssessment?.estimatedTotalValueCents;
  const decision = resolveDecisionLabel(
    item.opportunityAssessment?.commercialScore ?? null,
    item.opportunityAssessment?.executiveStatus
  );
  const currentStageId = resolveDecisionStage(item);
  const isUpdating = updatingStageId === item.id;

  return (
    <>
      {/* Backdrop */}
      <div
        className="fixed inset-0 z-40 bg-black/20 backdrop-blur-[2px]"
        onClick={onClose}
        aria-hidden
      />

      {/* Drawer */}
      <aside
        role="dialog"
        aria-modal="true"
        aria-label="Detalhe da licitação"
        className="fixed right-0 top-0 z-50 flex h-full w-full max-w-[420px] flex-col border-l border-border bg-background shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-start justify-between border-b border-border px-5 py-4">
          <div className="min-w-0 flex-1 pr-3">
            <h2 className="text-sm font-bold leading-snug text-foreground">
              {title}
            </h2>
            <p className="mt-1 truncate text-xs text-muted-foreground">
              {item.agency}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-muted-foreground hover:bg-muted hover:text-foreground transition-colors"
            aria-label="Fechar"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 overflow-y-auto px-5 py-5">
          <dl className="space-y-4">
            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Valor estimado
              </dt>
              <dd className="mt-1 text-sm font-semibold tabular-nums text-foreground">
                {value ? formatCurrencyBRL(value) : "Não informado"}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Data da sessão
              </dt>
              <dd className="mt-1 text-sm text-foreground">
                {item.displaySessionDate}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Nível de risco
              </dt>
              <dd
                className={cn(
                  "mt-1 text-sm font-medium",
                  item.overallRisk === "LOW" && "text-emerald-600",
                  item.overallRisk === "MEDIUM" && "text-amber-600",
                  item.overallRisk === "HIGH" && "text-rose-600"
                )}
              >
                {resolveRiskLabel(item.overallRisk)}
              </dd>
            </div>

            <div>
              <dt className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                Decisão
              </dt>
              <dd
                className={cn(
                  "mt-1 text-sm font-medium",
                  decision.tone === "success" && "text-emerald-600",
                  decision.tone === "warning" && "text-amber-600",
                  decision.tone === "danger" && "text-rose-600",
                  decision.tone === "neutral" && "text-muted-foreground"
                )}
              >
                {decision.label}
              </dd>
            </div>
          </dl>

          {/* Move to stage */}
          <div className="mt-6 border-t border-border pt-5">
            <label className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
              Mover para
            </label>
            <select
              disabled={isUpdating}
              value={currentStageId}
              onChange={(e) => {
                const option = MANUAL_STAGE_OPTIONS.find(
                  (o) => o.id === e.target.value
                );
                if (option) onMoveStage(option.targetStage);
              }}
              className="mt-2 h-9 w-full rounded-xl border border-border bg-background px-3 text-sm text-foreground outline-none transition-all focus:border-blue-400 focus:ring-2 focus:ring-blue-100 disabled:opacity-50"
            >
              {MANUAL_STAGE_OPTIONS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
            {isUpdating && (
              <p className="mt-2 flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" />
                Atualizando...
              </p>
            )}
          </div>
        </div>

        {/* Footer actions */}
        <div className="flex flex-col gap-2 border-t border-border px-5 py-4">
          <Button variant="default" size="sm" className="w-full" asChild>
            <Link href={`/opportunities/${item.id}` as Route}>
              Ver análise completa
            </Link>
          </Button>
          <Button variant="outline" size="sm" className="w-full" asChild>
            <Link href={`/opportunities/${item.id}/proposal` as Route}>
              Criar proposta
            </Link>
          </Button>
          <Button
            variant="ghost"
            size="sm"
            className="w-full rounded-lg text-muted-foreground hover:text-rose-600"
            onClick={onIgnore}
          >
            Ignorar
          </Button>
        </div>
      </aside>
    </>
  );
}
