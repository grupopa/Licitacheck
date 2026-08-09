"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import type { Route } from "next";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { EventClickArg } from "@fullcalendar/core";
import ptBrLocale from "@fullcalendar/core/locales/pt-br";
import {
  AlertTriangle,
  Calendar,
  CalendarClock,
  ChevronRight,
  Clock,
  ExternalLink,
  FileSearch,
  Loader2,
  MapPin,
  Plus,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { formatCurrencyBRL } from "@/lib/format";
import { cn } from "@/lib/utils";
import {
  normalizeOpportunityPipelineStage,
  type OpportunityPipelineStage,
} from "@/lib/opportunity-pipeline";
import {
  type OpportunityPipelineBoardItem,
} from "@/components/opportunities/opportunity-pipeline-board";

// ─── Types ────────────────────────────────────────────────────────────────────

type AgendaStatus =
  | "PLANNED"
  | "IN_PROGRESS"
  | "ANALYZING"
  | "PROPOSAL"
  | "WAITING_SESSION"
  | "DONE"
  | "DISMISSED"
  | "POSTPONED"
  | "SUSPENDED";

type AgendaItem = {
  id: string;
  opportunityId: string;
  status: AgendaStatus;
  eventDate: string;
  deadlineType?: string | null;
  title: string;
  agency: string | null;
  modality: string | null;
  location: string | null;
  estimatedValue: number | null;
  estimatedValueSource?: "PNCP" | "RADAR" | "AGENDA_SNAPSHOT" | null;
  radarUrl: string | null;
  officialUrl: string | null;
  publicationAt?: string | null;
  proposalStartAt?: string | null;
  proposalEndAt?: string | null;
};

type PipelineItem = Omit<OpportunityPipelineBoardItem, "opportunityPipelineStage"> & {
  stage: OpportunityPipelineStage;
};

type DecisionStageId = "EM_ANALISE" | "DECIDIR" | "PARTICIPANDO" | "FINALIZADAS";

type Props = {
  pipelineItems: OpportunityPipelineBoardItem[];
};

const STATUS_COLORS: Record<string, string> = {
  PLANNED: "#6366F1",
  IN_PROGRESS: "#3B82F6",
  ANALYZING: "#F59E0B",
  PROPOSAL: "#8B5CF6",
  WAITING_SESSION: "#EF4444",
  DONE: "#10B981",
  DISMISSED: "#6B7280",
  POSTPONED: "#F97316",
  SUSPENDED: "#DC2626",
};

const DECISION_STAGE_LABELS: Record<DecisionStageId, string> = {
  EM_ANALISE: "Em análise",
  DECIDIR: "Decidir",
  PARTICIPANDO: "Participando",
  FINALIZADAS: "Finalizadas",
};

const DECISION_STAGE_ACCENT: Record<DecisionStageId, string> = {
  EM_ANALISE: "border-l-amber-400",
  DECIDIR: "border-l-blue-400",
  PARTICIPANDO: "border-l-emerald-400",
  FINALIZADAS: "border-l-slate-500",
};

const DECISION_STAGE_BADGE: Record<DecisionStageId, string> = {
  EM_ANALISE: "bg-amber-50 text-amber-700",
  DECIDIR: "bg-blue-100 text-blue-900",
  PARTICIPANDO: "bg-emerald-50 text-emerald-700",
  FINALIZADAS: "bg-slate-400/10 text-muted-foreground",
};

const TERMINAL_STAGES = new Set(["GANHA", "DESCARTADA", "PERDIDA", "FAILED", "RESULTADO_LICITACAO", "FINALIZADA", "HOMOLOGADA", "CONTRATADA"]);

function getTodayStartSaoPaulo(): Date {
  const now = new Date();
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  const [y, m, d] = formatter.format(now).split("-").map(Number);
  return new Date(y, m - 1, d);
}

function resolveDecisionStage(item: PipelineItem): DecisionStageId {
  if (TERMINAL_STAGES.has(item.stage)) return "FINALIZADAS";
  if (item.stage === "ACOMPANHAMENTO" || item.stage === "PROPOSTA_ENVIADA" || item.stage === "EM_ENTREGA") return "PARTICIPANDO";
  if (item.stage === "APROVADA" || item.opportunityAssessment?.executiveStatus === "PRIORIZAR") return "DECIDIR";
  return "EM_ANALISE";
}

function mapInitialPipelineItems(initialItems: OpportunityPipelineBoardItem[]): PipelineItem[] {
  return initialItems.map((item) => ({
    ...item,
    stage: normalizeOpportunityPipelineStage(item.opportunityPipelineStage),
  }));
}

function toCalendarEvents(items: AgendaItem[]) {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    start: item.eventDate,
    extendedProps: item,
    backgroundColor: STATUS_COLORS[item.status] ?? "#6366F1",
    borderColor: "transparent",
    textColor: "#FFFFFF",
    classNames: ["cop-event"],
  }));
}

