"use client";
/* eslint-disable react-hooks/set-state-in-effect */

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Banknote,
  Bell,
  Building2,
  Calendar,
  CalendarPlus,
  CheckCircle2,
  CircleAlert,
  Download,
  FilePlus2,
  FileText,
  Filter,
  LayoutGrid,
  ListFilter,
  Loader2,
  Search,
  SearchCheck,
  ShieldAlert,
  Star,
  Target,
  TrendingUp,
  Users,
  X
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { useViewportLayout } from "@/components/opportunities/use-viewport-layout";
import { AiRiskAlerts } from "@/components/opportunities/ai-risk-alerts";
import { formatCurrencyBRL } from "@/lib/format";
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
import { useDebounce } from "@/lib/hooks/use-debounce";
import type {
  HistoricalPriceResult,
  PriceIntelligenceResult
} from "@/server/services/radar/price-intelligence-service";
import type { AnalysisDetailView } from "@/types/view-models";

export type OpportunityPipelineBoardItem = {
  id: string;
  caseName: string;
  editalNumber: string;
  pncpControlNumber: string | null;
  agency: string;
  procurementObject: string | null;
  sessionDate: string;
  displaySessionDate: string;
  status: "OPEN" | "PENDING_REVIEW" | "COMPLETED";
  overallRisk: "LOW" | "MEDIUM" | "HIGH";
  opportunityPipelineStage: string | null;
  hasPendingProposal?: boolean;
  hasActiveBidAutomation?: boolean;
  opportunityAssessment: {
    commercialScore: number | null;
    estimatedTotalValueCents: number | null;
    executiveStatus: ExecutiveStatusValue;
    submissionMethod: "ONLINE" | "EMAIL" | "IN_PERSON" | "UNKNOWN" | null;
    submissionUrl: string | null;
    submissionEmail: string | null;
    submissionInstructions: string | null;
  } | null;
  isProcessing?: boolean;
};

export type OpportunityPipelineCardState = Omit<OpportunityPipelineBoardItem, "opportunityPipelineStage"> & {
  stage: OpportunityPipelineStage;
};

type DecisionStageId =
  | "EM_ANALISE"
  | "VAMOS_PARTICIPAR"
  | "PROPOSTA_PENDENTE"
  | "PARTICIPANDO"
  | "MONITORAMENTO"
  | "FINALIZADAS";

// Mapa de DecisionStageId para OpportunityPipelineStage
export const DECISION_STAGE_TO_PIPELINE_STAGE: Record<DecisionStageId, OpportunityPipelineStage> = {
  EM_ANALISE: "EM_ANALISE",
  VAMOS_PARTICIPAR: "APROVADA",
  PROPOSTA_PENDENTE: "APROVADA",
  PARTICIPANDO: "ACOMPANHAMENTO",
  MONITORAMENTO: "ACOMPANHAMENTO",
  FINALIZADAS: "GANHA"
};

// Constantes de texto
const LABELS = {
  SEM_NUMERO: "Sem número",
  PESQUISAR_LICITACOES: "Buscar licitações...",
  FILTROS: "Filtros",
  ORDENAR: "Ordenar",
  TODAS: "Todas",
  LIMPAR_FILTROS: "Limpar filtros",
  NENHUMA_LICITACAO: "Nenhuma licitação nesta etapa.",
  NENHUMA_ENCONTRADA: "Nenhuma licitação encontrada.",
  ADICIONAR_LICITACAO: "Adicionar licitação",
  SELECIONE_PARA_ABRIR: "Selecione uma licitação para abrir o painel de inteligência.",
  VER_ANALISE_COMPLETA: "Ver análise completa",
  CRIAR_PROPOSTA: "Criar proposta",
  IGNORAR_LICITACAO: "Ignorar licitação",
  SEM_VINCULO_PNCP: "Sem vínculo PNCP para agenda",
  ADICIONAR_AGENDA: "Adicionar à agenda",
  ADICIONADO_AGENDA: "Adicionado à agenda",
  MOVER_LICITACAO: "Mover licitação",
  ARRASTE_COLUNA: "Você também pode arrastar o card para a coluna desejada.",
} as const;

type IntelligencePayload = {
  ok: true;
  analysis: AnalysisDetailView;
};

type CompetitorInsightItem = {
  id: string;
  name: string;
  cnpj: string | null;
  appearances: number;
  wins: number;
  winRate: number;
  recencyLabel: string;
  lastResultLabel: string;
  topAgency: string | null;
  lastSourceUrl: string | null;
  relevanceScore: number;
};

type CompetitorInsightsSummary = {
  competitorsFound: number;
  totalRecordsWithSupplier: number;
  winnersMapped: number;
  items: CompetitorInsightItem[];
};

const DECISION_STAGES: Array<{
  id: DecisionStageId;
  title: string;
  subtitle: string;
  stageNumber: string;
  accent: string;
  surface: string;
}> = [
  {
    id: "EM_ANALISE",
    title: "Em análise",
    subtitle: "Editais em leitura",
    stageNumber: "1.",
    accent: "from-amber-400/22 via-amber-400/8 to-transparent",
    surface: "border-amber-400/20 bg-amber-400/[0.06]"
  },
  {
    id: "VAMOS_PARTICIPAR",
    title: "Vamos participar",
    subtitle: "Decisão positiva",
    stageNumber: "2.",
    accent: "from-emerald-400/22 via-emerald-400/8 to-transparent",
    surface: "border-emerald-400/20 bg-emerald-400/[0.06]"
  },
  {
    id: "PROPOSTA_PENDENTE",
    title: "Proposta pendente",
    subtitle: "Preparar envio",
    stageNumber: "3.",
    accent: "from-blue-400/22 via-blue-400/8 to-transparent",
    surface: "border-blue-400/20 bg-blue-400/[0.06]"
  },
  {
    id: "PARTICIPANDO",
    title: "Participando",
    subtitle: "Disputa ativa",
    stageNumber: "4.",
    accent: "from-violet-400/22 via-violet-400/8 to-transparent",
    surface: "border-violet-400/20 bg-violet-400/[0.06]"
  },
  {
    id: "MONITORAMENTO",
    title: "Monitoramento",
    subtitle: "Acompanhamento",
    stageNumber: "5.",
    accent: "from-cyan-400/22 via-cyan-400/8 to-transparent",
    surface: "border-cyan-400/20 bg-cyan-400/[0.06]"
  },
  {
    id: "FINALIZADAS",
    title: "Finalizadas",
    subtitle: "Resultado registrado",
    stageNumber: "6.",
    accent: "from-teal-400/22 via-teal-400/8 to-transparent",
    surface: "border-teal-400/20 bg-teal-400/[0.06]"
  }
];

// Opções do select "Mover para" usando stages reais
export const MANUAL_STAGE_OPTIONS: Array<{
  id: DecisionStageId;
  label: string;
  targetStage: OpportunityPipelineStage;
}> = DECISION_STAGES.map((stage) => ({
  id: stage.id,
  label: stage.title,
  targetStage: DECISION_STAGE_TO_PIPELINE_STAGE[stage.id]
}));

