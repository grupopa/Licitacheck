"use client";

import type { Route } from "next";
import Link from "next/link";
import { useDeferredValue, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CalendarRange,
  LayoutGrid,
  ListOrdered,
  Search,
  Sparkles,
  Target
} from "lucide-react";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import {
  OpportunityPipelineBoard,
  type OpportunityPipelineBoardItem
} from "@/components/opportunities/opportunity-pipeline-board";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { RiskIndicator } from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatCurrencyBRL, formatDateTime } from "@/lib/format";
import {
  normalizeOpportunityPipelineStage,
  OPPORTUNITY_PIPELINE_COLUMNS
} from "@/lib/opportunity-pipeline";
import {
  resolveDecisionLabel,
  sanitizeOpportunityDisplayName,
  summarizeOpportunityObject,
  type ExecutiveStatusValue
} from "@/lib/opportunity-display";
import { cn } from "@/lib/utils";

type OpportunityPipelineViewMode = "kanban" | "list";
type OpportunityQuickFilter =
  | "all"
  | "pending_review"
  | "prioritize"
  | "high_risk"
  | "session_week";

const VIEW_MODE_STORAGE_KEY = "licitacheck-opportunity-pipeline-view-mode";

const QUICK_FILTER_LABELS: Record<OpportunityQuickFilter, string> = {
  all: "Tudo",
  pending_review: "Revisão pendente",
  prioritize: "Priorizar",
  high_risk: "Alto risco",
  session_week: "Sessão em 7 dias"
};

