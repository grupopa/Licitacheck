"use client";

import { useMemo, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Clock,
  ExternalLink,
  FileSearch,
  FileText,
  Flame,
  Gauge,
  Globe,
  Mail,
  MapPin,
  Search,
  ShieldAlert,
  Sparkles,
  Target,
  TrendingUp,
  X
} from "lucide-react";

import { useViewportLayout } from "@/components/opportunities/use-viewport-layout";
import { AiPipelineChat } from "@/components/opportunities/ai-pipeline-chat";
import { AiSmartSummary } from "@/components/opportunities/ai-smart-summary";
import { formatCurrencyBRL } from "@/lib/format";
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
import type { OpportunityPipelineBoardItem } from "@/components/opportunities/opportunity-pipeline-board";

export type { OpportunityPipelineBoardItem };

// ─── Stage filter chips ─────────────────────────────────────────────────────

const STAGE_FILTERS: Array<{ id: OpportunityPipelineStage; label: string }> = [
  { id: "EM_ANALISE", label: "Em análise" },
  { id: "APROVADA", label: "Vamos participar" },
  { id: "EM_TRIAGEM", label: "Proposta pendente" },
  { id: "ACOMPANHAMENTO", label: "Acompanhamento" },
  { id: "GANHA", label: "Finalizadas" },
  { id: "DESCARTADA", label: "Descartadas" }
];

// ─── Helpers ────────────────────────────────────────────────────────────────

function getHoursUntilSession(sessionDate: string): number {
  const now = Date.now();
  const session = new Date(sessionDate).getTime();
  if (Number.isNaN(session)) return Infinity;
  return (session - now) / (1000 * 60 * 60);
}

function getUrgencyLevel(
  sessionDate: string
): "critical" | "warning" | "normal" {
  const hours = getHoursUntilSession(sessionDate);
  if (hours <= 48) return "critical";
  if (hours <= 120) return "warning";
  return "normal";
}

function sortByPriority(
  items: OpportunityPipelineBoardItem[]
): OpportunityPipelineBoardItem[] {
  return [...items].sort((a, b) => {
    // Urgency first (critical > warning > normal)
    const urgencyOrder = { critical: 0, warning: 1, normal: 2 };
    const urgA = urgencyOrder[getUrgencyLevel(a.sessionDate)];
    const urgB = urgencyOrder[getUrgencyLevel(b.sessionDate)];
    if (urgA !== urgB) return urgA - urgB;

    // Commercial score descending
    const scoreA = a.opportunityAssessment?.commercialScore ?? 0;
    const scoreB = b.opportunityAssessment?.commercialScore ?? 0;
    if (scoreA !== scoreB) return scoreB - scoreA;

    // Session date ascending
    return (
      new Date(a.sessionDate).getTime() - new Date(b.sessionDate).getTime()
    );
  });
}

function getRiskColor(risk: "LOW" | "MEDIUM" | "HIGH") {
  switch (risk) {
    case "LOW":
      return "bg-emerald-500/20 text-emerald-400 border-emerald-500/30";
    case "MEDIUM":
      return "bg-amber-500/20 text-amber-400 border-amber-500/30";
    case "HIGH":
      return "bg-red-500/20 text-red-400 border-red-500/30";
  }
}

function getRiskLabel(risk: "LOW" | "MEDIUM" | "HIGH") {
  switch (risk) {
    case "LOW":
      return "Baixo";
    case "MEDIUM":
      return "Médio";
    case "HIGH":
      return "Alto";
  }
}

function getDecisionBadgeStyle(tone: string) {
  switch (tone) {
    case "success":
      return "bg-emerald-500/15 text-emerald-400 border-emerald-500/30";
    case "warning":
      return "bg-amber-500/15 text-amber-400 border-amber-500/30";
    case "danger":
      return "bg-red-500/15 text-red-400 border-red-500/30";
    default:
      return "bg-slate-500/15 text-slate-400 border-slate-500/30";
  }
}

