"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import FullCalendar from "@fullcalendar/react";
import dayGridPlugin from "@fullcalendar/daygrid";
import timeGridPlugin from "@fullcalendar/timegrid";
import interactionPlugin from "@fullcalendar/interaction";
import type { EventClickArg, EventChangeArg, DateSelectArg } from "@fullcalendar/core";
import ptBrLocale from "@fullcalendar/core/locales/pt-br";
import {
  CalendarClock,
  CalendarDays,
  Check,
  ExternalLink,
  FileSearch,
  MapPin,
  Loader2,
  Plus,
  ThumbsDown,
  Trophy,
  X
} from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { formatCurrencyBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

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
  title: string;
  agency: string | null;
  modality: string | null;
  location: string | null;
  estimatedValue: number | null;
  estimatedValueSource: "PNCP" | "RADAR" | "AGENDA_SNAPSHOT" | null;
  radarUrl: string | null;
  officialUrl: string | null;
  notes?: string | null;
  createdFrom?: string;
  deadlineType?: string | null;
  publicationAt?: string | null;
  proposalStartAt?: string | null;
  proposalEndAt?: string | null;
};

type CalendarEvent = {
  id: string;
  title: string;
  start: string;
  extendedProps: AgendaItem;
  backgroundColor: string;
  borderColor: string;
  textColor: string;
};

const STATUS_COLORS: Record<AgendaStatus, string> = {
  PLANNED: "#64748B",
  IN_PROGRESS: "#3B82F6",
  ANALYZING: "#F59E0B",
  PROPOSAL: "#8B5CF6",
  WAITING_SESSION: "#EF4444",
  DONE: "#10B981",
  DISMISSED: "#6B7280",
  POSTPONED: "#F97316",
  SUSPENDED: "#DC2626"
};

function formatStatus(status: AgendaStatus) {
  const map: Record<AgendaStatus, string> = {
    PLANNED: "Planejado",
    IN_PROGRESS: "Em andamento",
    ANALYZING: "Analisando",
    PROPOSAL: "Proposta",
    WAITING_SESSION: "Sessão",
    DONE: "Concluído",
    DISMISSED: "Descartado",
    POSTPONED: "Adiado",
    SUSPENDED: "Suspenso"
  };
  return map[status] ?? status;
}

function formatDeadlineType(deadlineType?: string | null) {
  const map: Record<string, string> = {
    PROPOSAL_DEADLINE: "Fim de recebimento de propostas",
    PUBLIC_SESSION: "Sessão pública",
    PUBLICATION: "Publicação",
    PROPOSAL_WINDOW: "Janela de propostas",
    KEY_DATE: "Data-chave"
  };
  return deadlineType ? (map[deadlineType] ?? "Data-chave") : "Data-chave";
}

function formatEstimatedValueSource(source?: AgendaItem["estimatedValueSource"]) {
  if (source === "PNCP") return "Valor oficial do PNCP";
  if (source === "RADAR") return "Valor do Radar";
  if (source === "AGENDA_SNAPSHOT") return "Valor salvo anteriormente";
  return "Valor não informado";
}

function toCalendarEvents(items: AgendaItem[]): CalendarEvent[] {
  return items.map((item) => ({
    id: item.id,
    title: item.title,
    start: item.eventDate,
    extendedProps: item,
    backgroundColor: STATUS_COLORS[item.status] ?? "#64748B",
    borderColor: STATUS_COLORS[item.status] ?? "#64748B",
    textColor: "#FFFFFF"
  }));
}