export function OpportunityPipelineWorkspace({
  initialItems
}: {
  initialItems: OpportunityPipelineBoardItem[];
}) {
  const [searchTerm, setSearchTerm] = useState("");
  const deferredSearchTerm = useDeferredValue(searchTerm);
  const [viewMode, setViewMode] = useState<OpportunityPipelineViewMode>("kanban");
  const [quickFilter, setQuickFilter] = useState<OpportunityQuickFilter>("all");

  useEffect(() => {
    try {
      const rawViewMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (rawViewMode === "kanban" || rawViewMode === "list") {
        setViewMode(rawViewMode);
      }
    } catch {
      // ignore storage failures
    }
  }, []);

  useEffect(() => {
    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, viewMode);
    } catch {
      // ignore storage failures
    }
  }, [viewMode]);

  const quickFilterCounts = useMemo(
    () => ({
      all: initialItems.length,
      pending_review: initialItems.filter((item) => matchQuickFilter(item, "pending_review")).length,
      prioritize: initialItems.filter((item) => matchQuickFilter(item, "prioritize")).length,
      high_risk: initialItems.filter((item) => matchQuickFilter(item, "high_risk")).length,
      session_week: initialItems.filter((item) => matchQuickFilter(item, "session_week")).length
    }),
    [initialItems]
  );

  const filteredItems = useMemo(() => {
    const normalizedQuery = deferredSearchTerm.trim().toLowerCase();

    return initialItems
      .filter((item) => matchQuickFilter(item, quickFilter))
      .filter((item) => matchOpportunitySearch(item, normalizedQuery))
      .sort(compareExecutiveItems);
  }, [deferredSearchTerm, initialItems, quickFilter]);

  const activeQuickFilterLabel = QUICK_FILTER_LABELS[quickFilter];

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] p-4">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-start xl:justify-between">
          <div className="min-w-0">
            <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-[#9CA3AF]">
              Refino rápido
            </p>
            <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">
              Encontre primeiro o que merece sua atenção.
            </p>
            <p className="mt-1 max-w-2xl text-sm leading-6 text-[#475467]">
              Filtre por urgência, risco e prioridade comercial. Quando quiser comparar melhor,
              troque para a lista executiva.
            </p>
          </div>

          <div className="inline-flex rounded-full border border-[#D0D5DD] bg-white p-1 shadow-[0_4px_14px_-12px_rgba(15,23,42,0.28)]">
            <button
              type="button"
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                viewMode === "kanban"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#475467] hover:bg-[#F8FAFC]"
              )}
              onClick={() => setViewMode("kanban")}
            >
              <LayoutGrid className="h-3.5 w-3.5" />
              Kanban
            </button>
            <button
              type="button"
              className={cn(
                "inline-flex items-center gap-2 rounded-full px-3 py-1.5 text-xs font-semibold transition",
                viewMode === "list"
                  ? "bg-[#0F172A] text-white"
                  : "text-[#475467] hover:bg-[#F8FAFC]"
              )}
              onClick={() => setViewMode("list")}
            >
              <ListOrdered className="h-3.5 w-3.5" />
              Lista executiva
            </button>
          </div>
        </div>

        <div className="mt-4 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto]">
          <div className="relative">
            <Search className="pointer-events-none absolute left-4 top-1/2 h-4 w-4 -translate-y-1/2 text-[#98A2B3]" />
            <Input
              value={searchTerm}
              onChange={(event) => setSearchTerm(event.target.value)}
              placeholder="Buscar por edital, órgão, objeto ou nome consolidado"
              className="pl-11"
            />
          </div>

          <div className="inline-flex items-center rounded-full border border-[#D0D5DD] bg-white px-3 py-2 text-sm text-[#475467]">
            Exibindo <span className="ml-1 font-semibold text-[#0B0F1A]">{filteredItems.length}</span>
            <span className="mx-1 text-[#98A2B3]">de</span>
            <span className="font-semibold text-[#0B0F1A]">{initialItems.length}</span>
          </div>
        </div>

        <div className="mt-4 flex flex-wrap items-center gap-2">
          {(Object.keys(QUICK_FILTER_LABELS) as OpportunityQuickFilter[]).map((filterKey) => {
            const active = quickFilter === filterKey;

            return (
              <button
                key={filterKey}
                type="button"
                className={cn(
                  "inline-flex items-center rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  active
                    ? "border-[#BFDBFE] bg-[#EFF6FF] text-[#1D4ED8]"
                    : "border-[#D0D5DD] bg-white text-[#475467] hover:bg-[#F8FAFC]"
                )}
                onClick={() => setQuickFilter(filterKey)}
              >
                {QUICK_FILTER_LABELS[filterKey]}
                <span className={cn("ml-1", active ? "text-[#1D4ED8]" : "text-[#98A2B3]")}>
                  {quickFilterCounts[filterKey]}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#667085]">
          <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1">
            <Target className="h-3.5 w-3.5 text-[#1D4ED8]" />
            Filtro ativo: {activeQuickFilterLabel}
          </span>
          {viewMode === "list" ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1">
              <Sparkles className="h-3.5 w-3.5 text-[#D97706]" />
              Modo ideal para comparar varias licitacoes de uma vez.
            </span>
          ) : (
            <span className="inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1">
              <CalendarRange className="h-3.5 w-3.5 text-[#1D4ED8]" />
              Use Kanban para arrastar licitacoes entre etapas.
            </span>
          )}
        </div>
      </div>

      {filteredItems.length === 0 ? (
        <EmptyState
          icon={Search}
          title="Nenhuma licitacao bateu com esse recorte"
          description={
            deferredSearchTerm.trim().length > 0
              ? "Tente buscar por outro órgão, número de edital ou trecho do objeto."
              : "Troque o filtro rápido para ampliar a visão do pipeline."
          }
        />
      ) : viewMode === "kanban" ? (
        <OpportunityPipelineBoard initialItems={filteredItems} />
      ) : (
        <OpportunityPipelineExecutiveList items={filteredItems} />
      )}
    </div>
  );
}

function OpportunityPipelineExecutiveList({
  items
}: {
  items: OpportunityPipelineBoardItem[];
}) {
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const title = buildDisplayTitle(item);
        const objectPreview =
          item.procurementObject && item.procurementObject.trim().length > 0
            ? summarizeOpportunityObject(item.procurementObject, 180)
            : "Objeto ainda sem resumo consolidado.";
        const decision = resolveDecisionLabel(
          item.opportunityAssessment?.commercialScore ?? null,
          item.opportunityAssessment?.executiveStatus ?? null
        );
        const stage = normalizeOpportunityPipelineStage(item.opportunityPipelineStage);
        const stageLabel = OPPORTUNITY_PIPELINE_COLUMNS.find((column) => column.id === stage)?.label ?? stage;
        const stageTone = resolveStageTone(stage);
        const showInternalStatus = item.status !== "OPEN";

        return (
          <article
            key={item.id}
            className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-4 shadow-[0_8px_24px_-20px_rgba(15,23,42,0.35)]"
          >
            <div className="flex flex-col gap-4 xl:grid xl:grid-cols-[minmax(0,2.2fr)_170px_150px_150px_220px] xl:items-center">
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  {item.editalNumber ? (
                    <span className="inline-flex items-center rounded-full border border-[#E5E7EB] bg-[#F8FAFC] px-2 py-1 text-[11px] font-semibold text-[#475467]">
                      Edital {item.editalNumber}
                    </span>
                  ) : null}
                  <span
                    className={cn(
                      "inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold",
                      stageTone
                    )}
                  >
                    {stageLabel}
                  </span>
                  {showInternalStatus ? <StatusBadge status={item.status} /> : null}
                </div>

                <p className="mt-2 text-base font-semibold text-[#0B0F1A]">{title}</p>
                <p className="mt-1 line-clamp-2 text-sm leading-6 text-[#475467]">{objectPreview}</p>
                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[#667085]">
                  <span>{item.agency}</span>
                  <span>•</span>
                  <span>{formatDateTime(item.sessionDate)}</span>
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] bg-[#F8FAFC] px-3 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#98A2B3]">
                  Decisão
                </p>
                <p className={cn("mt-2 text-sm font-semibold", resolveDecisionTone(decision.tone))}>
                  {decision.label}
                </p>
                <p className="mt-1 text-xs text-[#667085]">
                  {item.opportunityAssessment?.commercialScore != null
                    ? `${item.opportunityAssessment.commercialScore}/100`
                    : "Sem score"}
                </p>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#98A2B3]">
                  Risco
                </p>
                <div className="mt-2">
                  <RiskIndicator level={mapRiskLevel(item.overallRisk)} />
                </div>
              </div>

              <div className="rounded-xl border border-[#E5E7EB] bg-white px-3 py-3">
                <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#98A2B3]">
                  Valor estimado
                </p>
                <p className="mt-2 text-sm font-semibold text-[#0B0F1A]">
                  {item.opportunityAssessment?.estimatedTotalValueCents != null
                    ? formatCurrencyBRL(item.opportunityAssessment.estimatedTotalValueCents)
                    : "Não informado"}
                </p>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="h-9 w-full justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] text-xs text-[#0B0F1A] hover:bg-[#EEF2FF]"
                >
                  <Link href={`/opportunities/${item.id}` as Route}>Abrir análise</Link>
                </Button>
                <GenerateAiReportButton
                  analysisId={item.id}
                  idleLabel="Atualizar IA"
                  pendingLabel="Gerando..."
                  variant="ghost"
                  size="sm"
                  className="h-9 w-full justify-center rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-2.5 text-xs text-[#0B0F1A] hover:bg-[#FFF7ED]"
                  errorClassName="max-w-[180px]"
                />
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}

function matchOpportunitySearch(item: OpportunityPipelineBoardItem, normalizedQuery: string) {
  if (!normalizedQuery) {
    return true;
  }

  const haystack = [
    buildDisplayTitle(item),
    item.caseName,
    item.editalNumber,
    item.agency,
    item.procurementObject ?? ""
  ]
    .join(" ")
    .toLowerCase();

  return haystack.includes(normalizedQuery);
}

function matchQuickFilter(item: OpportunityPipelineBoardItem, filter: OpportunityQuickFilter) {
  if (filter === "all") {
    return true;
  }

  if (filter === "pending_review") {
    return item.status === "PENDING_REVIEW";
  }

  if (filter === "prioritize") {
    return (
      item.opportunityAssessment?.executiveStatus === "PRIORIZAR" ||
      (item.opportunityAssessment?.commercialScore ?? 0) >= 75
    );
  }

  if (filter === "high_risk") {
    return item.overallRisk === "HIGH";
  }

  const sessionDate = new Date(item.sessionDate);
  const today = new Date();
  const start = new Date(today.getFullYear(), today.getMonth(), today.getDate());
  const end = new Date(start);
  end.setDate(end.getDate() + 7);

  return sessionDate >= start && sessionDate <= end;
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

function buildDisplayTitle(item: OpportunityPipelineBoardItem) {
  return sanitizeOpportunityDisplayName({
    caseName: item.caseName,
    editalNumber: item.editalNumber,
    procurementObject: item.procurementObject,
    agency: item.agency,
    maxLength: 88
  });
}

function resolveStageTone(stage: ReturnType<typeof normalizeOpportunityPipelineStage>) {
  if (stage === "APROVADA") {
    return "border border-[#BBF7D0] bg-[#F0FDF4] text-[#166534]";
  }

  if (stage === "DESCARTADA") {
    return "border border-[#FECACA] bg-[#FEF2F2] text-[#B42318]";
  }

  if (stage === "ACOMPANHAMENTO") {
    return "border border-[#CCFBF1] bg-[#F0FDFA] text-[#0F766E]";
  }

  return "border border-[#DBEAFE] bg-[#EFF6FF] text-[#1D4ED8]";
}

function resolveDecisionTone(tone: "success" | "warning" | "danger" | "neutral") {
  if (tone === "success") return "text-[#166534]";
  if (tone === "warning") return "text-[#92400E]";
  if (tone === "danger") return "text-[#991B1B]";
  return "text-[#0B0F1A]";
}

function mapRiskLevel(value: "LOW" | "MEDIUM" | "HIGH") {
  if (value === "LOW") return "LOW" as const;
  if (value === "HIGH") return "HIGH" as const;
  return "MEDIUM" as const;
}