export function OpportunityPipelineBoard({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const router = useRouter();
  const viewport = useViewportLayout();
  const [items, setItems] = useState<OpportunityPipelineCardState[]>(() =>
    mapInitialPipelineItems(initialItems)
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [panelVisible, setPanelVisible] = useState(false);
  const [query, setQuery] = useState("");
  // Debounce search para evitar recálculos excessivos
  const debouncedQuery = useDebounce(query, 300);
  const [detailDrawerOpen, setDetailDrawerOpen] = useState(false);
  const [detail, setDetail] = useState<AnalysisDetailView | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [updatingStageId, setUpdatingStageId] = useState<string | null>(null);
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [filterOpen, setFilterOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const [filterStage, setFilterStage] = useState<DecisionStageId | "ALL">("ALL");
  const [filterRisk, setFilterRisk] = useState<"ALL" | "LOW" | "MEDIUM" | "HIGH">("ALL");
  const [sortBy, setSortBy] = useState<"rank" | "value" | "date">("rank");
  // Persistir view mode em localStorage
  const [viewMode, setViewMode] = useState<"board" | "list">(() => {
    if (typeof window !== "undefined") {
      const saved = localStorage.getItem("pipeline-view-mode");
      if (saved === "list" || saved === "board") return saved;
    }
    return "board";
  });
  const [feedbackModal, setFeedbackModal] = useState<{
    analysisId: string;
    targetStage: OpportunityPipelineStage;
    itemName: string;
  } | null>(null);

  // Salvar view mode em localStorage quando mudar
  useEffect(() => {
    localStorage.setItem("pipeline-view-mode", viewMode);
  }, [viewMode]);

  // Atualizar items quando initialItems mudar (após refresh do servidor)
  useEffect(() => {
    setItems(mapInitialPipelineItems(initialItems));
  }, [initialItems]);

  useEffect(() => {
    if (!filterOpen && !sortOpen) return;
    function onClickOutside(e: MouseEvent) {
      const target = e.target as HTMLElement;
      if (!target.closest("[data-pipeline-toolbar]")) {
        setFilterOpen(false);
        setSortOpen(false);
      }
    }
    document.addEventListener("mousedown", onClickOutside);
    return () => document.removeEventListener("mousedown", onClickOutside);
  }, [filterOpen, sortOpen]);

  const activeItems = useMemo(
    () => items.filter((item) => item.stage !== "DESCARTADA"),
    [items]
  );

  const rankedItems = useMemo(() => {
    return [...activeItems].sort((left, right) => {
      if (sortBy === "value") {
        const lv = left.opportunityAssessment?.estimatedTotalValueCents ?? 0;
        const rv = right.opportunityAssessment?.estimatedTotalValueCents ?? 0;
        return rv - lv;
      }
      if (sortBy === "date") {
        return new Date(left.sessionDate).getTime() - new Date(right.sessionDate).getTime();
      }
      return computeOpportunityRank(right) - computeOpportunityRank(left);
    });
  }, [activeItems, sortBy]);

  const visibleItems = useMemo(() => {
    const term = debouncedQuery.trim().toLowerCase();
    return rankedItems.filter((item) => {
      if (term) {
        const haystack = [item.editalNumber, item.caseName, item.agency, item.procurementObject ?? ""]
          .join(" ")
          .toLowerCase();
        if (!haystack.includes(term)) return false;
      }
      if (filterStage !== "ALL" && resolveDecisionStage(item) !== filterStage) return false;
      if (filterRisk !== "ALL" && item.overallRisk !== filterRisk) return false;
      return true;
    });
  }, [debouncedQuery, rankedItems, filterStage, filterRisk]);

  const groupedItems = useMemo(() => {
    const groups = Object.fromEntries(
      DECISION_STAGES.map((stage) => [stage.id, [] as OpportunityPipelineCardState[]])
    ) as Record<DecisionStageId, OpportunityPipelineCardState[]>;

    for (const item of visibleItems) {
      groups[resolveDecisionStage(item)].push(item);
    }

    return groups;
  }, [visibleItems]);

  const selectedSummary = rankedItems.find((item) => item.id === selectedId) ?? null;
  const bottomAlerts = useMemo(() => buildPipelineAlerts(rankedItems), [rankedItems]);
  const performanceRows = useMemo(() => buildPerformanceRows(rankedItems), [rankedItems]);

  // Cache local para o intelligence panel
  const [intelligenceCache, setIntelligenceCache] = useState<Record<string, AnalysisDetailView>>({});
  // Debounce do selectedId para evitar fetching excessivo
  const debouncedSelectedId = useDebounce(selectedId, 200);

  useEffect(() => {
    if (!debouncedSelectedId) {
      setDetail(null);
      setDetailError(null);
      setPreviewUrl(null);
      return;
    }

    // Verificar cache primeiro
    if (intelligenceCache[debouncedSelectedId]) {
      setDetail(intelligenceCache[debouncedSelectedId]);
      setPreviewUrl(buildDefaultPreviewUrl(intelligenceCache[debouncedSelectedId]));
      setDetailLoading(false);
      return;
    }

    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError(null);

    void fetch(`/api/opportunities/${debouncedSelectedId}/intelligence`, {
      signal: controller.signal
    })
      .then(async (response) => {
        const payload = (await response.json().catch(() => null)) as
          | { error?: string }
          | IntelligencePayload
          | null;

        if (!response.ok || !payload || !("analysis" in payload)) {
          throw new Error(
            (payload && "error" in payload ? payload.error : null) ??
              "Falha ao carregar a inteligência da licitação."
          );
        }

        return payload.analysis;
      })
      .then((analysis) => {
        setDetail(analysis);
        // Salvar no cache
        setIntelligenceCache(prev => ({ ...prev, [debouncedSelectedId]: analysis }));
        const nextPreview = buildDefaultPreviewUrl(analysis);
        setPreviewUrl(nextPreview);
      })
      .catch((error) => {
        if (controller.signal.aborted) {
          return;
        }

        setDetail(null);
        setPreviewUrl(null);
        setDetailError(
          error instanceof Error ? error.message : "Falha ao carregar a inteligência da licitação."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      });

    return () => controller.abort();
  }, [debouncedSelectedId, intelligenceCache]);

  const commandMetrics = useMemo(() => buildCommandMetrics(rankedItems), [rankedItems]);

  const updatePipelineStage = async (
    analysisId: string,
    targetStage: OpportunityPipelineStage,
    options: {
      refresh?: boolean;
    } = {}
  ) => {
    const current = items.find((item) => item.id === analysisId);
    if (!current || current.stage === targetStage) {
      return true;
    }

    const previousItems = items;
    setUpdatingStageId(analysisId);
    setActionError(null);
    setItems((currentItems) =>
      currentItems.map((item) =>
        item.id === analysisId
          ? {
              ...item,
              stage: targetStage
            }
          : item
      )
    );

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
        throw new Error(payload?.error ?? "Falha ao atualizar a decisão estratégica.");
      }

      if ((options.refresh ?? true) && targetStage !== "DESCARTADA") {
        router.refresh();
      }
      return true;
    } catch (error) {
      // Reverter em caso de erro
      setItems(previousItems);
      setActionError(
        error instanceof Error ? error.message : "Falha ao atualizar a decisão estratégica."
      );
      showToast("Erro ao mover cartão", "error");
      return false;
    } finally {
      setUpdatingStageId(null);
    }
  };

  const handleFeedbackDone = async (
    analysisId: string,
    targetStage: OpportunityPipelineStage,
    result: FeedbackResult | null,
    reason: string | null
  ) => {
    setFeedbackModal(null);
    if (result) {
      const resultLabel = result === "GANHOU" ? "Ganhamos!" : result === "PERDEU" ? "Perdemos" : result === "SEM_RESULTADO" ? "Sem resultado" : "Não participamos";
      showToast(`Resultado registrado: ${resultLabel}`, result === "GANHOU" ? "success" : result === "PERDEU" ? "error" : "info");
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
        itemName: item ? buildBoardCardTitle(item) : "esta licitação"
      });
      return;
    }
    return updatePipelineStage(analysisId, targetStage);
  };

  const handleEnterProposal = async (analysisId: string) => {
    router.push(`/opportunities/${analysisId}/proposal` as Route);
    void updatePipelineStage(analysisId, "ACOMPANHAMENTO", { refresh: false });
  };

  const handleDropOnStage = (stageId: DecisionStageId, droppedId: string | null) => {
    const analysisId = droppedId ?? draggingId;
    if (!analysisId) {
      return;
    }

    void handleStrategicAction(analysisId, DECISION_STAGE_TO_PIPELINE_STAGE[stageId]);
    setDraggingId(null);
  };

  // Salvar filtros na URL para persistência entre refresh
  useEffect(() => {
    const params = new URLSearchParams();
    if (debouncedQuery) params.set("q", debouncedQuery);
    if (filterStage !== "ALL") params.set("stage", filterStage);
    if (filterRisk !== "ALL") params.set("risk", filterRisk);
    if (sortBy !== "rank") params.set("sort", sortBy);

    const newUrl = params.toString() ? `?${params.toString()}` : window.location.pathname;
    window.history.replaceState({}, "", newUrl);
  }, [debouncedQuery, filterStage, filterRisk, sortBy]);

  // Carregar filtros da URL ao iniciar
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const q = params.get("q");
    const stage = params.get("stage") as DecisionStageId | null;
    const risk = params.get("risk") as "LOW" | "MEDIUM" | "HIGH" | null;
    const sort = params.get("sort") as "rank" | "value" | "date" | null;

    if (q) setQuery(q);
    if (stage) setFilterStage(stage);
    if (risk) setFilterRisk(risk);
    if (sort) setSortBy(sort);
  }, []);

  // Keyboard navigation para kanban
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignorar se usuário está digitando em input
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;

      const flatItems = visibleItems;

      if (e.key === "Escape" && detailDrawerOpen) {
        setDetailDrawerOpen(false);
        setPanelVisible(false);
        return;
      }

      if (e.key === "Escape" && filterOpen) {
        setFilterOpen(false);
        return;
      }

      // Navegação com J/K
      if (e.key === "j" || e.key === "ArrowRight") {
        const currentIndex = selectedId ? flatItems.findIndex(item => item.id === selectedId) : -1;
        const nextIndex = Math.min(currentIndex + 1, flatItems.length - 1);
        if (flatItems[nextIndex]) {
          setSelectedId(flatItems[nextIndex].id);
          setPanelVisible(true);
        }
        e.preventDefault();
      }

      if (e.key === "k" || e.key === "ArrowLeft") {
        const currentIndex = selectedId ? flatItems.findIndex(item => item.id === selectedId) : 1;
        const prevIndex = Math.max(currentIndex - 1, 0);
        if (flatItems[prevIndex]) {
          setSelectedId(flatItems[prevIndex].id);
          setPanelVisible(true);
        }
        e.preventDefault();
      }

      // Enter para abrir detalhes
      if (e.key === "Enter" && selectedId) {
        setDetailDrawerOpen(true);
        setPanelVisible(true);
      }

      // Filtro rápido
      if (e.key === "f" && e.ctrlKey) {
        e.preventDefault();
        setFilterOpen(v => !v);
      }
    };

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [visibleItems, selectedId, detailDrawerOpen, filterOpen]);

  // Toast notification hook
  const [toast, setToast] = useState<{ message: string; type: "success" | "error" | "info" } | null>(null);

  const showToast = useCallback((message: string, type: "success" | "error" | "info" = "info") => {
    setToast({ message, type });
    setTimeout(() => setToast(null), 3000);
  }, []);

  return (
    <div className="min-h-full bg-slate-950 px-4 pb-5 pt-7 text-slate-100 dark:bg-slate-950 sm:px-5 sm:pt-8 lg:px-6">
      {/* Toast notification */}
      {toast && (
        <div className={cn(
          "fixed bottom-4 right-4 z-[100] rounded-xl border px-4 py-3 shadow-xl transition-all",
          toast.type === "success" && "border-emerald-400/30 bg-emerald-500/20 text-emerald-200",
          toast.type === "error" && "border-rose-400/30 bg-rose-500/20 text-rose-200",
          toast.type === "info" && "border-blue-400/30 bg-blue-500/20 text-blue-200"
        )}>
          <p className="text-sm font-medium">{toast.message}</p>
        </div>
      )}

      {/* Keyboard shortcuts hint */}
      <div className="mb-4 flex items-center gap-4 text-[10px] text-slate-600">
        <span><kbd className="rounded bg-slate-800 px-1">J</kbd>/<kbd className="rounded bg-slate-800 px-1">K</kbd> navegar</span>
        <span><kbd className="rounded bg-slate-800 px-1">Enter</kbd> abrir</span>
        <span><kbd className="rounded bg-slate-800 px-1">Esc</kbd> fechar</span>
        <span><kbd className="rounded bg-slate-800 px-1">Ctrl+F</kbd> filtrar</span>
      </div>
      <div
        className={cn(
          "mx-auto grid w-full max-w-[1700px] gap-4",
          viewport.showRightPanel && panelVisible && selectedSummary
            ? "grid-cols-[minmax(0,1fr)_clamp(360px,28vw,460px)]"
            : "grid-cols-1"
        )}
      >
        <section className="min-w-0 space-y-4">
          <header className="grid gap-4 md:grid-cols-[minmax(0,1fr)_minmax(320px,565px)] md:items-end lg:grid-cols-[minmax(0,1fr)_minmax(360px,565px)] lg:items-end">
            <div className="min-w-0">
              <h1 className="text-2xl font-semibold tracking-tight text-white">
                Minhas Licitações
              </h1>
              <p className="mt-1 text-sm text-slate-400">
                Organize as licitações que você está analisando, participando ou monitorando.
              </p>
            </div>

            <div className="flex min-w-0 flex-wrap items-center gap-2 md:justify-end lg:justify-end" data-pipeline-toolbar>
              <label className="relative min-w-0 flex-1 sm:min-w-[180px] sm:max-w-[290px] lg:max-w-[290px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-500" />
                <input
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                  placeholder={LABELS.PESQUISAR_LICITACOES}
                  className="h-10 w-full rounded-xl border border-white/10 bg-slate-950 pl-9 pr-3 text-sm text-white outline-none transition-colors placeholder:text-slate-500 focus:border-blue-400/60 dark:bg-slate-950"
                />
              </label>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => { setFilterOpen((v) => !v); setSortOpen(false); }}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors",
                    filterOpen || filterStage !== "ALL" || filterRisk !== "ALL"
                      ? "border-blue-400/60 bg-blue-500/10 text-blue-300"
                      : "border-white/10 bg-bg-slate-950 dark:bg-slate-950 text-slate-300 hover:border-white/20 hover:bg-card/[0.04] hover:text-white"
                  )}
                >
                  <Filter className="h-4 w-4" />
                  Filtros
                  {(filterStage !== "ALL" || filterRisk !== "ALL") && (
                    <span className="ml-0.5 flex h-4 min-w-[1rem] items-center justify-center rounded-full bg-blue-500 px-1 text-[10px] font-bold text-white">
                      {(filterStage !== "ALL" ? 1 : 0) + (filterRisk !== "ALL" ? 1 : 0)}
                    </span>
                  )}
                </button>
                {filterOpen && (
                  <div className="absolute right-0 top-[calc(100%+6px)] z-50 min-w-[220px] rounded-2xl border border-white/10 bg-[bg-slate-900 dark:bg-slate-950] p-3 shadow-xl">
                    <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Etapa</p>
                    <div className="flex flex-wrap gap-1.5">
                      {([{ id: "ALL" as const, title: "Todas" }, ...DECISION_STAGES]).map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => setFilterStage(s.id as DecisionStageId | "ALL")}
                          className={cn(
                            "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                            filterStage === s.id
                              ? "border-blue-400/60 bg-blue-500/15 text-blue-300"
                              : "border-white/10 text-slate-400 hover:border-white/20 hover:text-white"
                          )}
                        >
                          {s.title}
                        </button>
                      ))}
                    </div>
                    <p className="mb-2 mt-3 text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Risco</p>
                    <div className="flex flex-wrap gap-1.5">
                      {(["ALL", "LOW", "MEDIUM", "HIGH"] as const).map((r) => (
                        <button
                          key={r}
                          type="button"
                          onClick={() => setFilterRisk(r)}
                          className={cn(
                            "rounded-lg border px-2.5 py-1 text-xs font-medium transition-colors",
                            filterRisk === r
                              ? "border-blue-400/60 bg-blue-500/15 text-blue-300"
                              : "border-white/10 text-slate-400 hover:border-white/20 hover:text-white"
                          )}
                        >
                          {r === "ALL" ? "Todos" : r === "LOW" ? "Baixo" : r === "MEDIUM" ? "Médio" : "Alto"}
                        </button>
                      ))}
                    </div>
                    {(filterStage !== "ALL" || filterRisk !== "ALL") && (
                      <button
                        type="button"
                        onClick={() => { setFilterStage("ALL"); setFilterRisk("ALL"); }}
                        className="mt-3 w-full rounded-lg border border-white/10 py-1.5 text-xs text-slate-400 transition-colors hover:text-white"
                      >
                        Limpar filtros
                      </button>
                    )}
                  </div>
                )}
              </div>
              <div className="relative">
                <button
                  type="button"
                  onClick={() => { setSortOpen((v) => !v); setFilterOpen(false); }}
                  className={cn(
                    "inline-flex h-10 items-center gap-2 rounded-xl border px-4 text-sm font-medium transition-colors",
                    sortOpen || sortBy !== "rank"
                      ? "border-blue-400/60 bg-blue-500/10 text-blue-300"
                      : "border-white/10 bg-bg-slate-950 dark:bg-slate-950 text-slate-300 hover:border-white/20 hover:bg-card/[0.04] hover:text-white"
                  )}
                >
                  <ArrowUpDown className="h-4 w-4" />
                  Ordenar
                </button>
                {sortOpen && (
                  <div className="absolute right-0 top-[calc(100%+6px)] z-50 min-w-[180px] rounded-2xl border border-white/10 bg-[bg-slate-900 dark:bg-slate-950] p-2 shadow-xl">
                    {(["rank", "value", "date"] as const).map((option) => (
                      <button
                        key={option}
                        type="button"
                        onClick={() => { setSortBy(option); setSortOpen(false); }}
                        className={cn(
                          "flex w-full items-center gap-2 rounded-lg px-3 py-2 text-sm transition-colors",
                          sortBy === option
                            ? "bg-blue-500/15 text-blue-300"
                            : "text-slate-400 hover:bg-card/[0.04] hover:text-white"
                        )}
                      >
                        {option === "rank" ? "Relevância (padrão)" : option === "value" ? "Maior valor" : "Sessão mais próxima"}
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="inline-flex rounded-xl border border-white/10 bg-bg-slate-950 dark:bg-slate-950 p-1">
                <button
                  type="button"
                  onClick={() => setViewMode("board")}
                  title="Visualização Kanban"
                  className={cn(
                    "inline-flex h-8 w-9 items-center justify-center rounded-lg transition-colors",
                    viewMode === "board" ? "bg-blue-500/20 text-blue-300" : "text-slate-400 hover:text-white"
                  )}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => setViewMode("list")}
                  title="Visualização lista"
                  className={cn(
                    "inline-flex h-8 w-9 items-center justify-center rounded-lg transition-colors",
                    viewMode === "list" ? "bg-blue-500/20 text-blue-300" : "text-slate-400 hover:text-white"
                  )}
                >
                  <ListFilter className="h-4 w-4" />
                </button>
              </div>
            </div>
          </header>

          <div className="grid grid-cols-2 gap-2 md:grid-cols-3 lg:grid-cols-5">
            <CommandMetric
              icon={Banknote}
              label="Valor total em jogo"
              value={formatCurrencyBRL(commandMetrics.totalValueCents)}
              tone="success"
              hint="Soma das licitações ativas"
            />
            <CommandMetric
              icon={Target}
              label="Licitações"
              value={String(rankedItems.length)}
              tone="info"
              hint="Em monitoramento"
            />
            <CommandMetric
              icon={FileText}
              label="Decisões pendentes"
              value={String(commandMetrics.pendingDecisions)}
              tone="neutral"
              hint="Aguardando análise"
            />
            <CommandMetric
              icon={ShieldAlert}
              label="Alta prioridade"
              value={String(commandMetrics.criticalAlerts)}
              tone="danger"
              hint="Risco ou prazo crítico"
            />
            <CommandMetric
              icon={TrendingUp}
              label="Taxa de sucesso estimada"
              value={`${commandMetrics.successRate}%`}
              tone="warning"
              hint="Média ponderada de ganho"
            />
          </div>

          {actionError ? (
            <div className="rounded-2xl border border-rose-400/30 bg-rose-500/10 px-4 py-3 text-sm text-rose-100">
              {actionError}
            </div>
          ) : null}

          {viewMode === "board" ? (
            <div className="overflow-x-auto pb-3 [scroll-snap-type:x_mandatory] sm:[scroll-snap-type:none] [&::-webkit-scrollbar]:h-1.5 [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-track]:bg-transparent [&::-webkit-scrollbar-thumb]:bg-white/10 hover:[&::-webkit-scrollbar-thumb]:bg-white/20">
              <div
                className="mx-auto grid w-max grid-flow-col gap-3 px-1 [&>*]:[scroll-snap-align:start]"
                style={{ gridAutoColumns: `${viewport.columnWidth}px` }}
              >
                {DECISION_STAGES.map((stage) => {
                  const stageItems = groupedItems[stage.id];

                  return (
                    <section
                      key={stage.id}
                      onDragOver={(event) => event.preventDefault()}
                      onDrop={(event) => {
                        event.preventDefault();
                        handleDropOnStage(stage.id, event.dataTransfer.getData("text/plain") || null);
                      }}
                      className={cn(
                        "flex h-[min(480px,calc(100svh-360px))] min-h-[280px] w-full min-w-[260px] flex-col overflow-hidden rounded-2xl border bg-slate-950 sm:h-[min(520px,calc(100svh-430px))] sm:min-h-[340px]",
                        stage.surface,
                        draggingId && "ring-1 ring-white/10"
                      )}
                    >
                      <div className={cn("border-b border-white/10 bg-gradient-to-br px-4 py-3", stage.accent)}>
                        <div className="flex items-start justify-between gap-3">
                          <div>
                            <h2 className="text-[13px] font-bold uppercase tracking-[0.16em] text-white">
                              <span className="mr-1 text-blue-300">{stage.stageNumber}</span>
                              {stage.title}
                            </h2>
                            <p className="mt-1 text-xs text-slate-400">{stage.subtitle}</p>
                          </div>
                          <span className={cn(
                            "rounded-full px-2 py-0.5 text-xs font-bold",
                            stageItems.length > 0
                              ? "bg-blue-500/20 text-blue-200 border border-blue-400/30"
                              : "bg-slate-500/20 text-slate-400 border border-slate-400/20"
                          )}>
                            {stageItems.length}
                          </span>
                        </div>
                      </div>

                      <div className="flex-1 space-y-2 overflow-y-auto p-2">
                        {stageItems.length === 0 ? (
                          <div className="flex h-full min-h-[220px] flex-col items-center justify-center gap-3 rounded-2xl border border-dashed border-white/10 bg-black/10 px-4 text-center">
                            <div className="flex h-12 w-12 items-center justify-center rounded-full bg-white/5">
                              <FileText className="h-6 w-6 text-slate-500" />
                            </div>
                            <div>
                              <p className="text-sm font-medium text-slate-400">{LABELS.NENHUMA_LICITACAO}</p>
                              <p className="mt-1 text-xs text-slate-500">Arraste um card ou adicione uma nova licitação</p>
                            </div>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="mt-1 h-8 gap-1.5 border-white/20 text-xs text-slate-300 hover:bg-white/5"
                              onClick={() => router.push("/opportunities/new" as Route)}
                            >
                              <FilePlus2 className="h-3.5 w-3.5" />
                              Nova licitação
                            </Button>
                          </div>
                        ) : (
                          stageItems.map((item, index) => (
                            <div
                              key={item.id}
                              className="animate-in fade-in slide-in-from-bottom-2"
                              style={{
                                animationDelay: `${Math.min(index * 50, 300)}ms`,
                                animationFillMode: "backwards",
                              }}
                            >
                              <OpportunityDecisionCard
                                item={item}
                                selected={item.id === selectedId}
                                busy={updatingStageId === item.id}
                                onOpenDetail={() => {
                                  setSelectedId(item.id);
                                  setPanelVisible(true);
                                  if (!viewport.showRightPanel) {
                                    setDetailDrawerOpen(true);
                                  }
                                }}
                                onMove={(targetStage) => void handleStrategicAction(item.id, targetStage)}
                                onDragStart={(event) => {
                                  event.dataTransfer.effectAllowed = "move";
                                  event.dataTransfer.setData("text/plain", item.id);
                                  setDraggingId(item.id);
                                }}
                                onDragEnd={() => setDraggingId(null)}
                              />
                            </div>
                          ))
                        )}
                      </div>

                      <Link
                        href={"/opportunities/new" as Route}
                        className="border-t border-white/10 px-4 py-3 text-sm font-medium text-slate-300 transition-colors hover:bg-card/[0.04] hover:text-white"
                      >
                        + Adicionar licitação
                      </Link>
                    </section>
                  );
                })}
              </div>
            </div>
          ) : (
            <div className="overflow-x-auto rounded-2xl border border-white/10 bg-bg-slate-950 dark:bg-slate-950">
              <div className="min-w-[620px] space-y-1 overflow-hidden">
              <div className="grid grid-cols-[1fr_140px_110px_80px] gap-4 border-b border-white/10 px-4 py-2 text-[11px] font-semibold uppercase tracking-[0.16em] text-slate-500">
                <span>Licitação</span>
                <span>Etapa</span>
                <span>Sessão</span>
                <span className="text-right">Valor</span>
              </div>
              {visibleItems.length === 0 ? (
                <div className="px-4 py-8 text-center text-sm text-slate-500">
                  Nenhuma licitação encontrada.
                </div>
              ) : (
                visibleItems.map((item) => {
                  const stage = DECISION_STAGES.find((s) => s.id === resolveDecisionStage(item));
                  const isSelected = item.id === selectedId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setSelectedId(item.id);
                        if (!viewport.showRightPanel) setDetailDrawerOpen(true);
                      }}
                      className={cn(
                        "grid w-full grid-cols-[1fr_140px_110px_80px] gap-4 border-b border-white/5 px-4 py-3 text-left transition-colors last:border-0 hover:bg-card/[0.03]",
                        isSelected && "bg-blue-500/10"
                      )}
                    >
                      <div className="min-w-0">
                        <p className="truncate text-sm font-medium text-white">{item.caseName}</p>
                        <p className="mt-0.5 truncate text-xs text-slate-400">{item.agency}</p>
                      </div>
                      <div className="flex items-center">
                        <span className="truncate text-xs text-slate-300">{stage?.title ?? "—"}</span>
                      </div>
                      <div className="flex items-center">
                        <span className="text-xs text-slate-400">{item.displaySessionDate}</span>
                      </div>
                      <div className="flex items-center justify-end">
                        <span className="text-xs font-medium text-slate-300">
                          {item.opportunityAssessment?.estimatedTotalValueCents
                            ? formatCurrencyBRL(item.opportunityAssessment.estimatedTotalValueCents)
                            : "—"}
                        </span>
                      </div>
                    </button>
                  );
                })
              )}
              </div>
            </div>
          )}

          <BottomDashboardWidgets
            alerts={bottomAlerts}
            performanceRows={performanceRows}
          />
        </section>

        {viewport.showRightPanel && panelVisible && selectedSummary ? (
          <aside className="relative min-w-0">
            <div className="sticky top-6 max-h-[calc(100vh-4rem)] overflow-y-auto rounded-2xl">
              <IntelligencePanel
                selectedItem={selectedSummary}
                detail={detail}
                loading={detailLoading}
                error={detailError}
                previewUrl={previewUrl}
                busy={Boolean(updatingStageId)}
                onPreviewChange={setPreviewUrl}
                onAdvance={(analysisId) => void handleEnterProposal(analysisId)}
                onIgnore={(analysisId) => void handleStrategicAction(analysisId, "DESCARTADA")}
                onClose={() => { setPanelVisible(false); setSelectedId(null); }}
                onMove={(analysisId, targetStage) => void handleStrategicAction(analysisId, targetStage)}
              />
            </div>
          </aside>
        ) : null}
      </div>

      {feedbackModal ? (
        <FeedbackModal
          analysisId={feedbackModal.analysisId}
          targetStage={feedbackModal.targetStage}
          itemName={feedbackModal.itemName}
          onDone={(result, reason) =>
            void handleFeedbackDone(feedbackModal.analysisId, feedbackModal.targetStage, result, reason)
          }
          onSkip={() =>
            void handleFeedbackDone(feedbackModal.analysisId, feedbackModal.targetStage, null, null)
          }
        />
      ) : null}

      {/* Modal de detalhes - centralizado, layout 2 colunas */}
      {detailDrawerOpen && selectedSummary ? (
        <div
          className={cn(
            "fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm transition-all",
            detailDrawerOpen ? "pointer-events-auto opacity-100" : "pointer-events-none opacity-0"
          )}
          onClick={() => setDetailDrawerOpen(false)}
        >
          <div
            className={cn(
              "relative w-full max-w-5xl overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-[0_30px_80px_-20px_rgba(0,0,0,0.95)] transition-all duration-200",
              detailDrawerOpen ? "scale-100 opacity-100" : "scale-95 opacity-0"
            )}
            style={{ maxHeight: "min(90vh, 820px)" }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header fixo */}
            <div className="flex items-start justify-between gap-3 border-b border-white/10 bg-slate-900/90 px-6 py-4">
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className={cn(
                    "shrink-0 rounded-full px-2 py-0.5 text-[10px] font-semibold",
                    selectedSummary.overallRisk === "HIGH"
                      ? "bg-rose-500/15 text-rose-300"
                      : selectedSummary.overallRisk === "MEDIUM"
                        ? "bg-amber-500/15 text-amber-300"
                        : "bg-emerald-500/15 text-emerald-300"
                  )}>
                    Risco {selectedSummary.overallRisk === "HIGH" ? "Alto" : selectedSummary.overallRisk === "MEDIUM" ? "Médio" : "Baixo"}
                  </span>
                  <span className="text-[10px] text-slate-500">{selectedSummary.editalNumber}</span>
                </div>
                <h2 className="mt-1 line-clamp-1 text-sm font-semibold text-white">
                  {buildBoardCardTitle(selectedSummary)}
                </h2>
                <p className="text-xs text-slate-400">{selectedSummary.agency}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <Link
                  href={`/opportunities/${selectedSummary.id}` as Route}
                  className="inline-flex h-8 items-center gap-1.5 rounded-lg bg-blue-600 px-3 text-xs font-semibold text-white hover:bg-blue-500 transition-colors"
                >
                  Ver análise completa
                </Link>
                <button
                  type="button"
                  onClick={() => setDetailDrawerOpen(false)}
                  className="inline-flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 text-slate-400 hover:bg-white/5 hover:text-white transition-colors"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Body - 2 colunas */}
            <div className="grid grid-cols-[1fr_280px] divide-x divide-white/10" style={{ height: "calc(min(90vh, 820px) - 72px)" }}>
              {/* Coluna esquerda: conteúdo com tabs */}
              <div className="flex flex-col overflow-hidden">
                {/* Tabs */}
                <div className="flex border-b border-white/10 px-6 [scrollbar-width:none]">
                  {(["resumo", "inteligencia", "concorrentes", "documentos"] as const).map((tab) => (
                    <button
                      key={tab}
                      type="button"
                      onClick={() => {
                        const panel = document.getElementById("intelligence-panel-ref");
                        if (panel) {
                          // trigger tab change via IntelligencePanel
                        }
                        setDetailDrawerOpen(true);
                      }}
                      className="shrink-0 px-4 py-3 text-xs font-medium text-slate-400 hover:text-white border-b-2 border-transparent data-[active=true]:border-blue-400 data-[active=true]:text-blue-300 transition-colors"
                    >
                      {tab === "resumo" ? "Resumo" : tab === "inteligencia" ? "Inteligência" : tab === "concorrentes" ? "Concorrentes" : "Documentos"}
                    </button>
                  ))}
                </div>
                {/* Content scrollável */}
                <div className="flex-1 overflow-y-auto p-5">
                  <IntelligencePanel
                    selectedItem={selectedSummary}
                    detail={detail}
                    loading={detailLoading}
                    error={detailError}
                    previewUrl={previewUrl}
                    busy={Boolean(updatingStageId)}
                    onClose={() => setDetailDrawerOpen(false)}
                    onPreviewChange={setPreviewUrl}
                    onAdvance={(analysisId) => void handleEnterProposal(analysisId)}
                    onIgnore={(analysisId) => void handleStrategicAction(analysisId, "DESCARTADA")}
                    onMove={(analysisId, targetStage) => void handleStrategicAction(analysisId, targetStage)}
                  />
                </div>
              </div>

              {/* Coluna direita: métricas + ações */}
              <div className="flex flex-col overflow-y-auto bg-slate-900/30 p-4 gap-3">
                {/* Score */}
                <div className="rounded-xl border border-white/10 bg-slate-800/40 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Score comercial</p>
                  <p className="mt-1 text-2xl font-bold text-white">
                    {selectedSummary.opportunityAssessment?.commercialScore ?? "—"}
                    <span className="ml-1 text-sm font-normal text-slate-500">/10</span>
                  </p>
                </div>

                {/* Valor */}
                <div className="rounded-xl border border-white/10 bg-slate-800/40 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Valor estimado</p>
                  <p className="mt-1 text-sm font-bold text-blue-300">
                    {selectedSummary.opportunityAssessment?.estimatedTotalValueCents
                      ? formatCurrencyBRL(selectedSummary.opportunityAssessment.estimatedTotalValueCents)
                      : "Em análise"}
                  </p>
                </div>

                {/* Data */}
                <div className="rounded-xl border border-white/10 bg-slate-800/40 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">Abertura</p>
                  <p className="mt-1 text-sm font-semibold text-white">{selectedSummary.displaySessionDate}</p>
                </div>

                {/* Mover etapa */}
                <div className="rounded-xl border border-white/10 bg-slate-800/40 p-3">
                  <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-500 mb-2">Mover para</p>
                  <select
                    value={resolveDecisionStage(selectedSummary)}
                    disabled={Boolean(updatingStageId)}
                    onChange={(e) => {
                      const option = MANUAL_STAGE_OPTIONS.find((o) => o.id === e.target.value);
                      if (option) void handleStrategicAction(selectedSummary.id, option.targetStage);
                    }}
                    className="h-9 w-full rounded-lg border border-white/10 bg-slate-950 px-2 text-xs font-semibold text-slate-200 outline-none focus:border-blue-400/60 disabled:opacity-60"
                  >
                    {MANUAL_STAGE_OPTIONS.map((o) => (
                      <option key={o.id} value={o.id}>{o.label}</option>
                    ))}
                  </select>
                </div>

                {/* Ações */}
                <div className="flex flex-col gap-2 mt-auto">
                  <Button
                    type="button"
                    disabled={Boolean(updatingStageId)}
                    onClick={() => void handleEnterProposal(selectedSummary.id)}
                    className="h-9 w-full rounded-xl bg-emerald-600 text-xs font-semibold text-white hover:bg-emerald-500"
                  >
                    Criar proposta
                  </Button>
                  <Button
                    type="button"
                    variant="outline"
                    disabled={Boolean(updatingStageId)}
                    onClick={() => {
                      if (window.confirm(`Ignorar "${buildBoardCardTitle(selectedSummary)}"?`)) {
                        void handleStrategicAction(selectedSummary.id, "DESCARTADA");
                        setDetailDrawerOpen(false);
                      }
                    }}
                    className="h-9 w-full rounded-xl border-white/10 text-xs font-semibold text-slate-400 hover:text-white"
                  >
                    Ignorar licitação
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function OpportunityDecisionCard({
  item,
  selected,
  busy,
  onOpenDetail,
  onMove,
  onDragStart,
  onDragEnd
}: {
  item: OpportunityPipelineCardState;
  selected: boolean;
  busy: boolean;
  onOpenDetail: () => void;
  onMove: (targetStage: OpportunityPipelineStage) => void;
  onDragStart: React.DragEventHandler<HTMLElement>;
  onDragEnd: React.DragEventHandler<HTMLElement>;
}) {
  const decision = resolveDecisionSnapshot(item);
  const urgency = resolveUrgency(item.sessionDate);
  const winProbability = computeWinProbability(item);
  const value = item.opportunityAssessment?.estimatedTotalValueCents ?? null;
  const financialLabel = resolveFinancialLabel(value, winProbability);
  // Usar stage real do item para o select
  const currentStageForSelect = resolveDecisionStage(item);

  // Classes de cor baseadas no risco
  const riskIndicatorClass = item.overallRisk === "HIGH"
    ? "bg-rose-500"
    : item.overallRisk === "MEDIUM"
      ? "bg-amber-500"
      : "bg-emerald-500";

  return (
    <article
      role="button"
      tabIndex={0}
      draggable={!busy}
      onClick={onOpenDetail}
      onKeyDown={(event) => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          onOpenDetail();
        }
      }}
      onDragStart={onDragStart}
      onDragEnd={onDragEnd}
      className={cn(
        "group relative w-full cursor-pointer overflow-hidden rounded-2xl border border-white/10 bg-gray-900 p-3 text-left shadow-lg transition-all duration-200 hover:-translate-y-1 hover:border-white/20 hover:bg-slate-800/80 hover:shadow-xl hover:shadow-black/30 focus-visible:ring-2 focus-visible:ring-blue-400/60 active:scale-[0.98]",
        "dark:bg-gray-950/95 dark:hover:bg-slate-900/90",
        busy && "cursor-wait opacity-60",
        selected && "border-blue-400/60 bg-slate-900/95 ring-2 ring-blue-400/30 dark:bg-slate-950/95"
      )}
    >
      {/* Indicador de risco no topo */}
      <div className={cn("absolute left-0 top-0 h-1 w-full rounded-t-2xl", riskIndicatorClass)} />

      {/* Loading indicator */}
      {busy && (
        <div className="absolute right-3 top-3">
          <Loader2 className="h-4 w-4 animate-spin text-blue-400" />
        </div>
      )}

      <div className="flex items-start justify-between gap-2">
        <span className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-400">
          <span className="h-1.5 w-1.5 rounded-full bg-slate-500" />
          {item.editalNumber || LABELS.SEM_NUMERO}
        </span>
      </div>

      <h3 className="mt-2.5 line-clamp-2 text-sm font-semibold leading-tight text-white group-hover:text-blue-100">
        {buildBoardCardTitle(item)}
      </h3>
      {item.procurementObject ? (
        <p className="mt-1.5 line-clamp-2 text-xs leading-relaxed text-slate-400" title={item.procurementObject}>
          {item.procurementObject}
        </p>
      ) : null}
      <p className="mt-1.5 flex items-center gap-1.5 truncate text-xs text-slate-500">
        <Building2 className="h-3 w-3 shrink-0 text-slate-600" />
        {item.agency}
      </p>

      <div className="mt-3 grid grid-cols-2 gap-2 rounded-xl bg-black/20 p-2.5 text-xs">
        <div>
          <p className="flex items-center gap-1 text-slate-500">
            <Banknote className="h-3 w-3" />
            Valor estimado
          </p>
          <p className={cn("mt-1 font-semibold", value ? "text-white" : "text-slate-500")}>
            {value ? formatCurrencyBRL(value) : item.isProcessing ? (
              <span className="inline-flex items-center gap-1">
                <Loader2 className="h-3 w-3 animate-spin" />
                Processando
              </span>
            ) : "Não informado"}
          </p>
        </div>
        <div>
          <p className="flex items-center gap-1 text-slate-500">
            <Calendar className="h-3 w-3" />
            Sessão
          </p>
          <p className="mt-1 font-semibold text-white">{item.displaySessionDate}</p>
        </div>
      </div>

      <div className="mt-3 flex flex-wrap gap-1.5">
        <span className={cn("rounded-full px-2 py-1 text-[10px] font-semibold", financialLabel.className)}>
          {financialLabel.label}
        </span>
        <span
          className={cn(
            "rounded-full px-2 py-1 text-[10px] font-semibold",
            urgency.tone === "danger"
              ? "bg-orange-500/20 text-orange-200 border border-orange-500/30"
              : decision.verdict === "PARTICIPAR"
                ? "bg-emerald-500/15 text-emerald-200 border border-emerald-500/30"
                : "bg-blue-500/15 text-blue-200 border border-blue-500/30"
          )}
        >
          {urgency.tone === "danger" ? "Prazo crítico" : decision.verdict.replaceAll("_", " ")}
        </span>
        {item.overallRisk === "HIGH" && (
          <span className="rounded-full bg-rose-500/20 px-2 py-1 text-[10px] font-semibold text-rose-200 border border-rose-500/30">
            Alto risco
          </span>
        )}
      </div>

      {/* AI Risk Alerts */}
      <div className="mt-2">
        <AiRiskAlerts analysisId={item.id} />
      </div>

      {/* Indicador de ação ao hover */}
      <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500 opacity-0 transition-opacity group-hover:opacity-100">
        <span className="flex items-center gap-1">
          <ArrowRight className="h-3 w-3" />
          Clique para ver detalhes
        </span>
      </div>

      <div className="mt-3 border-t border-white/10 pt-3">
        <label className="block">
          <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-slate-500">Mover para</span>
          <select
            value={currentStageForSelect}
            disabled={busy}
            onClick={(event) => event.stopPropagation()}
            onKeyDown={(event) => event.stopPropagation()}
            onChange={(event) => {
              event.stopPropagation();
              const option = MANUAL_STAGE_OPTIONS.find(
                (candidate) => candidate.id === event.target.value
              );

              if (option) {
                onMove(option.targetStage);
              }
            }}
            className="mt-1 h-9 w-full rounded-xl border border-white/10 bg-slate-950 px-3 text-xs font-semibold text-slate-200 outline-none transition-colors hover:border-white/20 focus:border-blue-400/60 disabled:cursor-wait disabled:opacity-60 dark:bg-slate-950"
          >
            {MANUAL_STAGE_OPTIONS.map((option) => (
              <option key={option.id} value={option.id} className="bg-slate-950 text-slate-100 dark:bg-slate-950">
                {option.label}
              </option>
            ))}
          </select>
        </label>
      </div>
    </article>
  );
}