function formatRelativeDate(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const hours = Math.floor(diff / 3600000);
  if (hours < 0) {
    const abs = Math.abs(hours);
    if (abs < 24) return `em ${abs}h`;
    return `em ${Math.floor(abs / 24)}d`;
  }
  if (hours < 1) return "agora";
  if (hours < 24) return `${hours}h atrás`;
  return `${Math.floor(hours / 24)}d atrás`;
}

function formatDeadlineType(type: string | null | undefined) {
  if (type === "PROPOSAL_DEADLINE") return "Fim de propostas";
  if (type === "PUBLIC_SESSION") return "Sessão pública";
  if (type === "PUBLICATION") return "Publicação";
  if (type === "PROPOSAL_WINDOW") return "Janela de propostas";
  return "Data-chave";
}

function formatCurrencyReais(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value);
}

function formatEstimatedValueSource(source: AgendaItem["estimatedValueSource"] | undefined) {
  if (source === "PNCP") return "Valor oficial do PNCP";
  if (source === "RADAR") return "Valor do Radar";
  if (source === "AGENDA_SNAPSHOT") return "Valor salvo anteriormente";
  return "Valor não informado";
}

function isPublicSession(type: string | null | undefined) {
  return type === "PUBLIC_SESSION";
}

// ─── Component ────────────────────────────────────────────────────────────────

