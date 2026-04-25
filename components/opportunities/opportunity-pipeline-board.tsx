"use client";

import type { Route } from "next";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState, useTransition } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Bolt,
  Brain,
  Building2,
  CalendarClock,
  CircleAlert,
  FileText,
  Gauge,
  Loader2,
  Radar,
  ShieldAlert,
  Sparkles,
  Target,
  TimerReset,
  TrendingUp
} from "lucide-react";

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
import type { AnalysisDetailView } from "@/types/view-models";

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

type DecisionStageId =
  | "RADAR"
  | "PRE_ANALISE"
  | "ANALISE_COMPLETA"
  | "RISCOS"
  | "DECISAO"
  | "EXECUCAO"
  | "RESULTADO";

type IntelligencePayload = {
  ok: true;
  analysis: AnalysisDetailView;
};

const DECISION_STAGES: Array<{
  id: DecisionStageId;
  title: string;
  subtitle: string;
  icon: typeof Radar;
  accent: string;
  surface: string;
}> = [
  {
    id: "RADAR",
    title: "Radar",
    subtitle: "Entrada bruta do mercado",
    icon: Radar,
    accent: "from-cyan-400/30 via-cyan-400/10 to-transparent",
    surface: "border-cyan-400/20 bg-cyan-400/[0.06]"
  },
  {
    id: "PRE_ANALISE",
    title: "Pré-análise instantânea",
    subtitle: "Leitura sem PDF completo",
    icon: Bolt,
    accent: "from-sky-400/30 via-sky-400/10 to-transparent",
    surface: "border-sky-400/20 bg-sky-400/[0.06]"
  },
  {
    id: "ANALISE_COMPLETA",
    title: "Análise completa",
    subtitle: "IA + edital estruturado",
    icon: Brain,
    accent: "from-violet-400/30 via-violet-400/10 to-transparent",
    surface: "border-violet-400/20 bg-violet-400/[0.06]"
  },
  {
    id: "RISCOS",
    title: "Riscos e bloqueios",
    subtitle: "Restritivos e impeditivos",
    icon: ShieldAlert,
    accent: "from-rose-400/30 via-rose-400/10 to-transparent",
    surface: "border-rose-400/20 bg-rose-400/[0.06]"
  },
  {
    id: "DECISAO",
    title: "Decisão estratégica",
    subtitle: "Onde vale entrar",
    icon: Target,
    accent: "from-emerald-400/30 via-emerald-400/10 to-transparent",
    surface: "border-emerald-400/20 bg-emerald-400/[0.06]"
  },
  {
    id: "EXECUCAO",
    title: "Execução / acompanhamento",
    subtitle: "Operação ativa",
    icon: TimerReset,
    accent: "from-amber-400/30 via-amber-400/10 to-transparent",
    surface: "border-amber-400/20 bg-amber-400/[0.06]"
  },
  {
    id: "RESULTADO",
    title: "Resultado financeiro",
    subtitle: "Desfecho de receita",
    icon: TrendingUp,
    accent: "from-fuchsia-400/30 via-fuchsia-400/10 to-transparent",
    surface: "border-fuchsia-400/20 bg-fuchsia-400/[0.06]"
  }
];