function getStageActions(
  stage: OpportunityPipelineStage
): Array<{ label: string; icon: React.ReactNode }> {
  switch (stage) {
    case "EM_ANALISE":
    case "EM_TRIAGEM":
    case "NOVA_OPORTUNIDADE":
      return [
        { label: "Analisar edital completo", icon: <FileSearch className="h-4 w-4" /> },
        { label: "Verificar aderência ao perfil", icon: <Target className="h-4 w-4" /> }
      ];
    case "APROVADA":
      return [
        { label: "Preparar documentação", icon: <FileText className="h-4 w-4" /> },
        { label: "Enviar proposta", icon: <ArrowRight className="h-4 w-4" /> }
      ];
    case "ACOMPANHAMENTO":
      return [
        { label: "Monitorar resultado", icon: <TrendingUp className="h-4 w-4" /> },
        { label: "Acompanhar disputa", icon: <Gauge className="h-4 w-4" /> }
      ];
    default:
      return [
        { label: "Ver detalhes", icon: <FileSearch className="h-4 w-4" /> }
      ];
  }
}

// ─── Main Component ─────────────────────────────────────────────────────────

export function ParticipationCommandCenter({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const viewport = useViewportLayout();

  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeStageFilter, setActiveStageFilter] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState("");
  const [mobileTab, setMobileTab] = useState<"pipeline" | "intelligence" | "actions" | "ia">("pipeline");

  // ─── Derived data ───────────────────────────────────────────────────────

  const filteredItems = useMemo(() => {
    let items = initialItems;

    if (activeStageFilter) {
      items = items.filter(
        (item) =>
          normalizeOpportunityPipelineStage(item.opportunityPipelineStage) ===
          activeStageFilter
      );
    }

    if (searchQuery.trim()) {
      const query = searchQuery.toLowerCase();
      items = items.filter(
        (item) =>
          item.caseName.toLowerCase().includes(query) ||
          item.agency.toLowerCase().includes(query) ||
          (item.procurementObject ?? "").toLowerCase().includes(query) ||
          item.editalNumber.toLowerCase().includes(query)
      );
    }

    return sortByPriority(items);
  }, [initialItems, activeStageFilter, searchQuery]);

  const selectedItem = useMemo(
    () => initialItems.find((item) => item.id === selectedId) ?? null,
    [initialItems, selectedId]
  );

  const counters = useMemo(() => {
    const urgent = initialItems.filter(
      (i) => getUrgencyLevel(i.sessionDate) === "critical"
    ).length;
    const priorizar = initialItems.filter(
      (i) =>
        i.opportunityAssessment?.executiveStatus === "PRIORIZAR"
    ).length;
    return { urgent, priorizar, total: initialItems.length };
  }, [initialItems]);

  // ─── Handlers ───────────────────────────────────────────────────────────

  function handleSelectItem(id: string) {
    setSelectedId(id);
    if (viewport.layoutMode === "MOBILE") {
      setMobileTab("intelligence");
    }
  }

  function handleDecision(_decision: "PARTICIPAR" | "PARTICIPAR_CAUTELA" | "NAO_PARTICIPAR" | "ESCLARECIMENTO") {
    // Placeholder for decision callback
  }

  // ─── Sub-components ─────────────────────────────────────────────────────

  function SubmissionInfoSection({
    method,
    url,
    email,
    instructions
  }: {
    method: "ONLINE" | "EMAIL" | "IN_PERSON" | "UNKNOWN" | null;
    url: string | null;
    email: string | null;
    instructions: string | null;
  }) {
    if (!method || method === "UNKNOWN") return null;

    return (
      <section>
        <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
          Onde Enviar a Proposta
        </h3>
        <div className="rounded-lg border border-white/[0.06] bg-slate-800/30 p-3 space-y-2">
          {method === "ONLINE" && url && (
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 shrink-0 text-blue-400" />
              <a
                href={url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex items-center gap-1 text-xs font-medium text-blue-400 hover:text-blue-300 hover:underline"
              >
                Acessar portal de submissão
                <ExternalLink className="h-3 w-3" />
              </a>
            </div>
          )}
          {method === "ONLINE" && !url && (
            <div className="flex items-center gap-2">
              <Globe className="h-4 w-4 shrink-0 text-blue-400" />
              <span className="text-xs text-slate-300">
                Proposta deve ser enviada via portal eletrônico
              </span>
            </div>
          )}
          {method === "EMAIL" && email && (
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-emerald-400" />
              <a
                href={`mailto:${email}`}
                className="text-xs font-medium text-emerald-400 hover:text-emerald-300 hover:underline"
              >
                {email}
              </a>
            </div>
          )}
          {method === "EMAIL" && !email && (
            <div className="flex items-center gap-2">
              <Mail className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="text-xs text-slate-300">
                Proposta deve ser enviada por email (verifique o edital para o endereço)
              </span>
            </div>
          )}
          {method === "IN_PERSON" && (
            <div className="flex items-center gap-2">
              <MapPin className="h-4 w-4 shrink-0 text-amber-400" />
              <span className="text-xs text-slate-300">
                Proposta deve ser entregue presencialmente
              </span>
            </div>
          )}
          {instructions && (
            <p className="text-[11px] leading-relaxed text-slate-400">
              {instructions}
            </p>
          )}
        </div>
      </section>
    );
  }

  function PipelineColumn() {
    return (
      <div className="flex h-full flex-col overflow-hidden">
        {/* Header */}
        <div className="shrink-0 border-b border-white/[0.06] px-4 py-4">
          <div className="flex items-center justify-between">
            <h1 className="text-lg font-semibold text-white">
              Central de Participação
            </h1>
          </div>
          <div className="mt-2 flex items-center gap-3 text-xs">
            {counters.urgent > 0 && (
              <span className="flex items-center gap-1 text-red-400">
                <Flame className="h-3 w-3" />
                {counters.urgent} urgente{counters.urgent > 1 ? "s" : ""}
              </span>
            )}
            <span className="flex items-center gap-1 text-emerald-400">
              <Target className="h-3 w-3" />
              {counters.priorizar} priorizar
            </span>
            <span className="text-slate-500">
              {counters.total} total
            </span>
          </div>

          {/* Search */}
          <div className="relative mt-3">
            <Search className="absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
            <input
              type="text"
              placeholder="Buscar licitação..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="h-8 w-full rounded-md border border-white/[0.06] bg-slate-800/50 pl-8 pr-8 text-xs text-slate-200 placeholder:text-slate-500 focus:border-blue-500/50 focus:outline-none focus:ring-1 focus:ring-blue-500/30"
            />
            {searchQuery && (
              <button
                onClick={() => setSearchQuery("")}
                className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-500 hover:text-slate-300"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            )}
          </div>

          {/* Stage filters */}
          <div className="mt-3 flex flex-wrap gap-1.5">
            {STAGE_FILTERS.map((filter) => (
              <button
                key={filter.id}
                onClick={() =>
                  setActiveStageFilter(
                    activeStageFilter === filter.id ? null : filter.id
                  )
                }
                className={cn(
                  "rounded-full border px-2.5 py-1 text-[11px] font-medium transition-colors",
                  activeStageFilter === filter.id
                    ? "border-blue-500/50 bg-blue-500/15 text-blue-300"
                    : "border-white/[0.06] bg-slate-800/40 text-slate-400 hover:border-white/[0.12] hover:text-slate-300"
                )}
              >
                {filter.label}
              </button>
            ))}
          </div>
        </div>

        {/* Item list */}
        <div className="flex-1 overflow-y-auto px-2 py-2">
          {filteredItems.length === 0 ? (
            <div className="flex flex-col items-center justify-center py-12 text-center">
              <Search className="h-8 w-8 text-slate-600" />
              <p className="mt-2 text-sm text-slate-500">
                Nenhuma licitação encontrada
              </p>
            </div>
          ) : (
            <div className="space-y-1.5">
              {filteredItems.map((item) => (
                <PipelineCard
                  key={item.id}
                  item={item}
                  isSelected={selectedId === item.id}
                  onSelect={() => handleSelectItem(item.id)}
                />
              ))}
            </div>
          )}
        </div>
      </div>
    );
  }

  function PipelineCard({
    item,
    isSelected,
    onSelect
  }: {
    item: OpportunityPipelineBoardItem;
    isSelected: boolean;
    onSelect: () => void;
  }) {
    const urgency = getUrgencyLevel(item.sessionDate);
    const decision = resolveDecisionLabel(
      item.opportunityAssessment?.commercialScore ?? null,
      item.opportunityAssessment?.executiveStatus
    );
    const displayName = sanitizeOpportunityDisplayName({
      caseName: item.caseName,
      editalNumber: item.editalNumber,
      procurementObject: item.procurementObject,
      agency: item.agency,
      maxLength: 60
    });
    const objectSummary = summarizeOpportunityObject(
      item.procurementObject,
      80
    );
    const estimatedValue =
      item.opportunityAssessment?.estimatedTotalValueCents;

    return (
      <button
        onClick={onSelect}
        className={cn(
          "group w-full rounded-lg border p-3 text-left transition-all duration-150",
          isSelected
            ? "border-blue-500/50 bg-blue-500/[0.08]"
            : "border-white/[0.06] bg-slate-900/80 hover:border-white/[0.12] hover:bg-slate-900"
        )}
      >
        <div className="flex items-start gap-2.5">
          {/* Risk badge */}
          <div
            className={cn(
              "mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full border text-[9px] font-bold",
              getRiskColor(item.overallRisk)
            )}
          >
            {item.overallRisk === "HIGH" ? "!" : item.overallRisk === "MEDIUM" ? "~" : "✓"}
          </div>

          <div className="min-w-0 flex-1">
            {/* Agency */}
            <p className="truncate text-[11px] text-slate-500">
              {item.agency}
            </p>
            {/* Object summary */}
            <p className="mt-0.5 line-clamp-1 text-xs font-medium text-slate-200">
              {objectSummary || displayName}
            </p>

            {/* Meta row */}
            <div className="mt-1.5 flex flex-wrap items-center gap-2">
              {/* Session date + urgency */}
              <span
                className={cn(
                  "flex items-center gap-1 text-[10px]",
                  urgency === "critical"
                    ? "animate-pulse font-medium text-red-400"
                    : urgency === "warning"
                      ? "text-amber-400"
                      : "text-slate-500"
                )}
              >
                <Clock className="h-3 w-3" />
                {item.displaySessionDate}
              </span>

              {/* Estimated value */}
              {estimatedValue != null && estimatedValue > 0 && (
                <span className="text-[10px] text-slate-400">
                  {formatCurrencyBRL(estimatedValue)}
                </span>
              )}

              {/* Decision badge */}
              <span
                className={cn(
                  "rounded-full border px-1.5 py-0.5 text-[9px] font-medium",
                  getDecisionBadgeStyle(decision.tone)
                )}
              >
                {decision.label}
              </span>
            </div>
          </div>
        </div>
      </button>
    );
  }

  function IntelligenceColumn() {
    if (!selectedItem) {
      return (
        <div className="flex h-full flex-col items-center justify-center px-6 text-center">
          <div className="rounded-2xl bg-slate-800/40 p-6">
            <FileSearch className="mx-auto h-12 w-12 text-slate-600" />
            <p className="mt-3 text-sm font-medium text-slate-400">
              Selecione uma licitação para ver a análise
            </p>
            <p className="mt-1 text-xs text-slate-500">
              Escolha um item na lista ao lado para visualizar detalhes e recomendações
            </p>
          </div>
        </div>
      );
    }

    if (selectedItem.isProcessing) {
      return (
        <div className="flex h-full flex-col gap-4 p-5">
          <div className="h-6 w-2/3 animate-pulse rounded bg-slate-800" />
          <div className="h-4 w-1/2 animate-pulse rounded bg-slate-800" />
          <div className="mt-4 h-24 animate-pulse rounded-lg bg-slate-800/60" />
          <div className="mt-2 grid grid-cols-2 gap-3">
            <div className="h-20 animate-pulse rounded-lg bg-slate-800/60" />
            <div className="h-20 animate-pulse rounded-lg bg-slate-800/60" />
            <div className="h-20 animate-pulse rounded-lg bg-slate-800/60" />
            <div className="h-20 animate-pulse rounded-lg bg-slate-800/60" />
          </div>
        </div>
      );
    }

    const decision = resolveDecisionLabel(
      selectedItem.opportunityAssessment?.commercialScore ?? null,
      selectedItem.opportunityAssessment?.executiveStatus
    );
    const score = selectedItem.opportunityAssessment?.commercialScore ?? 0;
    const estimatedValue =
      selectedItem.opportunityAssessment?.estimatedTotalValueCents;
    const objectSummary = summarizeOpportunityObject(
      selectedItem.procurementObject,
      300
    );

    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="border-b border-white/[0.06] px-5 py-4">
          <p className="text-[11px] font-medium uppercase tracking-wider text-slate-500">
            Edital {selectedItem.editalNumber}
          </p>
          <h2 className="mt-1 text-base font-semibold text-white">
            {sanitizeOpportunityDisplayName({
              caseName: selectedItem.caseName,
              editalNumber: selectedItem.editalNumber,
              procurementObject: selectedItem.procurementObject,
              agency: selectedItem.agency,
              maxLength: 90
            })}
          </h2>
          <p className="mt-0.5 text-xs text-slate-400">{selectedItem.agency}</p>
        </div>

        <div className="flex-1 space-y-5 px-5 py-4">
          {/* Decision section */}
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              Decisão Recomendada
            </h3>
            <div
              className={cn(
                "rounded-lg border p-3",
                getDecisionBadgeStyle(decision.tone)
              )}
            >
              <div className="flex items-center gap-2">
                {decision.tone === "success" && (
                  <CheckCircle2 className="h-5 w-5 text-emerald-400" />
                )}
                {decision.tone === "warning" && (
                  <AlertTriangle className="h-5 w-5 text-amber-400" />
                )}
                {decision.tone === "danger" && (
                  <ShieldAlert className="h-5 w-5 text-red-400" />
                )}
                {decision.tone === "neutral" && (
                  <Clock className="h-5 w-5 text-slate-400" />
                )}
                <span className="text-sm font-semibold">{decision.label}</span>
              </div>
              <p className="mt-1.5 text-xs opacity-80">
                {decision.tone === "success" &&
                  "Esta licitação apresenta forte aderência ao perfil da empresa. Recomendamos priorizar a participação."}
                {decision.tone === "warning" &&
                  "Oportunidade com potencial, mas requer atenção a requisitos específicos antes de decidir."}
                {decision.tone === "danger" &&
                  "Baixa aderência ao perfil. Participação não recomendada no cenário atual."}
                {decision.tone === "neutral" &&
                  "Análise em andamento. Aguarde a conclusão para uma recomendação precisa."}
              </p>
            </div>
          </section>

          {/* Critical data grid */}
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              Dados Críticos
            </h3>
            <div className="grid grid-cols-2 gap-2">
              <div className="rounded-lg border border-white/[0.06] bg-slate-800/30 p-3">
                <p className="text-[10px] text-slate-500">Valor Estimado</p>
                <p className="mt-0.5 text-sm font-semibold text-white">
                  {estimatedValue != null && estimatedValue > 0
                    ? formatCurrencyBRL(estimatedValue)
                    : "Não informado"}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-slate-800/30 p-3">
                <p className="text-[10px] text-slate-500">Sessão</p>
                <p className="mt-0.5 text-sm font-semibold text-white">
                  {selectedItem.displaySessionDate}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-slate-800/30 p-3">
                <p className="text-[10px] text-slate-500">Risco Geral</p>
                <p
                  className={cn(
                    "mt-0.5 text-sm font-semibold",
                    selectedItem.overallRisk === "LOW"
                      ? "text-emerald-400"
                      : selectedItem.overallRisk === "MEDIUM"
                        ? "text-amber-400"
                        : "text-red-400"
                  )}
                >
                  {getRiskLabel(selectedItem.overallRisk)}
                </p>
              </div>
              <div className="rounded-lg border border-white/[0.06] bg-slate-800/30 p-3">
                <p className="text-[10px] text-slate-500">Score Comercial</p>
                <p className="mt-0.5 text-sm font-semibold text-white">
                  {score > 0 ? `${score}/100` : "N/A"}
                </p>
              </div>
            </div>
          </section>

          {/* Profile adherence */}
          <section>
            <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
              Aderência ao Perfil
            </h3>
            <div className="rounded-lg border border-white/[0.06] bg-slate-800/30 p-3">
              <div className="flex items-center justify-between text-xs">
                <span className="text-slate-400">Score comercial</span>
                <span className="font-semibold text-white">
                  {score > 0 ? `${score}%` : "Indisponível"}
                </span>
              </div>
              {score > 0 && (
                <div className="mt-2 h-2 overflow-hidden rounded-full bg-slate-700">
                  <div
                    className={cn(
                      "h-full rounded-full transition-all duration-500",
                      score >= 75
                        ? "bg-emerald-500"
                        : score >= 50
                          ? "bg-amber-500"
                          : "bg-red-500"
                    )}
                    style={{ width: `${Math.min(score, 100)}%` }}
                  />
                </div>
              )}
            </div>
          </section>

          {/* Object section */}
          {objectSummary && (
            <section>
              <h3 className="mb-2 text-xs font-medium uppercase tracking-wider text-slate-500">
                Objeto
              </h3>
              <p className="text-xs leading-relaxed text-slate-300">
                {objectSummary}
              </p>
            </section>
          )}

          {/* Submission info */}
          {selectedItem.opportunityAssessment && (
            <SubmissionInfoSection
              method={selectedItem.opportunityAssessment.submissionMethod}
              url={selectedItem.opportunityAssessment.submissionUrl}
              email={selectedItem.opportunityAssessment.submissionEmail}
              instructions={selectedItem.opportunityAssessment.submissionInstructions}
            />
          )}

          {/* AI Smart Summary */}
          <section>
            <h3 className="mb-2 flex items-center gap-1.5 text-xs font-medium uppercase tracking-wider text-slate-500">
              <Sparkles className="h-3 w-3" />
              Resumo IA
            </h3>
            <div className="rounded-lg border border-white/[0.06] bg-slate-800/30 p-3">
              <AiSmartSummary analysisId={selectedItem.id} />
            </div>
          </section>
        </div>
      </div>
    );
  }

  function ExecutionColumn() {
    if (!selectedItem) return null;

    const stage = normalizeOpportunityPipelineStage(
      selectedItem.opportunityPipelineStage
    );
    const actions = getStageActions(stage);

    return (
      <div className="flex h-full flex-col overflow-y-auto">
        <div className="border-b border-white/[0.06] px-5 py-4">
          <h3 className="text-sm font-semibold text-white">Execução</h3>
          <p className="mt-0.5 text-[11px] text-slate-500">
            Ações recomendadas para esta licitação
          </p>
        </div>

        <div className="flex-1 overflow-hidden">
          <AiPipelineChat analysisId={selectedItem.id} />
        </div>
      </div>
    );
  }

  // ─── Mobile tabs ────────────────────────────────────────────────────────

  function MobileTabs() {
    const tabs: Array<{ id: typeof mobileTab; label: string; icon: React.ReactNode }> = [
      { id: "pipeline", label: "Pipeline", icon: <Search className="h-3.5 w-3.5" /> },
      { id: "intelligence", label: "Análise", icon: <FileSearch className="h-3.5 w-3.5" /> },
      { id: "ia", label: "IA", icon: <Sparkles className="h-3.5 w-3.5" /> },
      { id: "actions", label: "Ações", icon: <Target className="h-3.5 w-3.5" /> }
    ];

    return (
      <div className="flex shrink-0 border-b border-white/[0.06]">
        {tabs.map((tab) => (
          <button
            key={tab.id}
            onClick={() => setMobileTab(tab.id)}
            className={cn(
              "flex flex-1 flex-col items-center gap-0.5 py-2 text-[10px] font-medium transition-colors",
              mobileTab === tab.id
                ? "border-b-2 border-blue-500 text-blue-400"
                : "text-slate-500 hover:text-slate-300"
            )}
          >
            {tab.icon}
            {tab.label}
          </button>
        ))}
      </div>
    );
  }

  // ─── Layout rendering ───────────────────────────────────────────────────

  // Mobile layout
  if (viewport.layoutMode === "MOBILE") {
    return (
      <div className="flex h-full flex-col bg-slate-950">
        <MobileTabs />
        <div className="flex-1 overflow-hidden">
          {mobileTab === "pipeline" && <PipelineColumn />}
          {mobileTab === "intelligence" && <IntelligenceColumn />}
          {mobileTab === "ia" && selectedItem && (
            <div className="flex h-full flex-col">
              <AiSmartSummary analysisId={selectedItem.id} />
              <div className="flex-1 overflow-hidden border-t border-white/[0.06]">
                <AiPipelineChat analysisId={selectedItem.id} />
              </div>
            </div>
          )}
          {mobileTab === "actions" && <ExecutionColumn />}
        </div>
      </div>
    );
  }

  // Compact notebook (2 columns)
  if (viewport.layoutMode === "COMPACT_NOTEBOOK") {
    return (
      <div className="grid h-[calc(100vh-4rem)] grid-cols-[minmax(320px,1fr)_minmax(340px,1.4fr)] bg-slate-950">
        {/* Col 1: Pipeline - scrolls independently */}
        <div className="border-r border-white/[0.06] overflow-y-auto">
          <PipelineColumn />
        </div>
        {/* Col 2: Intelligence + Actions stacked - sticky to viewport */}
        <div className="sticky top-0 flex flex-col overflow-hidden h-[calc(100vh-4rem)]">
          <div className="flex-1 overflow-y-auto border-b border-white/[0.06]">
            <IntelligenceColumn />
          </div>
          {selectedItem && (
            <div className="max-h-[40%] overflow-y-auto">
              <ExecutionColumn />
            </div>
          )}
        </div>
      </div>
    );
  }

  // Standard desktop+ (3 columns)
  return (
    <div className="grid h-[calc(100vh-4rem)] grid-cols-[minmax(320px,1fr)_minmax(340px,1.2fr)_minmax(280px,0.8fr)] bg-slate-950">
      {/* Col 1: Pipeline - scrolls independently */}
      <div className="border-r border-white/[0.06] overflow-y-auto">
        <PipelineColumn />
      </div>
      {/* Col 2: Intelligence - sticky to viewport */}
      <div className="sticky top-0 border-r border-white/[0.06] overflow-y-auto h-[calc(100vh-4rem)]">
        <IntelligenceColumn />
      </div>
      {/* Col 3: Execution - sticky to viewport */}
      <div className="sticky top-0 overflow-y-auto h-[calc(100vh-4rem)]">
        <ExecutionColumn />
      </div>
    </div>
  );
}