export function CentroOperacional({ pipelineItems }: Props) {
  const calendarRef = useRef<FullCalendar>(null);
  const [agendaItems, setAgendaItems] = useState<AgendaItem[]>([]);
  const [pipeline, setPipeline] = useState<PipelineItem[]>(() => mapInitialPipelineItems(pipelineItems));
  const [agendaLoading, setAgendaLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState<AgendaItem | null>(null);
  const [analyzingId, setAnalyzingId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"agenda" | "pipeline" | "prazos">("agenda");

  const loadAgenda = useCallback(async () => {
    setAgendaLoading(true);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
    const end = new Date(now.getFullYear(), now.getMonth() + 2, 1).toISOString();
    const params = new URLSearchParams({ start, end });
    const response = await fetch(`/api/agenda?${params.toString()}`, {
      credentials: "include",
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as { items?: AgendaItem[]; error?: string } | null;
    if (response.ok && payload?.items) setAgendaItems(payload.items);
    setAgendaLoading(false);
  }, []);

  const loadPipeline = useCallback(async () => {
    const response = await fetch(`/api/opportunities`, {
      credentials: "include",
      cache: "no-store",
    });
    const payload = (await response.json().catch(() => null)) as { items?: OpportunityPipelineBoardItem[]; error?: string } | null;
    if (response.ok && payload?.items) setPipeline(mapInitialPipelineItems(payload.items));
  }, []);

  useEffect(() => {
    void loadAgenda();
    void loadPipeline();
    const id = setInterval(() => {
      void loadAgenda();
      void loadPipeline();
    }, 30_000);
    return () => clearInterval(id);
  }, [loadAgenda, loadPipeline]);

  const pastSessionItems = useMemo(() => {
    const nowSP = new Date(new Date().toLocaleString("en-US", { timeZone: "America/Sao_Paulo" }));
    return pipeline.filter(
      (item) =>
        new Date(item.effectiveEventDate ?? item.sessionDate) < nowSP &&
        (resolveDecisionStage(item) === "DECIDIR" || resolveDecisionStage(item) === "EM_ANALISE" || resolveDecisionStage(item) === "PARTICIPANDO")
    );
  }, [pipeline]);

  const [resolvedIds, setResolvedIds] = useState<Set<string>>(new Set());
  const [resolvedOpportunityIds, setResolvedOpportunityIds] = useState<Set<string>>(new Set());
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [showPostEventModal, setShowPostEventModal] = useState(false);

  const unresolvedPastItems = useMemo(
    () => pastSessionItems.filter((item) => !resolvedIds.has(item.id)),
    [pastSessionItems, resolvedIds]
  );

  const resolveOutcome = useCallback(async (itemId: string, stage: "GANHA" | "PERDIDA" | "DESCARTADA") => {
    setResolvingId(itemId);
    try {
      const response = await fetch(`/api/opportunities/${itemId}/pipeline-stage`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        credentials: "include",
        body: JSON.stringify({ stage }),
      });
      if (!response.ok) throw new Error("Falha ao atualizar estágio.");
      setResolvedIds((prev) => new Set(prev).add(itemId));
      const resolved = pipeline.find((p) => p.id === itemId);
      if (resolved?.pncpControlNumber) {
        const pncp = resolved.pncpControlNumber;
        setResolvedOpportunityIds((prev) => new Set(prev).add(pncp));
      }
      void loadPipeline();
    } finally {
      setResolvingId(null);
    }
  }, [loadPipeline, pipeline]);

  const dismissAllPastSessions = useCallback(async () => {
    for (const item of unresolvedPastItems) {
      try {
        await resolveOutcome(item.id, "DESCARTADA");
      } catch {
        // continue with next item
      }
    }
    setShowPostEventModal(false);
  }, [unresolvedPastItems, resolveOutcome]);

  // Auto-open modal when past sessions are found on load
  const hasOpenedModal = useRef(false);
  const prevPastCount = useRef(0);
  useEffect(() => {
    if (unresolvedPastItems.length > 0 && !agendaLoading) {
      if (unresolvedPastItems.length > prevPastCount.current || !hasOpenedModal.current) {
        hasOpenedModal.current = true;
        setShowPostEventModal(true);
      }
    }
    prevPastCount.current = unresolvedPastItems.length;
  }, [unresolvedPastItems, agendaLoading]);

  const events = useMemo(() => toCalendarEvents(agendaItems), [agendaItems]);

  const agendaDateByOppId = useMemo(() => {
    const map = new Map<string, string>();
    for (const item of agendaItems) map.set(item.opportunityId, item.eventDate);
    return map;
  }, [agendaItems]);

  const pipelineColumns = useMemo(() => {
    const todayStart = getTodayStartSaoPaulo();
    const columns = Object.fromEntries(
      (["EM_ANALISE", "DECIDIR", "PARTICIPANDO", "FINALIZADAS"] as DecisionStageId[]).map((id) => [id, [] as PipelineItem[]])
    ) as Record<DecisionStageId, PipelineItem[]>;
    for (const item of pipeline) {
      if (TERMINAL_STAGES.has(item.stage)) {
        const effectiveDate = item.effectiveEventDate ?? agendaDateByOppId.get(item.pncpControlNumber ?? "") ?? item.sessionDate;
        if (effectiveDate && new Date(effectiveDate) >= todayStart) continue;
      }
      columns[resolveDecisionStage(item)].push(item);
    }
    return columns;
  }, [pipeline, agendaDateByOppId]);

  const criticalDeadlineGroups = useMemo(() => {
    const todayStart = getTodayStartSaoPaulo();
    const tomorrowStart = new Date(todayStart.getTime() + 86400000);
    const dayAfterTomorrowStart = new Date(tomorrowStart.getTime() + 86400000);
    const weekEnd = new Date(todayStart.getTime() + 7 * 86400000);

    const openItems = agendaItems
      .filter((item) => item.status !== "DONE" && item.status !== "DISMISSED" && item.status !== "POSTPONED" && item.status !== "SUSPENDED" && !resolvedOpportunityIds.has(item.opportunityId))
      .sort((a, b) => new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime());

    return {
      today: openItems.filter((item) => {
        const d = new Date(item.eventDate);
        return d >= todayStart && d < tomorrowStart;
      }),
      tomorrow: openItems.filter((item) => {
        const d = new Date(item.eventDate);
        return d >= tomorrowStart && d < dayAfterTomorrowStart;
      }),
      week: openItems.filter((item) => {
        const d = new Date(item.eventDate);
        return d >= dayAfterTomorrowStart && d < weekEnd;
      }),
      overdue: openItems.filter((item) => new Date(item.eventDate) < todayStart)
    };
  }, [agendaItems, resolvedOpportunityIds]);

  const insights = useMemo(() => {
    const todayStart = getTodayStartSaoPaulo();
    const todayEnd = new Date(todayStart.getTime() + 86400000);
    const weekEnd = new Date(todayStart.getTime() + 7 * 86400000);

    const hoje = agendaItems.filter((i) => {
      const d = new Date(i.eventDate);
      return d >= todayStart && d < todayEnd;
    }).length;

    const estaSemana = agendaItems.filter((i) => {
      const d = new Date(i.eventDate);
      return d >= todayStart && d < weekEnd;
    }).length;

    const atrasados = agendaItems.filter((i) => {
      const d = new Date(i.eventDate);
      return d < todayStart && i.status !== "DONE" && i.status !== "DISMISSED" && i.status !== "POSTPONED" && i.status !== "SUSPENDED";
    }).length;

    const pendentes = pipeline.filter(
      (i) => resolveDecisionStage(i) === "EM_ANALISE" || resolveDecisionStage(i) === "DECIDIR"
    ).length;

    return { hoje, estaSemana, atrasados, pendentes };
  }, [agendaItems, pipeline]);

  function handleEventClick(info: EventClickArg) {
    setSelectedEvent(info.event.extendedProps as AgendaItem);
  }

  async function handleAnalyzeSelectedEvent() {
    if (!selectedEvent || analyzingId) {
      return;
    }

    setAnalyzingId(selectedEvent.id);
    try {
      const response = await fetch("/api/analysis/start", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          editalId: selectedEvent.opportunityId,
          reanalyze: false,
        }),
      });

      const payload = (await response.json().catch(() => null)) as {
        analysisId?: string | null;
        error?: string;
      } | null;

      if (!response.ok || !payload?.analysisId) {
        throw new Error(payload?.error ?? "Não foi possível iniciar a análise desta licitação.");
      }

      window.location.assign(`/opportunities/${payload.analysisId}`);
    } catch {
      window.location.assign(`/radar/detalhe?controle=${encodeURIComponent(selectedEvent.opportunityId)}`);
    } finally {
      setAnalyzingId(null);
    }
  }

  function handleExportIcs() {
    const escapeIcs = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,");
    const fmtSp = (d: Date) => {
      const parts = new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Sao_Paulo",
        year: "numeric", month: "2-digit", day: "2-digit",
        hour: "2-digit", minute: "2-digit", second: "2-digit",
        hour12: false,
      }).formatToParts(d);
      const get = (type: string) => parts.find((p) => p.type === type)?.value ?? "00";
      return `${get("year")}${get("month")}${get("day")}T${get("hour")}${get("minute")}${get("second")}`;
    };
    const activeItems = agendaItems.filter(
      (i) => i.status !== "DONE" && i.status !== "DISMISSED" && i.status !== "POSTPONED" && i.status !== "SUSPENDED"
    );
    const lines = [
      "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//LicitaCheck//Centro//PT-BR",
      "CALSCALE:GREGORIAN", "METHOD:PUBLISH",
      "BEGIN:VTIMEZONE", "TZID:America/Sao_Paulo", "BEGIN:STANDARD", "DTSTART:19700101T000000", "TZOFFSETFROM:-0300", "TZOFFSETTO:-0300", "TZNAME:BRT", "END:STANDARD", "END:VTIMEZONE",
    ];
    for (const item of activeItems) {
      const start = new Date(item.eventDate);
      const end = new Date(start.getTime() + 3600000);
      lines.push(
        "BEGIN:VEVENT",
        `DTSTART;TZID=America/Sao_Paulo:${fmtSp(start)}`,
        `DTEND;TZID=America/Sao_Paulo:${fmtSp(end)}`,
        `SUMMARY:${escapeIcs(item.title)}`,
        `UID:${item.id}`,
        "END:VEVENT"
      );
    }
    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url; a.download = "licitacheck-agenda.ics"; a.click();
    URL.revokeObjectURL(url);
  }

  // ─── Render ─────────────────────────────────────────────────────────────────

  return (
    <div className="flex min-h-0 flex-col gap-5 px-4 pb-6 pt-4 sm:px-6" style={{ maxWidth: "100%", overflowX: "hidden" }}>
      {/* ── Header ── */}
      <header className="flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-2xl font-bold tracking-tight text-foreground">Centro Operacional</h1>
          <p className="mt-1 text-sm leading-relaxed text-muted-foreground">
            Agenda, prazos e licitações em um só lugar
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={handleExportIcs}
            className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground transition-all hover:bg-neutral-100 hover:text-foreground active:scale-[0.98]"
          >
            <Calendar className="h-3.5 w-3.5" />
            Exportar .ics
          </button>
          <Link
            href={"/radar" as Route}
            className="inline-flex h-9 items-center gap-2 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition-all hover:bg-blue-500 active:scale-[0.98]"
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar prazo
          </Link>
        </div>
      </header>

      {/* ── Post-event decision modal ── */}
      <Dialog open={showPostEventModal} onOpenChange={setShowPostEventModal}>
        <DialogContent className="max-w-lg">
          <DialogHeader>
            <DialogTitle>Licitações com sessão encerrada</DialogTitle>
            <DialogDescription>
              {unresolvedPastItems.length === 1
                ? "1 licitação teve a sessão encerrada. O que aconteceu?"
                : `${unresolvedPastItems.length} licitações tiveram a sessão encerrada. O que aconteceu com elas?`}
            </DialogDescription>
          </DialogHeader>
          <div className="max-h-[50vh] space-y-2 overflow-y-auto">
            {unresolvedPastItems.map((item) => (
              <div key={item.id} className="rounded-lg border border-border p-3">
                <div className="flex flex-wrap items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium text-foreground">{item.caseName}</p>
                    <p className="text-xs text-muted-foreground">{item.agency}</p>
                  </div>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={resolvingId === item.id}
                      onClick={() => void resolveOutcome(item.id, "GANHA")}
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-emerald-100 px-2.5 text-xs font-medium text-emerald-700 hover:bg-emerald-200 active:scale-[0.97] disabled:opacity-50"
                    >
                      Ganhou
                    </button>
                    <button
                      type="button"
                      disabled={resolvingId === item.id}
                      onClick={() => void resolveOutcome(item.id, "PERDIDA")}
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-rose-100 px-2.5 text-xs font-medium text-rose-700 hover:bg-rose-200 active:scale-[0.97] disabled:opacity-50"
                    >
                      Perdeu
                    </button>
                    <button
                      type="button"
                      disabled={resolvingId === item.id}
                      onClick={() => void resolveOutcome(item.id, "DESCARTADA")}
                      className="inline-flex h-7 items-center gap-1 rounded-lg bg-neutral-100 px-2.5 text-xs font-medium text-neutral-600 hover:bg-neutral-200 active:scale-[0.97] disabled:opacity-50"
                    >
                      Descartar
                    </button>
                  </div>
                </div>
                <div className="mt-2 space-y-1 text-xs text-muted-foreground">
                  {item.procurementObject && (
                    <p>{item.procurementObject}</p>
                  )}
                  <div className="flex flex-wrap gap-x-4 gap-y-1">
                    <span>Sessão: {item.sessionDate ? new Date(item.sessionDate).toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit", year: "numeric" }) : "—"}</span>
                    <span>{item.pncpControlNumber ? `PNCP: ${item.pncpControlNumber}` : item.editalNumber ? `Edital: ${item.editalNumber}` : ""}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => void dismissAllPastSessions()}>
              Marcar todas como descartadas
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* ── Quick insights ── */}
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {([
          { label: "Hoje", value: insights.hoje, accent: "via-blue-400", text: "text-blue-700" },
          { label: "Esta semana", value: insights.estaSemana, accent: "via-emerald-400", text: "text-emerald-700" },
          { label: "Pendentes", value: insights.pendentes, accent: "via-amber-400", text: "text-amber-700" },
          { label: "Atrasados", value: insights.atrasados, accent: "via-rose-400", text: insights.atrasados > 0 ? "text-rose-700" : "text-muted-foreground" },
        ] as const).map(({ label, value, accent, text }) => (
          <div
            key={label}
            className={cn(
              "relative overflow-hidden rounded-xl border border-border bg-background px-4 py-3.5 shadow-sm"
            )}
          >
            <p className="text-xs font-medium tracking-wide text-muted-foreground">{label}</p>
            <p className={cn("mt-1 text-2xl font-bold tracking-tight", text)}>{value}</p>
          </div>
        ))}
      </div>

      {/* ── Mobile tabs ── */}
      <div className="flex gap-1 rounded-xl border border-border bg-muted p-1 lg:hidden">
        {(["agenda", "pipeline", "prazos"] as const).map((tab) => (
          <button
            key={tab}
            type="button"
            onClick={() => setActiveTab(tab)}
            className={cn(
              "flex-1 rounded-lg px-3 py-2 text-xs font-semibold transition-all duration-200",
              activeTab === tab
                ? "bg-background text-foreground shadow-sm"
                : "text-muted-foreground hover:bg-neutral-100/50 hover:text-foreground"
            )}
          >
            {tab === "agenda" ? "Agenda" : tab === "pipeline" ? "Licitações" : "Prazos"}
          </button>
        ))}
      </div>

      {/* ── Main grid ── */}
      <div
        className={cn(
          "grid flex-1 gap-4 overflow-hidden lg:grid-cols-[58fr_42fr]",
          "max-w-full [&>*]:min-w-0 [&>*]:overflow-hidden"
        )}
        style={{ minHeight: "min(520px, calc(100vh - 340px))" }}
      >
        {/* Left: Agenda */}
        <div
          className={cn(
            "flex flex-col overflow-hidden rounded-2xl border border-border bg-background shadow-xl",
            activeTab !== "agenda" && "hidden lg:flex"
          )}
        >
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
            <span className="text-sm font-semibold text-foreground">Agenda</span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => calendarRef.current?.getApi().today()}
                className="rounded-lg px-2.5 py-1 text-xs font-medium text-muted-foreground transition-colors hover:bg-neutral-100 hover:text-foreground"
              >
                Hoje
              </button>
            </div>
          </div>
          <div className="flex-1 overflow-hidden cop-calendar">
            {agendaLoading ? (
              <div className="flex items-center justify-center py-20 text-xs text-muted-foreground">Carregando agenda...</div>
            ) : (
              <FullCalendar
                ref={calendarRef}
                plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
                initialView="dayGridMonth"
                locale={ptBrLocale}
                headerToolbar={{
                  left: "prev,next",
                  center: "title",
                  right: "dayGridMonth,timeGridWeek,listWeek",
                }}
                buttonText={{ month: "Mês", week: "Semana", list: "Lista" }}
                height="100%"
                events={events}
                eventClick={handleEventClick}
                dayMaxEvents={2}
                weekends={true}
                eventTimeFormat={{ hour: "2-digit", minute: "2-digit", meridiem: false, hour12: false }}
                eventDisplay="block"
              />
            )}
          </div>
        </div>

        {/* Right: Pipeline compact */}
        <div className={cn("flex flex-col gap-3 overflow-y-auto", activeTab !== "pipeline" && "hidden lg:flex")}>
          {(["EM_ANALISE", "DECIDIR", "PARTICIPANDO", "FINALIZADAS"] as DecisionStageId[]).map((stage) => {
            const items = pipelineColumns[stage].slice(0, 3);
            const total = pipelineColumns[stage].length;
            return (
              <div
                key={stage}
                className={cn(
                  "overflow-hidden rounded-2xl border border-border bg-background shadow-lg",
                  DECISION_STAGE_ACCENT[stage],
                  "border-l-2"
                )}
              >
                <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <span className={cn("rounded-md px-2 py-0.5 text-xs font-semibold", DECISION_STAGE_BADGE[stage])}>
                      {DECISION_STAGE_LABELS[stage]}
                    </span>
                    <span className="text-xs font-medium text-muted-foreground">{total}</span>
                  </div>
                  <Link
                    href={"/opportunities" as Route}
                    className="inline-flex items-center gap-1 text-xs font-medium text-muted-foreground transition-colors hover:text-foreground"
                  >
                    ver todos <ChevronRight className="h-3 w-3" />
                  </Link>
                </div>
                <div className="px-3 py-2.5">
                  {items.length === 0 ? (
                    <p className="py-4 text-center text-xs text-muted-foreground">Nenhuma licitação neste estágio</p>
                  ) : (
                    <div className="space-y-1.5">
                      {items.map((item) => {
                        const value = item.opportunityAssessment?.estimatedTotalValueCents ?? null;
                        return (
                          <Link
                            key={item.id}
                            href={`/opportunities/${item.id}` as Route}
                            className="group flex items-center justify-between gap-3 rounded-xl border border-border bg-muted px-3.5 py-3 transition-all hover:border-border hover:bg-neutral-100/50"
                          >
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-medium leading-snug text-foreground">
                                {item.caseName}
                              </p>
                              <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                {value ? <span className="font-medium text-muted-foreground">{formatCurrencyBRL(value)}</span> : <span>—</span>}
                                <span className="text-muted-foreground">·</span>
                                <span>{item.displaySessionDate}</span>
                              </p>
                            </div>
                            <ChevronRight className="h-3.5 w-3.5 shrink-0 text-muted-foreground transition-colors group-hover:text-muted-foreground" />
                          </Link>
                        );
                      })}
                    </div>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </div>

      {/* ── Critical deadlines ── */}
      <div className={cn(activeTab !== "prazos" && "hidden lg:block")}>
        <div className="overflow-hidden rounded-2xl border border-border bg-background shadow-lg">
          <div className="flex items-center justify-between gap-2 border-b border-border px-5 py-3">
            <div className="flex items-center gap-2.5">
              <span className="flex h-5 w-5 items-center justify-center rounded-md bg-amber-50 text-amber-600">
                <AlertTriangle className="h-3 w-3" />
              </span>
              <span className="text-sm font-semibold text-foreground">Próximos prazos</span>
            </div>
            <span className="text-xs font-medium text-muted-foreground">
              {criticalDeadlineGroups.today.length + criticalDeadlineGroups.tomorrow.length + criticalDeadlineGroups.week.length + criticalDeadlineGroups.overdue.length} itens
            </span>
          </div>
          <div className="px-4 py-3">
            {criticalDeadlineGroups.today.length === 0 &&
            criticalDeadlineGroups.tomorrow.length === 0 &&
            criticalDeadlineGroups.week.length === 0 &&
            criticalDeadlineGroups.overdue.length === 0 ? (
              <p className="py-6 text-center text-xs text-muted-foreground">Nenhum prazo crítico no momento</p>
            ) : (
              <div className="space-y-4">
                {([
                  { key: "overdue", title: "Atrasados", items: criticalDeadlineGroups.overdue, urgent: true },
                  { key: "today", title: "Vence hoje", items: criticalDeadlineGroups.today, urgent: true },
                  { key: "tomorrow", title: "Vence amanhã", items: criticalDeadlineGroups.tomorrow, urgent: false },
                  { key: "week", title: "Nesta semana", items: criticalDeadlineGroups.week, urgent: false }
                ] as const)
                  .filter((group) => group.items.length > 0)
                  .map((group) => (
                    <section key={group.key}>
                      <div className="mb-2 flex items-center justify-between">
                        <h4 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">{group.title}</h4>
                        <span className="text-xs text-muted-foreground">{group.items.length}</span>
                      </div>
                      <div className="space-y-1.5">
                        {[...group.items]
                          .sort((a, b) => {
                            const aSession = isPublicSession(a.deadlineType) ? 1 : 0;
                            const bSession = isPublicSession(b.deadlineType) ? 1 : 0;
                            if (aSession !== bSession) return bSession - aSession;
                            return new Date(a.eventDate).getTime() - new Date(b.eventDate).getTime();
                          })
                          .slice(0, 5)
                          .map((item) => {
                          const deadlineDate = new Date(item.eventDate);
                          const publicSession = isPublicSession(item.deadlineType);
                          return (
                            <div
                              key={item.id}
                              className={cn(
                                "flex items-center justify-between gap-3 rounded-xl border px-3.5 py-3 transition-colors",
                                group.urgent
                                  ? "border-rose-400/30 bg-rose-500/[0.04]"
                                  : "border-border bg-muted"
                              )}
                            >
                              <div className="min-w-0 flex-1">
                                <p className="truncate text-sm font-medium text-foreground">{item.title}</p>
                                <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground">
                                  <Clock className={cn("h-3 w-3", group.urgent && "text-rose-600")} />
                                  <span className={cn(group.urgent && "font-medium text-rose-700")}>
                                    {deadlineDate.toLocaleDateString("pt-BR", { timeZone: "America/Sao_Paulo" })}
                                  </span>
                                  <span>·</span>
                                  {publicSession ? (
                                    <span className="inline-flex items-center gap-1 rounded-md border border-sky-200 bg-sky-50 px-1.5 py-0.5 text-xs font-semibold uppercase tracking-wide text-sky-700">
                                      <CalendarClock className="h-3 w-3" />
                                      Sessão pública
                                    </span>
                                  ) : (
                                    <span>{formatDeadlineType(item.deadlineType)}</span>
                                  )}
                                  <span>·</span>
                                  <span className={cn(group.urgent && "text-rose-600")}>{formatRelativeDate(item.eventDate)}</span>
                                </p>
                              </div>
                              <a
                                href={`/radar/detalhe?controle=${encodeURIComponent(item.opportunityId)}`}
                                className={cn(
                                  "shrink-0 rounded-lg px-3 py-1.5 text-xs font-semibold transition-colors",
                                  group.urgent
                                    ? "bg-rose-500/10 text-rose-700 hover:bg-rose-500/20"
                                    : "bg-neutral-100 text-muted-foreground hover:bg-neutral-100/80 hover:text-foreground"
                                )}
                              >
                                Abrir
                              </a>
                            </div>
                          );
                        })}
                      </div>
                    </section>
                  ))}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* ── Event detail modal ── */}
      {selectedEvent ? (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center sm:items-center"
          role="dialog"
          aria-modal="true"
          aria-labelledby="event-detail-title"
          onKeyDown={(e) => { if (e.key === "Escape") setSelectedEvent(null); }}
        >
          <div className="absolute inset-0 bg-black/50" onClick={() => setSelectedEvent(null)} />
          <div className="relative mx-4 mb-4 w-full max-w-md overflow-hidden rounded-2xl border border-border bg-background shadow-2xl sm:mb-0">
            <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
              <h2 id="event-detail-title" className="text-base font-bold leading-snug text-foreground line-clamp-2">{selectedEvent.title}</h2>
              <button
                type="button"
                onClick={() => setSelectedEvent(null)}
                className="shrink-0 rounded-lg p-1.5 text-muted-foreground transition-colors hover:bg-neutral-100 hover:text-foreground"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="px-5 py-4">
              {selectedEvent.agency && <p className="text-sm text-muted-foreground">{selectedEvent.agency}</p>}
              {selectedEvent.estimatedValue ? (
                <p className="mt-2 text-4xl font-semibold leading-none text-emerald-600">{formatCurrencyReais(selectedEvent.estimatedValue)}</p>
              ) : null}
              <p className="mt-1 text-xs text-muted-foreground">{formatEstimatedValueSource(selectedEvent.estimatedValueSource)}</p>
              <p className="mt-2 text-xs text-muted-foreground">ID PNCP: {selectedEvent.opportunityId}</p>
              {selectedEvent.modality ? (
                <p className="mt-1 text-xs text-muted-foreground">Modalidade: {selectedEvent.modality}</p>
              ) : null}
              {selectedEvent.location ? (
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <MapPin className="h-3 w-3" />
                  {selectedEvent.location}
                </p>
              ) : null}
              <p className="mt-1 text-xs text-muted-foreground">{formatDeadlineType(selectedEvent.deadlineType)}</p>
              <p className="mt-1.5 text-xs text-muted-foreground">
                {new Date(selectedEvent.eventDate).toLocaleDateString("pt-BR", {
                  weekday: "long", day: "numeric", month: "long", timeZone: "America/Sao_Paulo",
                })}
              </p>
              <div className="mt-5 flex flex-wrap gap-2">
                {selectedEvent.radarUrl ? (
                  <a
                    href={selectedEvent.radarUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground transition-all hover:bg-neutral-100 hover:text-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Abrir
                  </a>
                ) : null}
                {selectedEvent.officialUrl ? (
                  <a
                    href={selectedEvent.officialUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex h-9 items-center gap-2 rounded-xl border border-border bg-background px-3.5 text-xs font-medium text-muted-foreground transition-all hover:bg-neutral-100 hover:text-foreground"
                  >
                    <ExternalLink className="h-3.5 w-3.5" /> Portal oficial
                  </a>
                ) : null}
                <button
                  type="button"
                  disabled={analyzingId === selectedEvent.id}
                  onClick={() => {
                    void handleAnalyzeSelectedEvent();
                  }}
                  className="inline-flex h-9 items-center gap-2 rounded-xl bg-blue-600 px-3.5 text-xs font-semibold text-white transition-all hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-70"
                >
                  {analyzingId === selectedEvent.id ? (
                    <>
                      <Loader2 className="h-3.5 w-3.5 animate-spin" /> Analisando...
                    </>
                  ) : (
                    <>
                      <FileSearch className="h-3.5 w-3.5" /> Analisar
                    </>
                  )}
                </button>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