export function OpportunityPipelineBoard({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const router = useRouter();
  const [items, setItems] = useState<OpportunityPipelineCardState[]>(() =>
    mapInitialPipelineItems(initialItems)
  );
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [detail, setDetail] = useState<AnalysisDetailView | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [updatingStageId, setUpdatingStageId] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    setItems(mapInitialPipelineItems(initialItems));
  }, [initialItems]);

  const rankedItems = useMemo(
    () =>
      [...items].sort((left, right) => {
        return computeOpportunityRank(right) - computeOpportunityRank(left);
      }),
    [items]
  );

  useEffect(() => {
    if (rankedItems.length === 0) {
      setSelectedId(null);
      return;
    }

    setSelectedId((current) =>
      current && rankedItems.some((item) => item.id === current) ? current : rankedItems[0]?.id ?? null
    );
  }, [rankedItems]);

  const groupedItems = useMemo(() => {
    const groups = Object.fromEntries(
      DECISION_STAGES.map((stage) => [stage.id, [] as OpportunityPipelineCardState[]])
    ) as Record<DecisionStageId, OpportunityPipelineCardState[]>;

    for (const item of rankedItems) {
      groups[resolveDecisionStage(item)].push(item);
    }

    return groups;
  }, [rankedItems]);

  const selectedSummary = rankedItems.find((item) => item.id === selectedId) ?? null;

  useEffect(() => {
    if (!selectedId) {
      setDetail(null);
      setDetailError(null);
      setPreviewUrl(null);
      return;
    }

    const controller = new AbortController();
    setDetailLoading(true);
    setDetailError(null);

    void fetch(`/api/opportunities/${selectedId}/intelligence`, {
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
              "Falha ao carregar a inteligência da oportunidade."
          );
        }

        return payload.analysis;
      })
      .then((analysis) => {
        setDetail(analysis);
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
          error instanceof Error ? error.message : "Falha ao carregar a inteligência da oportunidade."
        );
      })
      .finally(() => {
        if (!controller.signal.aborted) {
          setDetailLoading(false);
        }
      });

    return () => controller.abort();
  }, [selectedId]);

  const commandMetrics = useMemo(() => buildCommandMetrics(rankedItems), [rankedItems]);

  const handleStrategicAction = async (
    analysisId: string,
    targetStage: OpportunityPipelineStage
  ) => {
    const current = items.find((item) => item.id === analysisId);
    if (!current || current.stage === targetStage) {
      return;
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

      router.refresh();
    } catch (error) {
      setItems(previousItems);
      setActionError(
        error instanceof Error ? error.message : "Falha ao atualizar a decisão estratégica."
      );
    } finally {
      setUpdatingStageId(null);
    }
  };

  return (
    <div className="space-y-6">
      <section className="sticky top-20 z-20 overflow-hidden rounded-[28px] border border-white/10 bg-[#08101F]/90 shadow-[0_30px_80px_-40px_rgba(2,6,23,0.95)] backdrop-blur-xl">
        <div className="absolute inset-0 bg-[radial-gradient(circle_at_top_left,rgba(56,189,248,0.16),transparent_28%),radial-gradient(circle_at_top_right,rgba(16,185,129,0.16),transparent_24%)]" />
        <div className="relative grid gap-3 px-5 py-5 lg:grid-cols-4">
          <CommandMetric
            icon={Banknote}
            label="Valor total em jogo hoje"
            value={formatCurrencyBRL(commandMetrics.totalValueCents)}
            tone="success"
            hint="Soma das oportunidades carregadas no radar operacional."
          />
          <CommandMetric
            icon={Target}
            label="Oportunidades recomendadas"
            value={String(commandMetrics.recommendedCount)}
            tone="info"
            hint="Casos com decisão forte de entrada."
          />
          <CommandMetric
            icon={ShieldAlert}
            label="Alertas críticos"
            value={String(commandMetrics.criticalAlerts)}
            tone="danger"
            hint="Risco alto, prazo crítico ou impeditivo evidente."
          />
          <CommandMetric
            icon={TrendingUp}
            label="Taxa de sucesso estimada"
            value={`${commandMetrics.successRate}%`}
            tone="warning"
            hint="Média ponderada de probabilidade de ganho."
          />
        </div>
      </section>

      {actionError ? (
        <div className="rounded-2xl border border-[#7F1D1D] bg-[#3A1015] px-4 py-3 text-sm text-[#FECACA]">
          {actionError}
        </div>
      ) : null}

      <div className="grid gap-6 xl:grid-cols-[minmax(0,1fr)_360px] 2xl:grid-cols-[minmax(0,1fr)_420px]">
        <section className="min-w-0">
          <header className="rounded-[28px] border border-white/10 bg-[#0B1328] px-5 py-5 shadow-[0_30px_80px_-40px_rgba(2,6,23,0.9)]">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-end lg:justify-between">
              <div>
                <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-[#7DD3FC]">
                  Revenue Intelligence
                </p>
                <h2 className="mt-2 text-2xl font-semibold tracking-tight text-white">
                  Feed de decisão para licitações
                </h2>
                <p className="mt-2 max-w-3xl text-sm leading-6 text-[#94A3B8]">
                  Cada oportunidade entra como micro dashboard de receita, risco e urgência. A
                  leitura serve para decidir rápido onde ganhar dinheiro, o que ignorar e onde está
                  o bloqueio.
                </p>
              </div>
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-[#CBD5E1]">
                Ordenação automática por lucro potencial, pressão de prazo e chance de ganho.
              </div>
            </div>
          </header>

          <div className="mt-5 overflow-x-auto pb-4">
            <div className="grid min-w-max auto-cols-[320px] grid-flow-col gap-4 2xl:auto-cols-[336px]">
              {DECISION_STAGES.map((stage) => {
                const Icon = stage.icon;
                const stageItems = groupedItems[stage.id];

                return (
                  <section
                    key={stage.id}
                    className={cn(
                      "relative overflow-hidden rounded-[28px] border border-white/10 bg-[#0B1328] p-4 shadow-[0_26px_70px_-40px_rgba(2,6,23,0.95)]",
                      stage.surface
                    )}
                  >
                    <div className={cn("pointer-events-none absolute inset-0 bg-gradient-to-br opacity-70", stage.accent)} />
                    <div className="relative">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-[#CBD5E1]">
                            <Icon className="h-3.5 w-3.5 text-white" />
                            {stage.title}
                          </div>
                          <p className="mt-3 text-sm leading-6 text-[#94A3B8]">{stage.subtitle}</p>
                        </div>
                        <div className="rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-right">
                          <p className="text-[11px] uppercase tracking-[0.18em] text-[#64748B]">
                            Itens
                          </p>
                          <p className="mt-1 text-2xl font-semibold text-white">
                            {stageItems.length}
                          </p>
                        </div>
                      </div>

                      <div className="mt-4 space-y-3">
                        {stageItems.length === 0 ? (
                          <div className="rounded-2xl border border-dashed border-white/10 bg-black/10 px-4 py-8 text-center text-sm text-[#64748B]">
                            Nenhuma oportunidade nesta camada de decisão.
                          </div>
                        ) : (
                          stageItems.map((item) => (
                            <OpportunityDecisionCard
                              key={item.id}
                              item={item}
                              selected={item.id === selectedId}
                              busy={updatingStageId === item.id || isPending}
                              onSelect={() => setSelectedId(item.id)}
                            />
                          ))
                        )}
                      </div>
                    </div>
                  </section>
                );
              })}
            </div>
          </div>
        </section>

        <aside className="min-w-0">
          <div className="sticky top-24 2xl:top-24">
            <IntelligencePanel
              selectedItem={selectedSummary}
              detail={detail}
              loading={detailLoading}
              error={detailError}
              previewUrl={previewUrl}
              busy={Boolean(updatingStageId)}
              onPreviewChange={setPreviewUrl}
              onAdvance={(analysisId) => void handleStrategicAction(analysisId, "ACOMPANHAMENTO")}
              onIgnore={(analysisId) => void handleStrategicAction(analysisId, "DESCARTADA")}
            />
          </div>
        </aside>
      </div>
    </div>
  );
}

function OpportunityDecisionCard({
  item,
  selected,
  busy,
  onSelect
}: {
  item: OpportunityPipelineCardState;
  selected: boolean;
  busy: boolean;
  onSelect: () => void;
}) {
  const decision = resolveDecisionSnapshot(item);
  const urgency = resolveUrgency(item.sessionDate);
  const winProbability = computeWinProbability(item);
  const complexity = resolveComplexity(item);
  const value = item.opportunityAssessment?.estimatedTotalValueCents ?? null;
  const financialLabel = resolveFinancialLabel(value, winProbability);
  const glowClass =
    decision.verdict === "PARTICIPAR"
      ? "shadow-[0_0_0_1px_rgba(16,185,129,0.18),0_24px_60px_-28px_rgba(16,185,129,0.45)]"
      : decision.verdict === "NÃO_PARTICIPAR"
        ? "shadow-[0_0_0_1px_rgba(239,68,68,0.2),0_24px_60px_-28px_rgba(239,68,68,0.42)]"
        : "shadow-[0_0_0_1px_rgba(59,130,246,0.18),0_24px_60px_-28px_rgba(59,130,246,0.36)]";

  return (
    <button
      type="button"
      onClick={onSelect}
      className={cn(
        "w-full rounded-[24px] border border-white/10 bg-[#091224]/95 p-4 text-left transition-all duration-200 ease-out hover:-translate-y-0.5 hover:border-white/20",
        glowClass,
        selected && "border-white/30 bg-[#0D1830]"
      )}
    >
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-[#7DD3FC]">
            {item.editalNumber ? `Edital ${item.editalNumber}` : "Oportunidade"}
          </p>
          <p className="mt-2 line-clamp-2 text-base font-semibold leading-6 text-white">
            {buildBoardCardTitle(item)}
          </p>
          <p className="mt-1 line-clamp-1 text-sm text-[#94A3B8]">{item.agency}</p>
        </div>
        {busy ? <Loader2 className="h-4 w-4 animate-spin text-[#7DD3FC]" /> : null}
      </div>

      <div className="mt-4 grid gap-3">
        <div className="rounded-[20px] border border-white/10 bg-black/20 p-3">
          <p className="text-[11px] uppercase tracking-[0.18em] text-[#64748B]">Impacto financeiro</p>
          <div className="mt-2 flex items-end justify-between gap-3">
            <div>
              <p className="text-2xl font-semibold tracking-tight text-white">
                {value ? formatCurrencyBRL(value) : "Valor em revisão"}
              </p>
              <p className="mt-1 text-xs text-[#94A3B8]">
                Ticket médio {resolveTicketLabel(value)}
              </p>
            </div>
            <span
              className={cn(
                "rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.18em]",
                financialLabel.className
              )}
            >
              {financialLabel.label}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-3">
          <MetricPill
            label="Chance de ganho"
            value={`${winProbability}%`}
            tone={winProbability >= 70 ? "success" : winProbability >= 45 ? "warning" : "danger"}
          />
          <MetricPill
            label="Complexidade"
            value={complexity.label}
            tone={complexity.tone}
          />
        </div>

        <div className="grid grid-cols-2 gap-3">
          <StatusTile
            icon={ShieldAlert}
            label="Risco"
            value={resolveRiskLabel(item)}
            tone={item.overallRisk === "LOW" ? "success" : item.overallRisk === "MEDIUM" ? "warning" : "danger"}
            helper={resolveRiskHelper(item)}
          />
          <StatusTile
            icon={CalendarClock}
            label="Pressão de prazo"
            value={urgency.label}
            tone={urgency.tone}
            helper={urgency.helper}
            pulse={urgency.pulse}
          />
        </div>

        <div
          className={cn(
            "rounded-[20px] border px-3 py-3",
            decision.verdict === "PARTICIPAR"
              ? "border-emerald-400/20 bg-emerald-400/[0.08]"
              : decision.verdict === "NÃO_PARTICIPAR"
                ? "border-rose-400/20 bg-rose-400/[0.08]"
                : "border-sky-400/20 bg-sky-400/[0.08]"
          )}
        >
          <div className="flex items-start justify-between gap-3">
            <div>
              <p className="text-[11px] uppercase tracking-[0.18em] text-[#94A3B8]">
                Núcleo de decisão IA
              </p>
              <p
                className={cn(
                  "mt-2 text-lg font-semibold tracking-tight",
                  decision.verdict === "PARTICIPAR"
                    ? "text-[#34D399]"
                    : decision.verdict === "NÃO_PARTICIPAR"
                      ? "text-[#FB7185]"
                      : "text-[#7DD3FC]"
                )}
              >
                {decision.verdict}
              </p>
            </div>
            <div className="rounded-2xl border border-white/10 bg-black/20 px-3 py-2 text-right">
              <p className="text-[10px] uppercase tracking-[0.18em] text-[#64748B]">Confiança</p>
              <p className="mt-1 text-sm font-semibold text-white">{decision.confidence}%</p>
            </div>
          </div>
          <p className="mt-2 text-sm leading-6 text-[#CBD5E1]">{decision.reason}</p>
        </div>
      </div>
    </button>
  );
}

function IntelligencePanel({
  selectedItem,
  detail,
  loading,
  error,
  previewUrl,
  busy,
  onPreviewChange,
  onAdvance,
  onIgnore
}: {
  selectedItem: OpportunityPipelineCardState | null;
  detail: AnalysisDetailView | null;
  loading: boolean;
  error: string | null;
  previewUrl: string | null;
  busy: boolean;
  onPreviewChange: (value: string | null) => void;
  onAdvance: (analysisId: string) => void;
  onIgnore: (analysisId: string) => void;
}) {
  if (!selectedItem) {
    return (
      <div className="rounded-[28px] border border-white/10 bg-[#0B1328] p-5 text-sm text-[#94A3B8]">
        Selecione uma oportunidade para abrir o painel de inteligência.
      </div>
    );
  }

  const decision = resolveDecisionSnapshot(selectedItem);
  const timeline = resolveTimeline(detail, selectedItem);
  const structured = detail?.generatedReports[0]?.aiInsight?.structuredAnalysis ?? null;
  const unusualRequirements = resolveUnusualRequirements(detail);
  const attachments = resolveAttachments(detail);
  const summaryPoints = resolveSummaryPoints(detail, selectedItem);

  return (
    <div className="overflow-hidden rounded-[28px] border border-white/10 bg-[#0B1328] shadow-[0_30px_90px_-45px_rgba(2,6,23,0.96)]">
      <div className="border-b border-white/10 bg-[radial-gradient(circle_at_top_right,rgba(56,189,248,0.15),transparent_35%),linear-gradient(180deg,rgba(15,23,42,0.9),rgba(10,15,31,0.96))] px-5 py-5">
        <p className="text-[11px] font-semibold uppercase tracking-[0.28em] text-[#7DD3FC]">
          Decision Engine
        </p>
        <h3 className="mt-2 text-xl font-semibold leading-8 tracking-tight text-white">
          {buildBoardCardTitle(selectedItem)}
        </h3>
        <p className="mt-2 text-sm leading-6 text-[#94A3B8]">
          {selectedItem.procurementObject
            ? summarizeOpportunityObject(selectedItem.procurementObject, 220)
            : "Objeto ainda em consolidação. Use a leitura estruturada para confirmar aderência e risco."}
        </p>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <PanelKpi
            label="Valor estimado"
            value={
              selectedItem.opportunityAssessment?.estimatedTotalValueCents
                ? formatCurrencyBRL(selectedItem.opportunityAssessment.estimatedTotalValueCents)
                : "Em leitura"
            }
          />
          <PanelKpi label="Probabilidade" value={`${computeWinProbability(selectedItem)}%`} />
          <PanelKpi label="Decisão IA" value={decision.verdict} />
          <PanelKpi label="Complexidade" value={resolveComplexity(selectedItem).label} />
        </div>

        <div className="mt-4 grid grid-cols-2 gap-3">
          <Button
            type="button"
            disabled={busy}
            onClick={() => onAdvance(selectedItem.id)}
            className="h-11 rounded-2xl bg-[#16A34A] text-sm font-semibold text-white hover:bg-[#15803D]"
          >
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null}
            Entrar com proposta
          </Button>
          <Button
            type="button"
            variant="outline"
            disabled={busy}
            onClick={() => onIgnore(selectedItem.id)}
            className="h-11 rounded-2xl border-[#7F1D1D] bg-[#2A0F16] text-sm font-semibold text-[#FCA5A5] hover:bg-[#3A1015]"
          >
            Ignorar oportunidade
          </Button>
        </div>

        <div className="mt-4 flex flex-wrap gap-2">
          <HeaderBadge icon={Building2} text={selectedItem.agency} />
          <HeaderBadge icon={CalendarClock} text={formatDateTime(selectedItem.sessionDate)} />
          <HeaderBadge icon={Gauge} text={resolveRiskLabel(selectedItem)} />
        </div>
      </div>

      <div className="max-h-[calc(100vh-9rem)] overflow-y-auto px-5 py-5">
        {loading ? (
          <PanelState
            icon={Loader2}
            title="Atualizando inteligência"
            description="Estruturando edital, riscos e anexos desta oportunidade."
            spin
          />
        ) : error ? (
          <PanelState
            icon={CircleAlert}
            title="Falha ao carregar a leitura estruturada"
            description={error}
          />
        ) : (
          <div className="space-y-5">
            <PanelSection title="Resumo executivo" eyebrow="Visão de receita">
              <div className="grid gap-3">
                {summaryPoints.map((point) => (
                  <div
                    key={point.label}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
                  >
                    <p className="text-[11px] uppercase tracking-[0.18em] text-[#64748B]">
                      {point.label}
                    </p>
                    <p className="mt-2 text-sm leading-6 text-[#E2E8F0]">{point.value}</p>
                  </div>
                ))}
              </div>
            </PanelSection>

            <PanelSection title="Quebra estruturada do edital" eyebrow="Leitura orientada">
              <div className="grid gap-3">
                <PanelInfoRow
                  label="Objeto"
                  value={
                    structured?.resumo.objeto ??
                    detail?.opportunityAssessment?.procurementObject ??
                    "Objeto ainda não estruturado."
                  }
                />
                <PanelInfoRow
                  label="Critério de julgamento"
                  value={structured?.resumo.criterio_julgamento ?? "Verificar no edital."}
                />
                <PanelInfoRow
                  label="Modo de disputa"
                  value={structured?.resumo.modo_disputa ?? "Verificar no edital."}
                />
                <PanelInfoRow
                  label="Plataforma"
                  value={structured?.resumo.plataforma ?? "Fonte oficial ainda em revisão."}
                />
              </div>
            </PanelSection>

            <PanelSection title="Habilitação fora do padrão" eyebrow="Risco de bloqueio">
              {unusualRequirements.length === 0 ? (
                <PanelHint text="Nenhuma exigência fora do padrão foi destacada nesta rodada." />
              ) : (
                <div className="space-y-3">
                  {unusualRequirements.map((requirement) => (
                    <article
                      key={requirement.id}
                      className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div>
                          <p className="text-sm font-semibold text-white">{requirement.title}</p>
                          <p className="mt-1 text-xs uppercase tracking-[0.18em] text-[#64748B]">
                            {requirement.category.replaceAll("_", " ")}
                          </p>
                        </div>
                        <span
                          className={cn(
                            "rounded-full px-2.5 py-1 text-[11px] font-semibold uppercase tracking-[0.16em]",
                            requirement.requirementMatch?.status === "NON_COMPLIANT"
                              ? "bg-[#3A1015] text-[#FCA5A5]"
                              : "bg-[#2A1F10] text-[#FCD34D]"
                          )}
                        >
                          {requirement.requirementMatch?.status === "NON_COMPLIANT"
                            ? "Crítico"
                            : "Atenção"}
                        </span>
                      </div>
                      <p className="mt-2 text-sm leading-6 text-[#CBD5E1]">
                        {requirement.description}
                      </p>
                      {requirement.requirementMatch?.explanation ? (
                        <p className="mt-2 text-sm leading-6 text-[#94A3B8]">
                          {requirement.requirementMatch.explanation}
                        </p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </PanelSection>

            <PanelSection title="Linha do tempo" eyebrow="Pressão de prazo">
              <div className="grid gap-3">
                {timeline.map((item) => (
                  <div
                    key={item.label}
                    className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3"
                  >
                    <p className="text-[11px] uppercase tracking-[0.18em] text-[#64748B]">
                      {item.label}
                    </p>
                    <p className="mt-2 text-sm font-semibold text-white">{item.value}</p>
                  </div>
                ))}
              </div>
            </PanelSection>

            <PanelSection title="Inteligência de preços" eyebrow="Formação de proposta">
              <div className="rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
                <p className="text-sm leading-6 text-[#CBD5E1]">
                  Rode a leitura multi-fonte para comparar custo manual, internet, Compras.gov,
                  PNCP e histórico interno deste edital.
                </p>
                <Button
                  asChild
                  className="mt-3 h-10 rounded-2xl bg-[#2563EB] text-sm font-semibold text-white hover:bg-[#1D4ED8]"
                >
                  <Link href={`/ferramentas/precificacao?analysisId=${selectedItem.id}` as Route}>
                    Abrir pricing engine
                    <ArrowRight className="ml-2 h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </PanelSection>

            <PanelSection title="Anexos e fontes" eyebrow="Visualizador inline">
              {attachments.length === 0 ? (
                <PanelHint text="Nenhuma fonte com visualização inline foi encontrada nesta oportunidade." />
              ) : (
                <div className="space-y-3">
                  <div className="flex flex-wrap gap-2">
                    {attachments.map((attachment) => (
                      <button
                        key={attachment.url}
                        type="button"
                        onClick={() => onPreviewChange(attachment.url)}
                        className={cn(
                          "rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors",
                          previewUrl === attachment.url
                            ? "border-[#7DD3FC] bg-[#0F2740] text-[#E0F2FE]"
                            : "border-white/10 bg-white/[0.03] text-[#CBD5E1] hover:bg-white/[0.08]"
                        )}
                      >
                        {attachment.label}
                      </button>
                    ))}
                  </div>

                  {previewUrl ? (
                    <div className="overflow-hidden rounded-[22px] border border-white/10 bg-black/20">
                      <iframe
                        title="Visualização do documento"
                        src={previewUrl}
                        className="h-[420px] w-full bg-white"
                      />
                    </div>
                  ) : null}

                  <div className="flex justify-end">
                    <Button
                      asChild
                      variant="outline"
                      className="rounded-2xl border-white/10 bg-white/[0.03] text-[#E2E8F0] hover:bg-white/[0.08]"
                    >
                      <Link href={`/opportunities/${selectedItem.id}` as Route}>
                        Abrir análise completa
                        <ArrowRight className="ml-2 h-4 w-4" />
                      </Link>
                    </Button>
                  </div>
                </div>
              )}
            </PanelSection>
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
  tone: "success" | "info" | "danger" | "warning";
}) {
  const valueClass =
    tone === "success"
      ? "text-[#6EE7B7]"
      : tone === "danger"
        ? "text-[#FDA4AF]"
        : tone === "warning"
          ? "text-[#FCD34D]"
          : "text-[#7DD3FC]";

  return (
    <div className="rounded-[22px] border border-white/10 bg-white/[0.03] px-4 py-4">
      <div className="flex items-center gap-2 text-[#94A3B8]">
        <Icon className="h-4 w-4" />
        <p className="text-[11px] font-semibold uppercase tracking-[0.18em]">{label}</p>
      </div>
      <p className={cn("mt-3 text-3xl font-semibold tracking-tight", valueClass)}>{value}</p>
      <p className="mt-2 text-sm leading-6 text-[#64748B]">{hint}</p>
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
      ? "border-emerald-400/20 bg-emerald-400/[0.08] text-[#6EE7B7]"
      : tone === "warning"
        ? "border-amber-400/20 bg-amber-400/[0.08] text-[#FCD34D]"
        : "border-rose-400/20 bg-rose-400/[0.08] text-[#FDA4AF]";

  return (
    <div className={cn("rounded-[18px] border px-3 py-3", toneClass)}>
      <p className="text-[11px] uppercase tracking-[0.18em] text-[#64748B]">{label}</p>
      <p className="mt-2 text-base font-semibold">{value}</p>
    </div>
  );
}

function StatusTile({
  icon: Icon,
  label,
  value,
  helper,
  tone,
  pulse = false
}: {
  icon: typeof ShieldAlert;
  label: string;
  value: string;
  helper: string;
  tone: "success" | "warning" | "danger";
  pulse?: boolean;
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-400/20 bg-emerald-400/[0.06]"
      : tone === "warning"
        ? "border-orange-400/20 bg-orange-400/[0.07]"
        : "border-rose-400/20 bg-rose-400/[0.07]";
  const valueClass =
    tone === "success"
      ? "text-[#6EE7B7]"
      : tone === "warning"
        ? "text-[#FDBA74]"
        : "text-[#FDA4AF]";

  return (
    <div className={cn("rounded-[18px] border px-3 py-3", toneClass, pulse && "animate-pulse")}>
      <div className="flex items-center gap-2 text-[#94A3B8]">
        <Icon className="h-4 w-4" />
        <p className="text-[11px] uppercase tracking-[0.18em]">{label}</p>
      </div>
      <p className={cn("mt-2 text-sm font-semibold", valueClass)}>{value}</p>
      <p className="mt-1 text-xs leading-5 text-[#94A3B8]">{helper}</p>
    </div>
  );
}

function HeaderBadge({
  icon: Icon,
  text
}: {
  icon: typeof Building2;
  text: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-white/[0.03] px-2.5 py-1 text-xs text-[#CBD5E1]">
      <Icon className="h-3.5 w-3.5 text-[#7DD3FC]" />
      {text}
    </span>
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
    <section className="rounded-[24px] border border-white/10 bg-white/[0.03] p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-[#7DD3FC]">
        {eyebrow}
      </p>
      <h4 className="mt-2 text-base font-semibold text-white">{title}</h4>
      <div className="mt-4">{children}</div>
    </section>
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
    <div className="rounded-2xl border border-white/10 bg-black/20 px-3 py-3">
      <p className="text-[11px] uppercase tracking-[0.18em] text-[#64748B]">{label}</p>
      <p className="mt-2 text-sm font-semibold text-white">{value}</p>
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
    <div className="rounded-2xl border border-white/10 bg-black/20 px-4 py-3">
      <p className="text-[11px] uppercase tracking-[0.18em] text-[#64748B]">{label}</p>
      <p className="mt-2 text-sm leading-6 text-[#E2E8F0]">{value}</p>
    </div>
  );
}

function PanelHint({ text }: { text: string }) {
  return (
    <div className="rounded-2xl border border-dashed border-white/10 bg-black/10 px-4 py-4 text-sm leading-6 text-[#94A3B8]">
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
    <div className="rounded-[24px] border border-white/10 bg-white/[0.03] px-4 py-6 text-center">
      <Icon className={cn("mx-auto h-5 w-5 text-[#7DD3FC]", spin && "animate-spin")} />
      <p className="mt-3 text-sm font-semibold text-white">{title}</p>
      <p className="mt-2 text-sm leading-6 text-[#94A3B8]">{description}</p>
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
  if (item.status === "COMPLETED") {
    return "RESULTADO";
  }

  if (item.stage === "ACOMPANHAMENTO") {
    return "EXECUCAO";
  }

  if (
    item.stage === "DESCARTADA" ||
    item.overallRisk === "HIGH" ||
    item.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR"
  ) {
    return "RISCOS";
  }

  if (item.stage === "APROVADA") {
    return "DECISAO";
  }

  if (item.stage === "EM_ANALISE" && !item.isProcessing) {
    return "ANALISE_COMPLETA";
  }

  if (item.stage === "EM_TRIAGEM" || item.isProcessing) {
    return "PRE_ANALISE";
  }

  return "RADAR";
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
      label: "Alta oportunidade",
      className: "bg-[#052E1B] text-[#6EE7B7]"
    };
  }

  if ((valueCents && valueCents >= 10000000) || winProbability >= 48) {
    return {
      label: "Média",
      className: "bg-[#3A2A0F] text-[#FCD34D]"
    };
  }

  return {
    label: "Baixa",
    className: "bg-[#3A1015] text-[#FDA4AF]"
  };
}

function resolveTicketLabel(valueCents: number | null) {
  if (!valueCents) {
    return "em consolidação";
  }

  const divisor = valueCents >= 50000000 ? 6 : valueCents >= 15000000 ? 4 : 2;
  return formatCurrencyBRL(Math.round(valueCents / divisor));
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

function resolveRiskHelper(item: OpportunityPipelineCardState) {
  if (item.opportunityAssessment?.executiveStatus === "NAO_PRIORIZAR") {
    return "A recomendação atual aponta baixa aderência ou bloqueio relevante.";
  }

  if (item.overallRisk === "HIGH") {
    return "Existem sinais fortes de exigência incomum ou impeditivo operacional.";
  }

  if (item.overallRisk === "MEDIUM") {
    return "Ainda pede validação técnica, documental ou jurídica.";
  }

  return "Sem alerta crítico na leitura atual.";
}

function buildCommandMetrics(items: OpportunityPipelineCardState[]) {
  const totalValueCents = items.reduce(
    (sum, item) => sum + (item.opportunityAssessment?.estimatedTotalValueCents ?? 0),
    0
  );
  const recommendedCount = items.filter((item) => computeWinProbability(item) >= 70).length;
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
    criticalAlerts,
    successRate
  };
}

function resolveSummaryPoints(
  detail: AnalysisDetailView | null,
  selectedItem: OpportunityPipelineCardState
) {
  const decision = resolveDecisionSnapshot(selectedItem);
  const opportunity = detail?.opportunityAssessment;

  return [
    {
      label: "Recomendação central",
      value:
        opportunity?.commercialRecommendation ??
        decision.reason
    },
    {
      label: "Pressão competitiva",
      value:
        opportunity?.competitionSummary ??
        "Competição ainda não estruturada com precisão nesta rodada."
    },
    {
      label: "Posicionamento comercial",
      value:
        opportunity?.pricingPositioningSummary ??
        "Precificação ainda pede consolidação dos sinais de mercado."
    }
  ];
}

function resolveTimeline(
  detail: AnalysisDetailView | null,
  selectedItem: OpportunityPipelineCardState
) {
  const structured = detail?.generatedReports[0]?.aiInsight?.structuredAnalysis;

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
      value: structured?.prazos.data_sessao ?? formatDateTime(selectedItem.sessionDate)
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