export function AgendaWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const calendarRef = useRef<FullCalendar>(null);
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState<string | null>(null);
  const [selectedEvent, setSelectedEvent] = useState<AgendaItem | null>(null);
  const [movingToOpportunities, setMovingToOpportunities] = useState<Record<string, true>>({});
  const [markingWon, setMarkingWon] = useState<Record<string, true>>({});
  const [markingLost, setMarkingLost] = useState<Record<string, true>>({});
  const [isPending, startTransition] = useTransition();
  const addControl = searchParams?.get("add")?.trim();
  const addManyParam = searchParams?.get("addMany") ?? "";
  const addManyControls = useMemo(
    () => addManyParam.split(",").map((item) => item.trim()).filter(Boolean),
    [addManyParam]
  );

  const loadAgenda = useCallback(async () => {
    setLoading(true);
    const now = new Date();
    const start = new Date(now.getFullYear(), now.getMonth() - 1, 1).toISOString();
    const end = new Date(now.getFullYear(), now.getMonth() + 2, 1).toISOString();
    const params = new URLSearchParams({ start, end });
    const response = await fetch(`/api/agenda?${params.toString()}`, {
      credentials: "include",
      cache: "no-store"
    });
    const payload = (await response.json().catch(() => null)) as { items?: AgendaItem[]; error?: string } | null;
    if (!response.ok) {
      setMessage(payload?.error ?? "Falha ao carregar agenda.");
    } else {
      setItems(payload?.items ?? []);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void loadAgenda();
  }, [loadAgenda]);

  useEffect(() => {
    if (!addControl && addManyControls.length === 0) return;

    startTransition(async () => {
      const controls = addControl ? [addControl] : addManyControls;
      let added = 0;
      let lastError = "";
      for (const opportunityId of controls.slice(0, 30)) {
        const response = await fetch("/api/agenda", {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            opportunityId,
            createdFrom: addControl ? "link" : "weekly-email"
          })
        });
        const payload = (await response.json().catch(() => null)) as { error?: string } | null;
        if (response.ok) {
          added += 1;
        } else {
          lastError = payload?.error ?? "Falha ao adicionar.";
        }
      }
      setMessage(added > 0 ? `${added} oportunidade(s) adicionada(s) na agenda.` : lastError);
      await loadAgenda();
      router.replace("/agenda" as Route);
    });
  }, [addControl, addManyControls, loadAgenda, router]);

  async function setStatus(item: AgendaItem, status: AgendaStatus) {
    if (status === "DONE") {
      setItems((current) => current.filter((entry) => entry.id !== item.id));
    } else {
      setItems((current) =>
        current.map((entry) => (entry.id === item.id ? { ...entry, status } : entry))
      );
    }
    const res = await fetch("/api/agenda", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status })
    });
    if (res.ok) {
      const label = formatStatus(status);
      if (status === "DONE") toast.success("Concluído e removido da agenda.");
      else if (status === "DISMISSED") toast.info("Oportunidade descartada da agenda.");
      else if (status === "SUSPENDED") toast.warning("Oportunidade suspensa.");
      else toast.success(`Status atualizado para "${label}".`);
    } else {
      toast.error("Falha ao atualizar status. Tente novamente.");
      await loadAgenda();
    }
  }

  async function updateEventDate(item: AgendaItem, newDate: string) {
    const res = await fetch("/api/agenda", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, eventDate: newDate })
    });
    if (!res.ok) {
      toast.error("Falha ao alterar data. Tente novamente.");
      await loadAgenda();
    }
  }

  async function ensureInOpportunities(item: AgendaItem) {
    const response = await fetch("/api/analysis/start", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ editalId: item.opportunityId, reanalyze: false })
    });
    const payload = (await response.json().catch(() => null)) as {
      analysisId?: string | null;
      error?: string;
    } | null;
    if (!response.ok || !payload?.analysisId) {
      throw new Error(payload?.error ?? "Não foi possível enviar para Minhas Licitações.");
    }
    return payload.analysisId;
  }

  async function moveToOpportunities(item: AgendaItem) {
    if (movingToOpportunities[item.id]) return;
    setMovingToOpportunities((current) => ({ ...current, [item.id]: true }));
    try {
      await ensureInOpportunities(item);
      toast.success("Licitação disponível em Minhas Licitações.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível enviar para Minhas Licitações.");
    } finally {
      setMovingToOpportunities((current) => { const next = { ...current }; delete next[item.id]; return next; });
    }
  }

  async function markWon(item: AgendaItem) {
    if (markingWon[item.id]) return;
    setMarkingWon((current) => ({ ...current, [item.id]: true }));
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    try {
      const analysisId = await ensureInOpportunities(item);
      await Promise.all([
        fetch(`/api/opportunities/${analysisId}/pipeline-stage`, {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: "GANHA" })
        }),
        fetch(`/api/opportunities/${analysisId}/feedback`, {
          method: "POST",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ participated: true, result: "GANHOU", reason: "Marcado como ganho pela Agenda." })
        }),
        fetch("/api/agenda", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, status: "DONE" })
        })
      ]);
      toast.success("Ganho registrado e movido para Minhas Licitações.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar ganho.");
      await loadAgenda();
    } finally {
      setMarkingWon((current) => { const next = { ...current }; delete next[item.id]; return next; });
    }
  }

  async function markLost(item: AgendaItem) {
    if (markingLost[item.id]) return;
    setMarkingLost((current) => ({ ...current, [item.id]: true }));
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    try {
      await fetch("/api/agenda", {
        method: "DELETE",
        credentials: "include",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id: item.id })
      });
      toast.info("Licitação removida da agenda.");
    } catch (error) {
      toast.error("Falha ao remover licitação. Tente novamente.");
      await loadAgenda();
    } finally {
      setMarkingLost((current) => { const next = { ...current }; delete next[item.id]; return next; });
    }
  }

  function handleEventClick(info: EventClickArg) {
    setSelectedEvent(info.event.extendedProps as AgendaItem);
  }

  function handleEventChange(info: EventChangeArg) {
    const item = info.event.extendedProps as AgendaItem;
    const newDate = info.event.startStr;
    void updateEventDate(item, newDate);
  }

  function handleDateSelect(selectInfo: DateSelectArg) {
    const dateStr = selectInfo.startStr;
    calendarRef.current?.getApi().unselect();
    router.push(`/radar?addToAgenda=${encodeURIComponent(dateStr)}` as Route);
  }

  function handleExportIcs() {
    const lines: string[] = [
      "BEGIN:VCALENDAR",
      "VERSION:2.0",
      "PRODID:-//LicitaCheck//Agenda//PT-BR",
      "CALSCALE:GREGORIAN",
      "METHOD:PUBLISH"
    ];

    for (const item of items) {
      const start = item.eventDate ? new Date(item.eventDate) : new Date();
      const end = new Date(start.getTime() + 60 * 60 * 1000);
      const fmt = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
      lines.push(
        "BEGIN:VEVENT",
        `DTSTART:${fmt(start)}`,
        `DTEND:${fmt(end)}`,
        `SUMMARY:${item.title}`,
        `DESCRIPTION:${item.agency ?? ""} - ${item.modality ?? ""}${item.estimatedValue ? ` - ${formatCurrencyBRL(item.estimatedValue)}` : ""}`,
        `LOCATION:${item.location ?? ""}`,
        `UID:${item.id}`,
        "END:VEVENT"
      );
    }

    lines.push("END:VCALENDAR");
    const blob = new Blob([lines.join("\r\n")], { type: "text/calendar;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "licitacheck-agenda.ics";
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Agenda exportada com sucesso.");
  }

  const events = useMemo(() => toCalendarEvents(items), [items]);
  const todayCount = items.filter(
    (i) => i.eventDate && new Date(i.eventDate).toDateString() === new Date().toDateString()
  ).length;
  const pendingProposal = items.filter((i) => i.status === "PROPOSAL" || i.status === "ANALYZING").length;

  return (
    <div className="flex flex-col gap-4">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-foreground">Agenda</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            {todayCount > 0
              ? `${todayCount} compromisso(s) hoje · ${pendingProposal} pendente(s)`
              : "Nenhum compromisso hoje"}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9 gap-1.5 rounded-xl text-xs"
            onClick={handleExportIcs}
          >
            <CalendarDays className="h-3.5 w-3.5" />
            Exportar .ics
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-9 gap-1.5 rounded-xl text-xs"
            onClick={() => {
              const webcalUrl = `${window.location.origin}/api/agenda?format=ics`;
              void navigator.clipboard.writeText(webcalUrl);
              toast.success("Link copiado! Cole no Google Agenda em 'Adicionar por URL'.");
            }}
          >
            <ExternalLink className="h-3.5 w-3.5" />
            Copiar link
          </Button>
          <Button
            type="button"
            size="sm"
            className="h-9 gap-1.5 rounded-xl bg-blue-600 text-xs text-white hover:bg-blue-500"
            onClick={() => router.push("/radar" as Route)}
          >
            <Plus className="h-3.5 w-3.5" />
            Adicionar prazo
          </Button>
        </div>
      </header>

      {message ? (
        <div className="rounded-xl border border-blue-200 bg-blue-50 px-4 py-3 text-sm text-blue-700">
          <div className="flex items-center justify-between gap-2">
            <span>{message}</span>
            <button type="button" onClick={() => setMessage(null)} className="shrink-0 rounded-full p-1 hover:bg-blue-100">
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      ) : null}

      <div className="rounded-2xl border border-border bg-background p-4 shadow-sm">
        {loading ? (
          <div className="flex items-center gap-2 px-4 py-12 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando agenda...
          </div>
        ) : (
          <FullCalendar
            ref={calendarRef}
            plugins={[dayGridPlugin, timeGridPlugin, interactionPlugin]}
            initialView="dayGridMonth"
            locale={ptBrLocale}
            headerToolbar={{
              left: "prev,next today",
              center: "title",
              right: "dayGridMonth,timeGridWeek"
            }}
            buttonText={{ today: "Hoje", month: "Mês", week: "Semana" }}
            height="auto"
            events={events}
            editable={true}
            selectable={true}
            selectMirror={true}
            dayMaxEvents={3}
            weekends={true}
            eventClick={handleEventClick}
            eventChange={handleEventChange}
            select={handleDateSelect}
            eventTimeFormat={{
              hour: "2-digit",
              minute: "2-digit",
              meridiem: false,
              hour12: false
            }}
            slotLabelFormat={{
              hour: "2-digit",
              minute: "2-digit",
              meridiem: false,
              hour12: false
            }}
          />
        )}
      </div>

      {selectedEvent ? (
        <>
          <div className="fixed inset-0 z-40 bg-black/50" onClick={() => setSelectedEvent(null)} />
          <div className="fixed inset-x-4 bottom-4 z-50 mx-auto max-w-lg rounded-2xl border border-border bg-background p-5 shadow-2xl sm:inset-x-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:w-full sm:-translate-x-1/2 sm:-translate-y-1/2 sm:bottom-auto">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <h2 className="text-lg font-semibold text-foreground">{selectedEvent.title}</h2>
                <p className="mt-1 text-xs uppercase tracking-[0.12em] text-muted-foreground">
                  {formatStatus(selectedEvent.status)}
                </p>
                {selectedEvent.agency ? (
                  <p className="mt-1 text-sm text-muted-foreground">{selectedEvent.agency}</p>
                ) : null}
                {selectedEvent.modality ? (
                  <p className="text-xs text-muted-foreground">{selectedEvent.modality}</p>
                ) : null}
                {selectedEvent.estimatedValue ? (
                  <p className="mt-2 text-4xl font-semibold leading-none text-emerald-600">
                    {formatCurrencyBRL(selectedEvent.estimatedValue)}
                  </p>
                ) : null}
                <p className="mt-1 text-xs text-muted-foreground">
                  {formatEstimatedValueSource(selectedEvent.estimatedValueSource)}
                </p>
                <p className="mt-2 text-xs text-muted-foreground">
                  ID PNCP: {selectedEvent.opportunityId}
                </p>
                <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                  <CalendarClock className="h-3.5 w-3.5" />
                  {formatDeadlineType(selectedEvent.deadlineType)}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {new Date(selectedEvent.eventDate).toLocaleDateString("pt-BR", {
                    weekday: "long", day: "numeric", month: "long", year: "numeric", timeZone: "America/Sao_Paulo"
                  })}
                </p>
                {selectedEvent.location ? (
                  <p className="mt-1 flex items-center gap-1.5 text-xs text-muted-foreground">
                    <MapPin className="h-3.5 w-3.5" />
                    {selectedEvent.location}
                  </p>
                ) : null}
              </div>
              <button
                type="button"
                className="rounded-full p-1 text-muted-foreground hover:bg-neutral-100 hover:text-foreground"
                onClick={() => setSelectedEvent(null)}
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 flex flex-col gap-2">
              <div className="flex flex-wrap gap-1.5">
                {(
                  [
                    ["IN_PROGRESS", "Em andamento"],
                    ["ANALYZING", "Analisar"],
                    ["PROPOSAL", "Proposta"],
                    ["WAITING_SESSION", "Sessão"],
                    ["POSTPONED", "Adiar"],
                    ["SUSPENDED", "Suspender"],
                  ] as const
                ).map(([status, label]) => (
                  <Button
                    key={status}
                    type="button"
                    size="sm"
                    variant="ghost"
                    disabled={selectedEvent.status === status}
                    className={cn(
                      "h-8 rounded-lg text-xs",
                      selectedEvent.status === status
                        ? "bg-neutral-100 text-foreground"
                        : "text-muted-foreground hover:bg-neutral-100 hover:text-foreground"
                    )}
                    onClick={() => { void setStatus(selectedEvent, status); setSelectedEvent(null); }}
                  >
                    {label}
                  </Button>
                ))}
              </div>

              <hr className="border-border" />

              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-9 w-full justify-start gap-2 rounded-xl text-xs"
                  disabled={Boolean(movingToOpportunities[selectedEvent.id])}
                  onClick={() => { void moveToOpportunities(selectedEvent); setSelectedEvent(null); }}
                >
                  <FileSearch className="h-3.5 w-3.5" />
                  {movingToOpportunities[selectedEvent.id] ? "Enviando..." : "Mover para Minhas Licitações"}
                </Button>

                {selectedEvent.radarUrl ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 w-full justify-start gap-2 rounded-xl text-xs"
                    onClick={() => window.open(selectedEvent.radarUrl!, "_blank", "noopener,noreferrer")}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir no Radar
                  </Button>
                ) : null}

                {selectedEvent.officialUrl ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    className="h-9 w-full justify-start gap-2 rounded-xl text-xs sm:col-span-2"
                    onClick={() => window.open(selectedEvent.officialUrl!, "_blank", "noopener,noreferrer")}
                  >
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir portal oficial
                  </Button>
                ) : null}
              </div>

              <div className="flex gap-2">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1 h-9 justify-center gap-1.5 rounded-xl border-emerald-200 bg-emerald-50 text-xs text-emerald-700 hover:bg-emerald-100"
                  disabled={Boolean(markingWon[selectedEvent.id])}
                  onClick={() => { void markWon(selectedEvent); setSelectedEvent(null); }}
                >
                  <Trophy className="h-3.5 w-3.5" />
                  {markingWon[selectedEvent.id] ? "..." : "Vencemos"}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="flex-1 h-9 justify-center gap-1.5 rounded-xl border-red-200 bg-red-50 text-xs text-red-700 hover:bg-red-100"
                  disabled={Boolean(markingLost[selectedEvent.id])}
                  onClick={() => { void markLost(selectedEvent); setSelectedEvent(null); }}
                >
                  <ThumbsDown className="h-3.5 w-3.5" />
                  {markingLost[selectedEvent.id] ? "..." : "Perdemos"}
                </Button>
              </div>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-8 w-full justify-center gap-1.5 rounded-xl text-xs text-muted-foreground hover:text-foreground"
                onClick={() => { void setStatus(selectedEvent, "DONE"); setSelectedEvent(null); }}
              >
                <Check className="h-3.5 w-3.5" />
                Concluir sem resultado
              </Button>
            </div>
          </div>
        </>
      ) : null}
    </div>
  );
}