type PipelineAlert = {
  id: string;
  title: string;
  detail: string;
  tone: "danger" | "info" | "success";
};

type PerformanceRow = {
  id: DecisionStageId;
  label: string;
  count: number;
  percentage: number;
  color: string;
};

function BottomDashboardWidgets({
  alerts,
  performanceRows
}: {
  alerts: PipelineAlert[];
  performanceRows: PerformanceRow[];
}) {
  const total = performanceRows.reduce((sum, row) => sum + row.count, 0);

  return (
    <div className="grid gap-3 md:grid-cols-2 min-[1800px]:grid-cols-[1.05fr_1fr_0.85fr]">
      <section className="rounded-2xl border border-white/10 bg-gray-900/80 p-4 shadow-lg shadow-black/20 dark:bg-gray-950/80">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-blue-500/20">
            <FilePlus2 className="h-3.5 w-3.5 text-blue-400" />
          </div>
          <h3 className="text-sm font-semibold text-white">Ações rápidas</h3>
        </div>
        <div className="mt-4 grid grid-cols-[repeat(auto-fit,minmax(104px,1fr))] gap-3">
          <QuickAction href="/opportunities/new" icon={FilePlus2} label="Nova licitação" description="Iniciar análise de um novo edital" />
          <QuickAction href="/radar" icon={Download} label="Importar edital" description="Carregar PDF do edital" />
          <QuickAction href="/ferramentas/precificacao" icon={SearchCheck} label="Pesquisar preços" description="Consultar preços de referência" />
          <QuickAction href="/analyses" icon={Users} label="Concorrentes" description="Analisar mercado" />
          <QuickAction href="/analyses" icon={FileText} label="Minhas análises" description="Ver histórico" />
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-gray-900/80 p-4 shadow-lg shadow-black/20 dark:bg-gray-950/80">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-amber-500/20">
            <Bell className="h-3.5 w-3.5 text-amber-400" />
          </div>
          <h3 className="text-sm font-semibold text-white">Alertas e notificações</h3>
        </div>
        <div className="mt-4 space-y-3">
          {alerts.map((alert) => (
            <div key={alert.id} className="flex items-center gap-3 rounded-xl bg-card/[0.03] px-3 py-2">
              <span
                className={cn(
                  "inline-flex h-8 w-8 items-center justify-center rounded-xl",
                  alert.tone === "danger"
                    ? "bg-orange-500/15 text-orange-300"
                    : alert.tone === "success"
                      ? "bg-emerald-500/15 text-emerald-300"
                      : "bg-blue-500/15 text-blue-300"
                )}
              >
                {alert.tone === "danger" ? (
                  <AlertTriangle className="h-4 w-4" />
                ) : alert.tone === "success" ? (
                  <TrendingUp className="h-4 w-4" />
                ) : (
                  <Bell className="h-4 w-4" />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-xs font-semibold text-white">{alert.title}</p>
                <p className="mt-0.5 truncate text-xs text-slate-500">{alert.detail}</p>
              </div>
              <span className="text-xs text-slate-500">Agora</span>
            </div>
          ))}
        </div>
      </section>

      <section className="rounded-2xl border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/80 p-4">
        <h3 className="text-sm font-semibold text-white">Performance geral</h3>
        <div className="mt-4 flex items-center gap-4">
          <div
            className="relative grid h-24 w-24 shrink-0 place-items-center rounded-full"
            style={{ background: buildPerformanceGradient(performanceRows) }}
          >
            <div className="grid h-16 w-16 place-items-center rounded-full bg-[bg-gray-900 dark:bg-gray-950]">
              <div className="text-center">
                <p className="text-xl font-semibold text-white">{total}</p>
                <p className="text-[10px] text-slate-500">Total</p>
              </div>
            </div>
          </div>
          <div className="min-w-0 flex-1 space-y-2">
            {performanceRows.map((row) => (
              <div key={row.id} className="flex items-center justify-between gap-3 text-xs">
                <span className="flex min-w-0 items-center gap-2 text-slate-300">
                  <span className="h-2 w-2 rounded-full" style={{ backgroundColor: row.color }} />
                  <span className="truncate">{row.label}</span>
                </span>
                <span className="text-slate-500">
                  {row.count} ({row.percentage}%)
                </span>
              </div>
            ))}
            <Link
              href={"/analyses" as Route}
              className="inline-flex items-center text-xs font-semibold text-blue-300 hover:text-blue-200"
            >
              Ver análises
              <ArrowRight className="ml-1 h-3.5 w-3.5" />
            </Link>
          </div>
        </div>
      </section>
    </div>
  );
}

function QuickAction({
  href,
  icon: Icon,
  label,
  description
}: {
  href: string;
  icon: typeof FilePlus2;
  label: string;
  description?: string;
}) {
  return (
    <Link
      href={href as Route}
      title={description}
      className="group flex min-h-[78px] min-w-0 flex-col items-center justify-center gap-2 rounded-2xl border border-white/10 bg-slate-950 px-2 py-3 text-center text-xs text-slate-300 transition-all hover:border-blue-400/40 hover:bg-blue-500/10 hover:text-white dark:bg-slate-950"
    >
      <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-white/10 bg-white/5 text-slate-300 transition-colors group-hover:border-blue-400/30 group-hover:text-blue-200">
        <Icon className="h-4 w-4" />
      </span>
      <span className="max-w-full break-words leading-tight">{label}</span>
    </Link>
  );
}

function IntelligencePanel({
  selectedItem,
  detail,
  loading,
  error,
  previewUrl,
  busy,
  onClose,
  onPreviewChange,
  onAdvance,
  onIgnore,
  onMove
}: {
  selectedItem: OpportunityPipelineCardState | null;
  detail: AnalysisDetailView | null;
  loading: boolean;
  error: string | null;
  previewUrl: string | null;
  busy: boolean;
  onClose: () => void;
  onPreviewChange: (value: string | null) => void;
  onAdvance: (analysisId: string) => void;
  onIgnore: (analysisId: string) => void;
  onMove: (analysisId: string, targetStage: OpportunityPipelineStage) => void;
}) {
  const [activeTab, setActiveTab] = useState<"resumo" | "inteligencia" | "concorrentes" | "documentos">("resumo");
  const [agendaLoading, setAgendaLoading] = useState(false);
  const [agendaAdded, setAgendaAdded] = useState(false);
  const [agendaError, setAgendaError] = useState<string | null>(null);
  const [competitorLoading, setCompetitorLoading] = useState(false);
  const [competitorError, setCompetitorError] = useState<string | null>(null);
  const [competitorInsights, setCompetitorInsights] = useState<CompetitorInsightsSummary | null>(null);

  // Reset agenda state when selected item changes
  useEffect(() => {
    setAgendaAdded(false);
    setAgendaError(null);
  }, [selectedItem?.id]);

  useEffect(() => {
    setCompetitorInsights(null);
    setCompetitorError(null);
  }, [selectedItem?.id]);

  useEffect(() => {
    if (activeTab !== "concorrentes") {
      return;
    }

    const control = selectedItem?.pncpControlNumber?.trim();
    if (!control) {
      setCompetitorError("Esta licitação não possui controle PNCP para montar o ranking de concorrentes.");
      return;
    }
    const controlNumber: string = control;

    let cancelled = false;

    async function loadCompetitors() {
      setCompetitorLoading(true);
      setCompetitorError(null);

      try {
        const response = await fetch(
          `/api/radar/opportunity/price-intelligence?numeroControlePncp=${encodeURIComponent(controlNumber)}`,
          { credentials: "include" }
        );

        if (!response.ok) {
          const payload = (await response.json().catch(() => null)) as { error?: string } | null;
          throw new Error(payload?.error ?? "Falha ao buscar histórico competitivo.");
        }

        const payload = (await response.json()) as PriceIntelligenceResult;
        const summary = buildCompetitorInsights(payload.records ?? []);

        if (!cancelled) {
          setCompetitorInsights(summary);
        }
      } catch (err) {
        if (!cancelled) {
          setCompetitorError(err instanceof Error ? err.message : "Falha ao buscar histórico competitivo.");
        }
      } finally {
        if (!cancelled) {
          setCompetitorLoading(false);
        }
      }
    }

    void loadCompetitors();

    return () => {
      cancelled = true;
    };
  }, [activeTab, selectedItem?.pncpControlNumber]);

  const handleAddToAgenda = async () => {
    if (!selectedItem || agendaLoading || agendaAdded) return;
    if (!selectedItem.pncpControlNumber) {
      setAgendaError("Esta licitação não tem vínculo PNCP para entrar na agenda automaticamente.");
      return;
    }
    setAgendaLoading(true);
    setAgendaError(null);
    try {
      const response = await fetch("/api/agenda", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ opportunityId: selectedItem.pncpControlNumber, createdFrom: "minhas-licitacoes" })
      });
      if (!response.ok) {
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error ?? "Falha ao adicionar na agenda.");
      }
      setAgendaAdded(true);
    } catch (err) {
      setAgendaError(err instanceof Error ? err.message : "Falha ao adicionar na agenda.");
    } finally {
      setAgendaLoading(false);
    }
  };

  if (!selectedItem) {
    return (
      <div className="rounded-2xl border border-white/10 bg-bg-slate-950 dark:bg-slate-950 p-5 text-sm text-slate-400">
        Selecione uma licitação para abrir o painel de inteligência.
      </div>
    );
  }

  const decision = resolveDecisionSnapshot(selectedItem);
  const timeline = resolveTimeline(detail, selectedItem);
  const structured = detail?.analysisSnapshots[0]?.aiInsight?.structuredAnalysis ?? null;
  const unusualRequirements = resolveUnusualRequirements(detail);
  const attachments = resolveAttachments(detail);
  const value = selectedItem.opportunityAssessment?.estimatedTotalValueCents ?? null;
  const minimumPrice = value ? Math.round(value * 0.806) : null;
  const competitivePrice = value ? Math.round(value * 0.951) : null;

  return (
    <div className="overflow-hidden rounded-2xl border border-white/10 bg-bg-slate-950 dark:bg-slate-950 shadow-[0_24px_70px_-45px_rgba(0,0,0,0.95)]">
      <div className="border-b border-white/10 px-4 py-4">
        <div className="flex items-start justify-between gap-3">
          <p className="text-xs font-semibold text-slate-300">Detalhes da licitação</p>
          <div className="flex items-center gap-2">
            <span
              className={cn(
                "rounded-full px-2 py-1 text-[10px] font-semibold",
                decision.verdict === "PARTICIPAR"
                  ? "bg-emerald-500/15 text-emerald-200"
                  : decision.verdict === "NÃO_PARTICIPAR"
                    ? "bg-rose-500/15 text-rose-200"
                    : "bg-blue-500/15 text-blue-200"
              )}
            >
              {decision.verdict === "REVISAR" ? "Decisão necessária" : decision.verdict.replaceAll("_", " ")}
            </span>
            <Star className="h-4 w-4 text-yellow-300" />
            <button
              type="button"
              onClick={onClose}
              className="inline-flex h-7 w-7 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-card/10 hover:text-white"
              title="Fechar detalhes"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>
        <h3 className="mt-4 line-clamp-4 text-base font-semibold leading-6 tracking-tight text-white">
          {buildBoardCardTitle(selectedItem)}
        </h3>
        <p className="mt-3 text-sm text-slate-400">{selectedItem.agency}</p>

        <div className="-mx-1 mt-4 flex overflow-x-auto border-b border-white/10 px-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
          {[
            ["resumo", "Resumo"],
            ["inteligencia", "Inteligência"],
            ["concorrentes", "Concorrentes"],
            ["documentos", "Documentos"]
          ].map(([id, label]) => (
            <button
              key={id}
              type="button"
              onClick={() => setActiveTab(id as typeof activeTab)}
              className={cn(
                "-mb-px shrink-0 px-3 py-2 text-xs font-medium transition-colors",
                activeTab === id
                  ? "border-b-2 border-blue-400 text-blue-300"
                  : "text-slate-400 hover:text-white"
              )}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      <div className="max-h-[calc(100vh-12rem)] overflow-y-auto px-4 py-4">
        {loading ? (
          <PanelState
            icon={Loader2}
            title="Atualizando inteligência"
            description="Estruturando edital, riscos e anexos desta licitação."
            spin
          />
        ) : error ? (
          <PanelState
            icon={CircleAlert}
            title="Falha ao carregar a leitura estruturada"
            description={error}
          />
        ) : (
          <div className="space-y-4">
            {activeTab === "resumo" ? (
              <>
                <PanelTabHeader
                  title="Resumo da licitação"
                  description="Visão executiva com dados essenciais e prazos operacionais." 
                />
                <div className="space-y-3">
                  <PanelInfoRow
                    label="Valor estimado"
                    value={value ? formatCurrencyBRL(value) : "Em leitura"}
                  />
                  <PanelInfoRow label="Data de abertura" value={selectedItem.displaySessionDate} />
                  <PanelInfoRow
                    label="Modalidade"
                    value={structured?.resumo.modo_disputa ?? "Pregão eletrônico"}
                  />
                  <PanelInfoRow
                    label="Tipo"
                    value={structured?.resumo.criterio_julgamento ?? "Menor preço"}
                  />
                  <PanelInfoRow
                    label="Objeto"
                    value={
                      selectedItem.procurementObject
                        ? summarizeOpportunityObject(selectedItem.procurementObject, 260)
                        : "Objeto ainda em consolidação."
                    }
                  />
                </div>

                <PanelSection title="Prazos operacionais" eyebrow="Janela de execução">
                  <div className="space-y-2">
                    {timeline.map((item) => (
                      <PanelInfoRow key={item.label} label={item.label} value={item.value} />
                    ))}
                  </div>
                </PanelSection>

                <PricingPanelBlock
                  minimumPrice={minimumPrice}
                  competitivePrice={competitivePrice}
                  confidence={computeWinProbability(selectedItem)}
                />
              </>
            ) : null}

            {activeTab === "inteligencia" ? (
              <div className="space-y-3">
                <PanelTabHeader
                  title="Inteligência da oportunidade"
                  description="Leitura de risco, decisão recomendada e exigências críticas." 
                />
                <PanelInfoRow label="Decisão IA" value={`${decision.verdict.replaceAll("_", " ")} (${decision.confidence}%)`} />
                <PanelInfoRow label="Risco" value={resolveRiskLabel(selectedItem)} />
                <PanelInfoRow label="Complexidade" value={resolveComplexity(selectedItem).label} />
                <PanelInfoRow label="Motivo" value={decision.reason} />
                <PanelSection title="Habilitação fora do padrão" eyebrow="Risco de bloqueio">
                  {unusualRequirements.length === 0 ? (
                    <PanelHint text="Nenhuma exigência fora do padrão foi destacada nesta rodada." />
                  ) : (
                    <div className="space-y-2">
                      {unusualRequirements.map((requirement) => (
                        <PanelInfoRow
                          key={requirement.id}
                          label={requirement.title}
                          value={requirement.description}
                        />
                      ))}
                    </div>
                  )}
                </PanelSection>
              </div>
            ) : null}

            {activeTab === "concorrentes" ? (
              <div className="space-y-3">
                <PanelTabHeader
                  title="Concorrência do segmento"
                  description="Mapa dos concorrentes mais recorrentes com base em históricos similares." 
                />
                <PanelInfoRow
                  label="Pressão competitiva"
                  value={
                    detail?.opportunityAssessment?.competitionSummary ??
                    "Competição ainda não estruturada com precisão nesta rodada."
                  }
                />
                <PanelInfoRow
                  label="Chance de ganho"
                  value={`${computeWinProbability(selectedItem)}%`}
                />

                {competitorLoading ? (
                  <PanelState
                    icon={Loader2}
                    title="Mapeando concorrentes do segmento"
                    description="Consolidando participação e vencedores homologados com base em histórico similar."
                    spin
                  />
                ) : null}

                {competitorError ? (
                  <PanelHint text={competitorError} />
                ) : null}

                {!competitorLoading && !competitorError && competitorInsights ? (
                  competitorInsights.items.length === 0 ? (
                    <PanelHint text="Ainda não encontramos vencedores recorrentes suficientes para este segmento." />
                  ) : (
                    <>
                      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                        <PanelKpi label="Concorrentes" value={String(competitorInsights.competitorsFound)} />
                        <PanelKpi label="Vitórias mapeadas" value={String(competitorInsights.winnersMapped)} />
                        <PanelKpi label="Registros úteis" value={String(competitorInsights.totalRecordsWithSupplier)} />
                      </div>

                      <PanelSection title="Principais concorrentes do segmento" eyebrow="Ranking competitivo">
                        <div className="space-y-2">
                          {competitorInsights.items.map((competitor, index) => {
                            // Mascarar CNPJ para segurança (mostrar apenas últimos 4 dígitos)
                            const maskedCnpj = competitor.cnpj
                              ? `***.***.***-${competitor.cnpj.slice(-2)}`
                              : "CNPJ não identificado";
                            return (
                              <div key={competitor.id} className="rounded-lg border border-white/10 bg-gray-900/70 p-3 dark:bg-gray-950/70">
                                <div className="flex items-start justify-between gap-3">
                                  <div className="min-w-0">
                                    <p className="truncate text-sm font-semibold text-white">
                                      {index + 1}. {competitor.name}
                                    </p>
                                    <p className="mt-1 text-xs text-slate-400">
                                      {maskedCnpj}
                                    </p>
                                  </div>
                                  <span className="rounded-full border border-blue-400/30 bg-blue-500/10 px-2 py-1 text-[11px] font-semibold text-blue-200">
                                    Score {competitor.relevanceScore}
                                  </span>
                                </div>

                                <div className="mt-3 grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                                  <MetricPill
                                    label="Participações"
                                    value={String(competitor.appearances)}
                                    tone="warning"
                                  />
                                  <MetricPill
                                    label="Vitórias"
                                    value={`${competitor.wins} (${competitor.winRate}%)`}
                                    tone={competitor.winRate >= 40 ? "success" : "danger"}
                                  />
                                </div>

                                <div className="mt-3 space-y-1 text-xs text-slate-400">
                                  <p>Última atuação: {competitor.lastResultLabel}</p>
                                  <p>Recência: {competitor.recencyLabel}</p>
                                  <p>Órgão mais recorrente: {competitor.topAgency ?? "Sem órgão recorrente"}</p>
                                </div>

                                {/* Validar URL antes de exibir link */}
                                {(() => {
                                  const url = competitor.lastSourceUrl;
                                  if (!url) return null;
                                  try {
                                    const parsed = new URL(url);
                                    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
                                    return (
                                      <a
                                        href={parsed.href}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="mt-3 inline-flex text-xs font-semibold text-blue-300 hover:text-blue-200"
                                      >
                                        Ver referência do histórico
                                      </a>
                                    );
                                  } catch {
                                    return null;
                                  }
                                })()}
                              </div>
                            );
                          })}
                          </div>
                        </PanelSection>
                    </>
                  )
                ) : null}
              </div>
            ) : null}

            {activeTab === "documentos" ? (
              <div className="space-y-3">
                <PanelTabHeader
                  title="Documentos da licitação"
                  description="Apenas fontes, anexos e visualização dos documentos usados na análise." 
                />

                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                  <PanelKpi label="Anexos" value={String(attachments.length)} />
                  <PanelKpi label="Pré-visualização" value={previewUrl ? "Ativa" : "Selecione"} />
                </div>

                {attachments.length === 0 ? (
                  <PanelHint text="Nenhuma fonte com visualização inline foi encontrada nesta licitação." />
                ) : (
                  <PanelSection title="Fontes documentais" eyebrow="Base da análise">
                    <div className="flex flex-wrap gap-2">
                      {attachments.map((attachment) => (
                        <button
                          key={attachment.url}
                          type="button"
                          onClick={() => onPreviewChange(attachment.url)}
                          className={cn(
                            "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                            previewUrl === attachment.url
                              ? "border-blue-400 bg-blue-500/15 text-blue-100"
                              : "border-white/10 bg-card/[0.03] text-slate-300 hover:bg-card/[0.08]"
                          )}
                        >
                          {attachment.label}
                        </button>
                      ))}
                    </div>

                    {previewUrl ? (
                      <div className="overflow-hidden rounded-2xl border border-white/10 bg-black/20">
                        <iframe
                          title="Visualização do documento"
                          src={previewUrl}
                          className="h-[360px] w-full bg-card"
                          loading="lazy"
                          sandbox="allow-scripts allow-same-origin"
                        />
                      </div>
                    ) : null}
                  </PanelSection>
                )}
              </div>
            ) : null}

            <div className="mt-4 rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/75 p-4">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
              Ações da licitação
            </p>
            <div className="mt-3 rounded-lg border border-white/10 bg-bg-slate-950 dark:bg-slate-950 p-3">
              <label className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Mover licitação
              </label>
              <select
                value={resolveDecisionStage(selectedItem)}
                disabled={busy}
                onChange={(event) => {
                  const option = MANUAL_STAGE_OPTIONS.find(
                    (candidate) => candidate.id === event.target.value
                  );

                  if (option) {
                    onMove(selectedItem.id, option.targetStage);
                  }
                }}
                className="mt-2 h-11 w-full rounded-xl border border-white/10 bg-bg-slate-950 dark:bg-slate-950 px-3 text-sm font-semibold text-slate-100 outline-none transition-colors hover:border-white/20 focus:border-blue-400/60 disabled:cursor-wait disabled:opacity-60"
              >
                {MANUAL_STAGE_OPTIONS.map((option) => (
                  <option key={option.id} value={option.id} className="bg-bg-slate-950 dark:bg-slate-950 text-slate-100">
                    {option.label}
                  </option>
                ))}
              </select>
              <p className="mt-2 text-xs leading-5 text-slate-500">
                Você também pode arrastar o card para a coluna desejada.
              </p>
            </div>

            <div className="grid grid-cols-1 gap-2 pt-1 sm:grid-cols-2">
              <Button
                asChild
                className="h-11 rounded-xl bg-emerald-600 text-sm font-semibold text-white hover:bg-emerald-500"
              >
                <Link href={`/opportunities/${selectedItem.id}` as Route}>Ver análise completa</Link>
              </Button>
              <Button
                type="button"
                disabled={busy}
                onClick={() => onAdvance(selectedItem.id)}
                className="h-11 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-500"
              >
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
                Criar proposta
              </Button>
            </div>
            <Button
              type="button"
              disabled={agendaLoading || agendaAdded || !selectedItem.pncpControlNumber}
              onClick={handleAddToAgenda}
              className={cn(
                "h-10 w-full gap-2 rounded-xl text-sm font-semibold transition-colors",
                agendaAdded
                  ? "border border-emerald-400/30 bg-emerald-500/10 text-emerald-300 hover:bg-emerald-500/15"
                  : "border border-violet-400/30 bg-violet-500/10 text-violet-200 hover:bg-violet-500/20"
              )}
            >
              {agendaLoading ? (
                <Loader2 className="h-4 w-4 animate-spin" />
              ) : (
                <CalendarPlus className="h-4 w-4" />
              )}
              {agendaAdded ? "Adicionado à agenda" : selectedItem.pncpControlNumber ? "Adicionar à agenda" : "Sem vínculo PNCP para agenda"}
            </Button>
            {agendaError ? (
              <p className="text-xs text-rose-300">{agendaError}</p>
            ) : null}
            <Button
              type="button"
              variant="outline"
              disabled={busy}
              onClick={() => {
                if (window.confirm(`Tem certeza que deseja ignorar "${selectedItem.caseName}"? Esta ação pode ser desfeita.`)) {
                  onIgnore(selectedItem.id);
                }
              }}
              className="h-10 w-full rounded-xl border-white/10 bg-card/[0.03] text-sm font-semibold text-slate-300 hover:bg-card/[0.08]"
            >
              Ignorar licitação
            </Button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

function CommandMetric({
  icon: Icon,
  label,
  value,
  hint,
  tone
}: {
  icon: typeof Banknote;
  label: string;
  value: string;
  hint: string;
  tone: "success" | "info" | "danger" | "warning" | "neutral";
}) {
  const valueClass =
    tone === "success"
      ? "text-[text-green-300 dark:text-green-200]"
      : tone === "danger"
        ? "text-[text-rose-300 dark:text-rose-200]"
        : tone === "warning"
          ? "text-[text-amber-300 dark:text-amber-200]"
          : tone === "info"
            ? "text-[text-blue-300 dark:text-blue-200]"
            : "text-white";

  return (
    <div className="rounded-2xl border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/80 px-4 py-4 shadow-[0_18px_55px_-45px_rgba(0,0,0,0.9)]">
      <div className="flex items-center gap-2 text-slate-400">
        <Icon className="h-4 w-4" />
        <p className="text-xs font-medium">{label}</p>
      </div>
      <p className={cn("mt-3 break-words text-xl font-semibold tracking-tight 2xl:text-2xl", valueClass)}>{value}</p>
      <p className="mt-2 text-xs leading-5 text-slate-500">{hint}</p>
    </div>
  );
}

function PricingPanelBlock({
  minimumPrice,
  competitivePrice,
  confidence
}: {
  minimumPrice: number | null;
  competitivePrice: number | null;
  confidence: number;
}) {
  return (
    <section className="rounded-2xl border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/75 p-4">
      <h4 className="text-sm font-semibold text-white">Inteligência de preços</h4>
      <div className="mt-4 space-y-3 text-sm">
        <PricingLine label="Base selecionada" value="Internet / Fornecedores" badge />
        <PricingLine
          label="Preço mínimo viável"
          value={minimumPrice ? formatCurrencyBRL(minimumPrice) : "Aguardando dados"}
        />
        <PricingLine
          label="Preço competitivo sugerido"
          value={competitivePrice ? formatCurrencyBRL(competitivePrice) : "Aguardando dados"}
        />
        <PricingLine label="Margem estimada" value={confidence >= 70 ? "15,2%" : "Em revisão"} />
        <PricingLine label="Confiança dos dados" value={confidence >= 70 ? "Alta" : confidence >= 45 ? "Média" : "Baixa"} />
      </div>
    </section>
  );
}

function PricingLine({
  label,
  value,
  badge = false
}: {
  label: string;
  value: string;
  badge?: boolean;
}) {
  return (
    <div className="flex items-center justify-between gap-3">
      <span className="text-xs text-slate-400">{label}</span>
      <span
        className={cn(
          "text-right text-sm font-semibold text-white",
          badge && "rounded-full bg-blue-500/15 px-2 py-1 text-xs text-blue-200"
        )}
      >
        {value}
      </span>
    </div>
  );
}

function MetricPill({
  label,
  value,
  tone
}: {
  label: string;
  value: string;
  tone: "success" | "warning" | "danger";
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-400/20 bg-emerald-400/[0.08] text-[text-green-300 dark:text-green-200]"
      : tone === "warning"
        ? "border-amber-400/20 bg-amber-400/[0.08] text-[text-amber-300 dark:text-amber-200]"
        : "border-rose-400/20 bg-rose-400/[0.08] text-[text-rose-300 dark:text-rose-200]";

  return (
    <div className={cn("rounded-[18px] border px-3 py-3", toneClass)}>
      <p className="text-[11px] uppercase tracking-[0.18em] text-slate-500 dark:text-slate-400">{label}</p>
      <p className="mt-2 text-base font-semibold">{value}</p>
    </div>
  );
}

function PanelSection({
  title,
  eyebrow,
  children
}: {
  title: string;
  eyebrow: string;
  children: React.ReactNode;
}) {
  return (
    <section className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[text-blue-300 dark:text-blue-200]">
        {eyebrow}
      </p>
      <h4 className="mt-2 text-sm font-semibold text-white">{title}</h4>
      <div className="mt-4">{children}</div>
    </section>
  );
}

function PanelTabHeader({
  title,
  description
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-4 py-3">
      <p className="text-sm font-semibold text-white">{title}</p>
      <p className="mt-1 text-sm leading-6 text-slate-400">{description}</p>
    </div>
  );
}

function PanelKpi({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-3 py-3">
      <p className="text-[11px] font-medium text-slate-400">{label}</p>
      <p className="mt-1 text-base font-semibold text-white">{value}</p>
    </div>
  );
}

function PanelInfoRow({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-4 py-3">
      <p className="text-xs font-medium text-slate-400">{label}</p>
      <p className="mt-1 text-sm leading-6 text-[text-slate-200 dark:text-slate-100]">{value}</p>
    </div>
  );
}

function PanelHint({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/60 px-4 py-4 text-sm leading-6 text-[text-slate-400 dark:text-slate-400]">
      {text}
    </div>
  );
}

function PanelState({
  icon: Icon,
  title,
  description,
  spin = false
}: {
  icon: typeof Loader2;
  title: string;
  description: string;
  spin?: boolean;
}) {
  return (
    <div className="rounded-lg border border-white/10 bg-[bg-gray-900 dark:bg-gray-950]/70 px-4 py-6 text-center">
      <Icon className={cn("mx-auto h-5 w-5 text-[text-blue-300 dark:text-blue-200]", spin && "animate-spin")} />
      <p className="mt-3 text-sm font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[text-slate-400 dark:text-slate-400]">{description}</p>
    </div>
  );
}

function mapInitialPipelineItems(initialItems: OpportunityPipelineBoardItem[]) {
  return initialItems.map((item) => ({
    ...item,
    stage: normalizeOpportunityPipelineStage(item.opportunityPipelineStage)
  }));
}

function computeOpportunityRank(item: OpportunityPipelineCardState) {
  const value = item.opportunityAssessment?.estimatedTotalValueCents ?? 0;
  const valueScore = Math.min(40, Math.log10(Math.max(value / 100, 1)) * 8.5);
  const winProbability = computeWinProbability(item);
  const urgency = resolveUrgency(item.sessionDate).score;
  const decisionBonus =
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
      ? 18
      : item.opportunityAssessment?.executiveStatus === "ENTRAR_COM_CAUTELA"
        ? 8
        : item.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
          ? -20
          : 0;
  const processingPenalty = item.isProcessing ? -8 : 0;

  return valueScore + winProbability * 0.42 + urgency * 0.28 + decisionBonus + processingPenalty;
}

function computeWinProbability(item: OpportunityPipelineCardState) {
  const base =
    typeof item.opportunityAssessment?.commercialScore === "number"
      ? item.opportunityAssessment.commercialScore
      : item.isProcessing
        ? 38
        : 46;

  const executiveAdjustment =
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
      ? 10
      : item.opportunityAssessment?.executiveStatus === "ENTRAR_COM_CAUTELA"
        ? 0
        : item.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
          ? -18
          : 0;

  const riskAdjustment =
    item.overallRisk === "LOW" ? 6 : item.overallRisk === "MEDIUM" ? -4 : -16;

  return clamp(Math.round(base + executiveAdjustment + riskAdjustment), 8, 97);
}

function resolveDecisionStage(item: OpportunityPipelineCardState): DecisionStageId {
  if (item.stage === "GANHA" || item.status === "COMPLETED") {
    return "FINALIZADAS";
  }

  if (item.stage === "ACOMPANHAMENTO") {
    return item.hasActiveBidAutomation ? "PARTICIPANDO" : "MONITORAMENTO";
  }

  if (
    item.stage === "APROVADA" ||
    item.opportunityAssessment?.executiveStatus === "PRIORIZAR"
  ) {
    return item.hasPendingProposal ? "PROPOSTA_PENDENTE" : "VAMOS_PARTICIPAR";
  }

  if (item.stage === "EM_ANALISE" || item.isProcessing || item.overallRisk === "HIGH") {
    return "EM_ANALISE";
  }

  if (item.stage === "DESCARTADA") {
    return "EM_ANALISE";
  }

  return "EM_ANALISE";
}

function resolveDecisionSnapshot(item: OpportunityPipelineCardState) {
  const commercialScore = item.opportunityAssessment?.commercialScore ?? null;
  const executiveStatus = item.opportunityAssessment?.executiveStatus ?? null;
  const semantic = resolveDecisionLabel(commercialScore, executiveStatus);
  const confidence = computeWinProbability(item);

  if (executiveStatus === "PRIORIZAR" || confidence >= 70) {
    return {
      verdict: "PARTICIPAR" as const,
      confidence,
      reason:
        semantic.label ?? "Valor, aderência e competição sugerem entrada com prioridade operacional."
    };
  }

  if (executiveStatus === "NAO_PRIORIZAR" || confidence <= 34) {
    return {
      verdict: "NÃO_PARTICIPAR" as const,
      confidence,
      reason:
        semantic.label ?? "Oportunidade com aderência fraca, risco alto ou baixo retorno esperado."
    };
  }

  return {
    verdict: "REVISAR" as const,
    confidence,
    reason:
      semantic.label ?? "Vale aprofundar edital, exigências e precificação antes da decisão final."
  };
}

function resolveFinancialLabel(valueCents: number | null, winProbability: number) {
  if (valueCents && valueCents >= 50000000 && winProbability >= 70) {
    return {
      label: "Alta aderência",
      className: "bg-[bg-emerald-950/50 dark:bg-emerald-900/50] text-[text-green-300 dark:text-green-200]"
    };
  }

  if ((valueCents && valueCents >= 10000000) || winProbability >= 48) {
    return {
      label: "Média",
      className: "bg-[bg-amber-950/50 dark:bg-amber-900/50] text-[text-amber-300 dark:text-amber-200]"
    };
  }

  return {
    label: "Baixa",
    className: "bg-red-950/50 text-rose-300 dark:bg-red-900/50 dark:text-rose-200"
  };
}

function resolveComplexity(item: OpportunityPipelineCardState) {
  const objectLength = item.procurementObject?.length ?? 0;
  const riskWeight = item.overallRisk === "HIGH" ? 2 : item.overallRisk === "MEDIUM" ? 1 : 0;
  const processingWeight = item.isProcessing ? 1 : 0;
  const textWeight = objectLength > 280 ? 2 : objectLength > 140 ? 1 : 0;
  const score = riskWeight + processingWeight + textWeight;

  if (score >= 3) {
    return {
      label: "Difícil",
      tone: "danger" as const
    };
  }

  if (score >= 1) {
    return {
      label: "Médio",
      tone: "warning" as const
    };
  }

  return {
    label: "Fácil",
    tone: "success" as const
  };
}

function resolveUrgency(sessionDate: string) {
  const target = new Date(sessionDate);
  const diffMs = target.getTime() - Date.now();
  const diffHours = Math.round(diffMs / (1000 * 60 * 60));

  if (!Number.isFinite(diffHours)) {
    return {
      label: "Prazo indefinido",
      helper: "Sem data consolidada",
      tone: "warning" as const,
      pulse: false,
      score: 28
    };
  }

  if (diffHours <= 24) {
    return {
      label: "Menos de 24h",
      helper: "Janela crítica para decidir",
      tone: "danger" as const,
      pulse: true,
      score: 100
    };
  }

  if (diffHours <= 48) {
    return {
      label: "Menos de 48h",
      helper: "Entrar rápido ou descartar",
      tone: "warning" as const,
      pulse: false,
      score: 82
    };
  }

  if (diffHours <= 120) {
    return {
      label: `${Math.ceil(diffHours / 24)} dias`,
      helper: "Prazo relevante",
      tone: "warning" as const,
      pulse: false,
      score: 56
    };
  }

  return {
    label: `${Math.ceil(diffHours / 24)} dias`,
    helper: "Ainda há janela de preparação",
    tone: "success" as const,
    pulse: false,
    score: 22
  };
}

function resolveRiskLabel(item: OpportunityPipelineCardState) {
  if (item.overallRisk === "LOW") {
    return "Sem risco relevante";
  }

  if (item.overallRisk === "MEDIUM") {
    return "Atenção";
  }

  return "Restritivo";
}

function buildCommandMetrics(items: OpportunityPipelineCardState[]) {
  const totalValueCents = items.reduce(
    (sum, item) => sum + (item.opportunityAssessment?.estimatedTotalValueCents ?? 0),
    0
  );
  const recommendedCount = items.filter((item) => computeWinProbability(item) >= 70).length;
  const pendingDecisions = items.filter((item) => {
    const stage = resolveDecisionStage(item);
    return stage === "EM_ANALISE" || stage === "VAMOS_PARTICIPAR";
  }).length;
  const criticalAlerts = items.filter((item) => {
    const urgency = resolveUrgency(item.sessionDate);
    return item.overallRisk === "HIGH" || urgency.score >= 82;
  }).length;

  const successRate =
    items.length === 0
      ? 0
      : Math.round(
          items.reduce((sum, item) => sum + computeWinProbability(item), 0) / items.length
        );

  return {
    totalValueCents,
    recommendedCount,
    pendingDecisions,
    criticalAlerts,
    successRate
  };
}

const PERFORMANCE_COLORS: Record<DecisionStageId, string> = {
  EM_ANALISE: "text-amber-500 dark:text-amber-400",
  VAMOS_PARTICIPAR: "text-emerald-400 dark:text-emerald-300",
  PROPOSTA_PENDENTE: "text-blue-400 dark:text-blue-300",
  PARTICIPANDO: "text-violet-400 dark:text-violet-300",
  MONITORAMENTO: "text-cyan-400 dark:text-cyan-300",
  FINALIZADAS: "text-teal-400 dark:text-teal-300"
};

function buildPerformanceRows(items: OpportunityPipelineCardState[]): PerformanceRow[] {
  const total = Math.max(items.length, 1);

  return DECISION_STAGES.map((stage) => {
    const count = items.filter((item) => resolveDecisionStage(item) === stage.id).length;

    return {
      id: stage.id,
      label: stage.title,
      count,
      percentage: Math.round((count / total) * 100),
      color: PERFORMANCE_COLORS[stage.id]
    };
  });
}

function buildPerformanceGradient(rows: PerformanceRow[]) {
  const total = rows.reduce((sum, row) => sum + row.count, 0);

  if (total === 0) {
    return "conic-gradient(rgba(148,163,184,0.35) 0deg 360deg)";
  }

  let current = 0;
  const segments = rows
    .filter((row) => row.count > 0)
    .map((row) => {
      const size = (row.count / total) * 360;
      const start = current;
      const end = current + size;
      current = end;
      return `${row.color} ${start}deg ${end}deg`;
    });

  return `conic-gradient(${segments.join(", ")})`;
}

function buildPipelineAlerts(items: OpportunityPipelineCardState[]): PipelineAlert[] {
  const alerts: PipelineAlert[] = [];
  const usedIds = new Set<string>();

  const addAlert = (
    item: OpportunityPipelineCardState | undefined,
    title: string,
    detail: string,
    tone: PipelineAlert["tone"]
  ) => {
    if (!item || usedIds.has(item.id)) {
      return;
    }

    usedIds.add(item.id);
    alerts.push({
      id: `${title}-${item.id}`,
      title,
      detail,
      tone
    });
  };

  const criticalDeadline = items.find((item) => resolveUrgency(item.sessionDate).score >= 82);
  if (criticalDeadline) {
    addAlert(
      criticalDeadline,
      "Prazo crítico",
      `${criticalDeadline.editalNumber || "Edital"} - ${resolveUrgency(criticalDeadline.sessionDate).helper}`,
      "danger"
    );
  }

  addAlert(
    items.find((item) => item.overallRisk === "HIGH"),
    "Risco elevado",
    "Existe licitação pedindo revisão antes da decisão.",
    "danger"
  );

  addAlert(
    items.find((item) => computeWinProbability(item) >= 70),
    "Boa licitação",
    "Há licitação com alta aderência para priorizar.",
    "success"
  );

  if (alerts.length < 3 && items.length > 0) {
    addAlert(
      items[0],
      "Nova licitação",
      `${items.length} licitações em gestão.`,
      "info"
    );
  }

  if (alerts.length === 0) {
    return [
      {
        id: "empty-my-biddings",
        title: "Área pronta",
        detail: "Adicione licitações pelo Radar para começar a decidir.",
        tone: "info"
      }
    ];
  }

  return alerts.slice(0, 3);
}

function buildCompetitorInsights(records: HistoricalPriceResult[]): CompetitorInsightsSummary {
  const rows = records.filter(
    (record) => Boolean((record.supplierName ?? "").trim()) || Boolean((record.supplierCnpj ?? "").trim())
  );

  const grouped = new Map<string, {
    key: string;
    name: string;
    cnpj: string | null;
    appearances: number;
    wins: number;
    lastDateMs: number | null;
    lastDateLabel: string;
    lastSourceUrl: string | null;
    agencyFrequency: Map<string, number>;
  }>();

  for (const record of rows) {
    const cnpj = normalizeCompetitorCnpj(record.supplierCnpj);
    const name = (record.supplierName ?? "").trim() || "Fornecedor não identificado";
    const key = cnpj ?? normalizeCompetitorName(name);

    if (!key) {
      continue;
    }

    const dateLabel = resolveRecordDateLabel(record);
    const dateMs = resolveRecordDateMs(record);
    const agency = (record.agencyName ?? "").trim();
    const existing = grouped.get(key);

    if (!existing) {
      const frequency = new Map<string, number>();
      if (agency) {
        frequency.set(agency, 1);
      }

      grouped.set(key, {
        key,
        name,
        cnpj,
        appearances: 1,
        wins: 1,
        lastDateMs: dateMs,
        lastDateLabel: dateLabel,
        lastSourceUrl: record.sourceUrl,
        agencyFrequency: frequency
      });
      continue;
    }

    existing.appearances += 1;
    existing.wins += 1;

    if (agency) {
      existing.agencyFrequency.set(agency, (existing.agencyFrequency.get(agency) ?? 0) + 1);
    }

    if (dateMs && (!existing.lastDateMs || dateMs > existing.lastDateMs)) {
      existing.lastDateMs = dateMs;
      existing.lastDateLabel = dateLabel;
      existing.lastSourceUrl = record.sourceUrl;
    }
  }

  const items: CompetitorInsightItem[] = Array.from(grouped.values())
    .map((entry) => {
      const topAgency = Array.from(entry.agencyFrequency.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
      const winRate = entry.appearances > 0 ? Math.round((entry.wins / entry.appearances) * 100) : 0;
      const recencyDays = entry.lastDateMs
        ? Math.max(0, Math.floor((Date.now() - entry.lastDateMs) / (1000 * 60 * 60 * 24)))
        : null;
      const recencyBonus = recencyDays == null ? 0 : recencyDays <= 30 ? 24 : recencyDays <= 90 ? 16 : recencyDays <= 180 ? 8 : 2;
      const relevanceScore = Math.round(entry.wins * 12 + entry.appearances * 6 + recencyBonus);

      return {
        id: entry.key,
        name: entry.name,
        cnpj: entry.cnpj,
        appearances: entry.appearances,
        wins: entry.wins,
        winRate,
        recencyLabel: recencyDays == null ? "Sem data" : recencyDays === 0 ? "Hoje" : `${recencyDays} dia(s)`,
        lastResultLabel: entry.lastDateLabel,
        topAgency,
        lastSourceUrl: entry.lastSourceUrl,
        relevanceScore
      };
    })
    .sort((a, b) => {
      if (b.relevanceScore !== a.relevanceScore) {
        return b.relevanceScore - a.relevanceScore;
      }

      if (b.wins !== a.wins) {
        return b.wins - a.wins;
      }

      return b.appearances - a.appearances;
    })
    .slice(0, 8);

  const winnersMapped = rows.length;

  return {
    competitorsFound: grouped.size,
    totalRecordsWithSupplier: rows.length,
    winnersMapped,
    items
  };
}

function resolveRecordDateMs(record: HistoricalPriceResult) {
  const dateValue = record.homologationDate ?? record.resultDate ?? record.publicationDate;
  if (!dateValue) {
    return null;
  }

  const parsed = new Date(dateValue).getTime();
  return Number.isFinite(parsed) ? parsed : null;
}

function resolveRecordDateLabel(record: HistoricalPriceResult) {
  const dateValue = record.homologationDate ?? record.resultDate ?? record.publicationDate;
  if (!dateValue) {
    return "Data não informada";
  }

  const parsed = new Date(dateValue);
  if (Number.isNaN(parsed.getTime())) {
    return "Data não informada";
  }

  return parsed.toLocaleDateString("pt-BR");
}

function normalizeCompetitorCnpj(value: string | null | undefined) {
  const digits = String(value ?? "").replace(/\D/g, "");
  if (digits.length !== 14) {
    return null;
  }

  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12)}`;
}

function normalizeCompetitorName(value: string | null | undefined) {
  return String(value ?? "")
    .normalize("NFKC")
    .trim()
    .toLowerCase()
    .replace(/\s+/g, " ")
    .slice(0, 180);
}

function resolveTimeline(
  detail: AnalysisDetailView | null,
  selectedItem: OpportunityPipelineCardState
) {
  const structured = detail?.analysisSnapshots[0]?.aiInsight?.structuredAnalysis;
  const proposalEnd = structured?.prazos.data_fim_propostas ?? null;
  const session = structured?.prazos.data_sessao ?? proposalEnd ?? selectedItem.displaySessionDate;

  return [
    {
      label: "Início das propostas",
      value: structured?.prazos.data_inicio_propostas ?? "Não identificado"
    },
    {
      label: "Fim das propostas",
      value: structured?.prazos.data_fim_propostas ?? "Não identificado"
    },
    {
      label: "Sessão",
      value: session
    }
  ];
}

function resolveUnusualRequirements(detail: AnalysisDetailView | null) {
  if (!detail) {
    return [];
  }

  return detail.extractedRequirements
    .filter(
      (requirement) =>
        requirement.category === "QUALIFICACAO_TECNICA" ||
        requirement.requirementMatch?.status === "NON_COMPLIANT" ||
        requirement.requirementMatch?.status === "MANUAL_REVIEW"
    )
    .slice(0, 5);
}

function resolveAttachments(detail: AnalysisDetailView | null) {
  if (!detail) {
    return [];
  }

  return detail.sourceReferences
    .map((source) => ({
      label: source.fileName || source.label,
      url: source.documentUrl || source.url
    }))
    .filter((item, index, array) => item.url && array.findIndex((candidate) => candidate.url === item.url) === index)
    .slice(0, 6);
}

function buildDefaultPreviewUrl(detail: AnalysisDetailView | null) {
  const first = resolveAttachments(detail)[0];
  return first?.url ?? null;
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
    maxLength: 88
  });
}

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

type FeedbackResult = "GANHOU" | "PERDEU" | "SEM_RESULTADO" | "NAO_PARTICIPOU";

const FEEDBACK_OPTIONS: Array<{
  result: FeedbackResult;
  label: string;
  description: string;
  accent: string;
  activeClass: string;
}> = [
  {
    result: "GANHOU",
    label: "Ganhamos",
    description: "Fomos declarados vencedores",
    accent: "border-emerald-400/30",
    activeClass: "border-emerald-400 bg-emerald-500/15 text-emerald-100"
  },
  {
    result: "PERDEU",
    label: "Perdemos",
    description: "Outro fornecedor venceu",
    accent: "border-rose-400/30",
    activeClass: "border-rose-400 bg-rose-500/15 text-rose-100"
  },
  {
    result: "SEM_RESULTADO",
    label: "Sem resultado",
    description: "Disputa encerrada sem decisão",
    accent: "border-amber-400/30",
    activeClass: "border-amber-400 bg-amber-500/15 text-amber-100"
  },
  {
    result: "NAO_PARTICIPOU",
    label: "Não participamos",
    description: "Optamos por não enviar proposta",
    accent: "border-slate-400/20",
    activeClass: "border-slate-400 bg-slate-500/15 text-slate-100"
  }
];

function FeedbackModal({
  analysisId,
  targetStage,
  itemName,
  onDone,
  onSkip
}: {
  analysisId: string;
  targetStage: OpportunityPipelineStage;
  itemName: string;
  onDone: (result: FeedbackResult, reason: string | null) => void;
  onSkip: () => void;
}) {
  // analysisId e targetStage são usados pelo componente pai para gerenciar estado
  // Podem ser usados futuramente para analytics ou validação
  void analysisId;
  void targetStage;

  const [selected, setSelected] = useState<FeedbackResult | null>(null);
  const [reason, setReason] = useState("");
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = () => {
    if (!selected || submitting) return;
    setSubmitting(true);
    onDone(selected, reason.trim() || null);
  };

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/70 p-4 backdrop-blur-sm">
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Registrar resultado da licitação"
        className="w-full max-w-md overflow-hidden rounded-2xl border border-white/10 bg-slate-950 shadow-2xl dark:bg-slate-950"
      >
        <div className="flex items-start justify-between gap-3 border-b border-white/10 px-5 py-4">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-blue-300">
              Finalizar licitação
            </p>
            <h3 className="mt-1 line-clamp-2 text-sm font-semibold leading-5 text-white">
              {itemName}
            </h3>
          </div>
          <button
            type="button"
            onClick={onSkip}
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-xl border border-white/10 text-slate-400 hover:bg-card/[0.05] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 py-4">
          <p className="text-sm text-slate-400">Qual foi o resultado desta licitação?</p>

          <div className="mt-3 grid grid-cols-2 gap-2">
            {FEEDBACK_OPTIONS.map((option) => (
              <button
                key={option.result}
                type="button"
                onClick={() => setSelected(option.result)}
                className={cn(
                  "flex flex-col rounded-xl border px-3 py-3 text-left transition-colors",
                  selected === option.result
                    ? option.activeClass
                    : `${option.accent} bg-card/[0.03] text-slate-300 hover:bg-card/[0.06]`
                )}
              >
                <span className="flex items-center gap-1.5 text-sm font-semibold">
                  {selected === option.result ? (
                    <CheckCircle2 className="h-4 w-4 shrink-0" />
                  ) : (
                    <span className="h-4 w-4 shrink-0 rounded-full border border-current opacity-40" />
                  )}
                  {option.label}
                </span>
                <span className="mt-1 pl-[22px] text-xs leading-4 opacity-70">
                  {option.description}
                </span>
              </button>
            ))}
          </div>

          {selected && selected !== "NAO_PARTICIPOU" ? (
            <div className="mt-3">
              <label className="text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-500">
                Observação (opcional)
              </label>
              <textarea
                value={reason}
                onChange={(event) => setReason(event.target.value)}
                maxLength={500}
                rows={2}
                placeholder="Ex: Perdemos por preço, exigência técnica impediu participação..."
                className="mt-1.5 w-full resize-none rounded-xl border border-white/10 bg-[bg-gray-900 dark:bg-gray-950] px-3 py-2.5 text-xs text-slate-200 outline-none placeholder:text-slate-600 focus:border-blue-400/60"
              />
            </div>
          ) : null}
        </div>

        <div className="flex items-center gap-2 border-t border-white/10 px-5 py-4">
          <Button
            type="button"
            disabled={!selected || submitting}
            onClick={handleSubmit}
            className="h-10 flex-1 rounded-xl bg-blue-600 text-sm font-semibold text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {submitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Registrar resultado
          </Button>
          <Button
            type="button"
            variant="outline"
            onClick={onSkip}
            className="h-10 rounded-xl border-white/10 bg-card/[0.03] text-sm font-semibold text-slate-300 hover:bg-card/[0.08]"
          >
            Pular
          </Button>
        </div>
      </div>
    </div>
  );
}
