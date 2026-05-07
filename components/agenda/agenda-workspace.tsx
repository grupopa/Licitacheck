"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import { CalendarDays, Check, ExternalLink, Loader2, Plus, X, Clock, PauseCircle } from "lucide-react";

import { Button } from "@/components/ui/button";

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
  radarUrl: string | null;
  officialUrl: string | null;
};

type AgendaView = "today" | "week" | "two_weeks" | "month" | "all";

const weekDays = ["Segunda", "Terca", "Quarta", "Quinta", "Sexta"];
const agendaViews: Array<{ key: AgendaView; label: string }> = [
  { key: "today", label: "Hoje" },
  { key: "week", label: "Semana" },
  { key: "two_weeks", label: "2 semanas" },
  { key: "month", label: "Mês" },
  { key: "all", label: "Todos" }
];

export function AgendaWorkspace() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const [items, setItems] = useState<AgendaItem[]>([]);
  const [agendaView, setAgendaView] = useState<AgendaView>("week");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const addControl = searchParams.get("add")?.trim();
  const addManyParam = searchParams.get("addMany") ?? "";
  const addManyControls = useMemo(
    () => addManyParam.split(",").map((item) => item.trim()).filter(Boolean),
    [addManyParam]
  );
  const agendaWindow = useMemo(() => buildAgendaWindow(agendaView), [agendaView]);

  const loadAgenda = useCallback(async () => {
    const params = new URLSearchParams({
      start: agendaWindow.start.toISOString(),
      end: agendaWindow.end.toISOString()
    });
    const response = await fetch(`/api/agenda?${params.toString()}`, {
      credentials: "include",
      cache: "no-store"
    });
    const payload = (await response.json().catch(() => null)) as { items?: AgendaItem[]; error?: string } | null;
    if (!response.ok) {
      setMessage(payload?.error ?? "Falha ao carregar agenda.");
      return;
    }
    setItems(payload?.items ?? []);
  }, [agendaWindow.end, agendaWindow.start]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadAgenda();
  }, [loadAgenda]);

  useEffect(() => {
    if (!addControl && addManyControls.length === 0) {
      return;
    }

    startTransition(async () => {
      const controls = addControl ? [addControl] : addManyControls;
      let added = 0;
      let lastError = "";
      for (const opportunityId of controls.slice(0, 30)) {
        const response = await fetch("/api/agenda", {
          method: "POST",
          credentials: "include",
          headers: {
            "Content-Type": "application/json"
          },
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

  const grouped = useMemo(() => {
    const map = new Map<string, AgendaItem[]>();
    for (const item of items) {
      const dateKey = getDateKey(item.eventDate);
      map.set(dateKey, [...(map.get(dateKey) ?? []), item]);
    }
    return map;
  }, [items]);

  const boardColumns = useMemo(() => {
    if (agendaView === "today") {
      return [
        {
          key: getDateKey(agendaWindow.start.toISOString()),
          label: "Hoje"
        }
      ];
    }

    return weekDays.map((label, index) => {
      const date = addDays(agendaWindow.start, index);
      return {
        key: getDateKey(date.toISOString()),
        label
      };
    });
  }, [agendaView, agendaWindow.start]);

  const timelineGroups = useMemo(() => {
    return Array.from(grouped.entries()).map(([key, groupItems]) => ({
      key,
      label: formatDateLabel(groupItems[0]?.eventDate ?? key),
      items: groupItems
    }));
  }, [grouped]);

  const isBoardView = agendaView === "today" || agendaView === "week";

  async function setStatus(item: AgendaItem, status: AgendaStatus) {
    setItems((current) =>
      current.map((entry) => (entry.id === item.id ? { ...entry, status } : entry))
    );
    await fetch("/api/agenda", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status })
    });
  }

  async function postponeItem(item: AgendaItem, newDate: Date) {
    const eventDate = newDate.toISOString();
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    await fetch("/api/agenda", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status: "POSTPONED", eventDate })
    });
    await loadAgenda();
  }

  async function removeItem(item: AgendaItem) {
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    await fetch("/api/agenda", {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id })
    });
  }

  return (
    <main className="space-y-5">
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Agenda operacional</p>
            <h1 className="mt-2 text-2xl font-semibold text-foreground">{formatAgendaTitle(agendaView)}</h1>
          </div>
          <Button type="button" variant="outline" className="gap-2" onClick={() => router.push("/radar")}>
            <Plus className="h-4 w-4" />
            Buscar no Radar
          </Button>
        </div>
        {message ? (
          <div className="mt-4 rounded-xl border border-border bg-muted px-3 py-2 text-sm text-foreground">
            {isPending ? <Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> : null}
            {message}
          </div>
        ) : null}
        <div className="mt-4 flex flex-wrap gap-2">
          {agendaViews.map((view) => (
            <button
              key={view.key}
              type="button"
              className={`rounded-full border px-3 py-1.5 text-sm font-medium transition ${
                agendaView === view.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              }`}
              onClick={() => setAgendaView(view.key)}
            >
              {view.label}
            </button>
          ))}
        </div>
      </section>

      {isBoardView ? (
        <section className={`grid gap-3 ${agendaView === "today" ? "xl:grid-cols-1" : "xl:grid-cols-5"}`}>
          {boardColumns.map((column) => {
            const dayItems = grouped.get(column.key) ?? [];
            return (
              <div key={column.key} className="min-h-[260px] rounded-2xl border border-border bg-card p-3">
                <div className="flex items-center gap-2 border-b border-border pb-3">
                  <CalendarDays className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-semibold text-foreground">{column.label}</h2>
                  <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {dayItems.length}
                  </span>
                </div>
                <div className="mt-3 space-y-2">
                  {dayItems.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                      Sem itens.
                    </p>
                  ) : (
                    dayItems.map((item) => (
                      <AgendaItemCard
                        key={item.id}
                        item={item}
                        onSetStatus={setStatus}
                        onPostpone={postponeItem}
                        onRemove={removeItem}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <section className="space-y-3">
          {timelineGroups.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-border bg-card px-4 py-10 text-center text-sm text-muted-foreground">
              Sem itens.
            </div>
          ) : (
            timelineGroups.map((group) => (
              <div key={group.key} className="rounded-2xl border border-border bg-card p-3">
                <div className="flex items-center gap-2 border-b border-border pb-3">
                  <CalendarDays className="h-4 w-4 text-primary" />
                  <h2 className="text-sm font-semibold text-foreground">{group.label}</h2>
                  <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {group.items.length}
                  </span>
                </div>
                <div className="mt-3 grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
                  {group.items.map((item) => (
                    <AgendaItemCard
                      key={item.id}
                      item={item}
                      onSetStatus={setStatus}
                      onPostpone={postponeItem}
                      onRemove={removeItem}
                    />
                  ))}
                </div>
              </div>
            ))
          )}
        </section>
      )}
    </main>
  );
}

function AgendaItemCard({
  item,
  onSetStatus,
  onPostpone,
  onRemove
}: {
  item: AgendaItem;
  onSetStatus: (item: AgendaItem, status: AgendaStatus) => Promise<void>;
  onPostpone: (item: AgendaItem, newDate: Date) => Promise<void>;
  onRemove: (item: AgendaItem) => Promise<void>;
}) {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [showDatePicker, setShowDatePicker] = useState(false);

  function handlePostponeClick() {
    setShowDatePicker(true);
    // Abre o date picker nativo após o render
    setTimeout(() => dateInputRef.current?.showPicker?.(), 50);
  }

  function handleDateChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    if (!value) return;
    // value é "YYYY-MM-DD" — converter para Date no fuso de SP (03:00 UTC = meia-noite SP)
    const newDate = new Date(`${value}T03:00:00.000Z`);
    setShowDatePicker(false);
    void onPostpone(item, newDate);
  }

  return (
    <article className="relative rounded-xl border border-border bg-background p-3">
      {/* Botão X — remover da agenda */}
      <button
        type="button"
        aria-label="Remover da agenda"
        className="absolute right-2 top-2 flex h-6 w-6 items-center justify-center rounded-full text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
        onClick={() => void onRemove(item)}
      >
        <X className="h-3.5 w-3.5" />
      </button>

      <p className="line-clamp-2 pr-6 text-sm font-semibold text-foreground">{item.title}</p>
      <p className="mt-1 text-xs text-muted-foreground">
        {formatTime(item.eventDate)} · {item.location ?? "Local nao informado"}
      </p>
      <p className="mt-1 line-clamp-1 text-xs text-muted-foreground">{item.agency ?? "Orgao nao informado"}</p>
      <div className="mt-2 flex items-center justify-between gap-2">
        <p className="text-xs font-medium text-primary">{formatCurrency(item.estimatedValue)}</p>
        <span className={`rounded-full px-2 py-0.5 text-[10px] font-semibold ${statusBadgeClass(item.status)}`}>
          {formatStatus(item.status)}
        </span>
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <Button asChild size="sm" variant="outline">
          <a href={item.radarUrl ?? `/radar/detalhe?controle=${encodeURIComponent(item.opportunityId)}`}>
            Abrir
          </a>
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => void onSetStatus(item, "ANALYZING")}>
          Analisar
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => void onSetStatus(item, "PROPOSAL")}>
          Proposta
        </Button>

        {/* Adiado — abre date picker */}
        <div className="relative">
          <Button
            type="button"
            size="sm"
            variant={item.status === "POSTPONED" ? "default" : "outline"}
            className="gap-1"
            onClick={handlePostponeClick}
          >
            <Clock className="h-3.5 w-3.5" />
            Adiado
          </Button>
          {/* Input date nativo oculto, acionado via showPicker() */}
          <input
            ref={dateInputRef}
            type="date"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            min={new Date().toISOString().slice(0, 10)}
            onChange={handleDateChange}
            onBlur={() => setShowDatePicker(false)}
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>

        {/* Suspenso */}
        <Button
          type="button"
          size="sm"
          variant={item.status === "SUSPENDED" ? "default" : "outline"}
          className="gap-1"
          onClick={() => void onSetStatus(item, item.status === "SUSPENDED" ? "PLANNED" : "SUSPENDED")}
        >
          <PauseCircle className="h-3.5 w-3.5" />
          Suspenso
        </Button>

        <Button type="button" size="sm" variant="outline" onClick={() => void onSetStatus(item, "DISMISSED")}>
          Descartar
        </Button>
        <Button
          type="button"
          size="sm"
          variant={item.status === "DONE" ? "default" : "outline"}
          className="gap-1"
          onClick={() => void onSetStatus(item, item.status === "DONE" ? "PLANNED" : "DONE")}
        >
          <Check className="h-3.5 w-3.5" />
          {item.status === "DONE" ? "Feito" : "Concluir"}
        </Button>
        {item.officialUrl ? (
          <Button asChild size="sm" variant="outline">
            <a href={item.officialUrl} target="_blank" rel="noreferrer" aria-label="Abrir portal">
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        ) : null}
      </div>
    </article>
  );
}

function statusBadgeClass(status: AgendaStatus) {
  switch (status) {
    case "DONE": return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";
    case "POSTPONED": return "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400";
    case "SUSPENDED": return "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400";
    case "DISMISSED": return "bg-muted text-muted-foreground";
    case "PROPOSAL": return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400";
    case "ANALYZING": return "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400";
    default: return "bg-muted text-muted-foreground";
  }
}

function formatStatus(status: AgendaStatus) {
  const labels: Record<AgendaStatus, string> = {
    PLANNED: "Novo",
    IN_PROGRESS: "Em andamento",
    ANALYZING: "Em analise",
    PROPOSAL: "Proposta",
    WAITING_SESSION: "Sessao",
    DONE: "Feito",
    DISMISSED: "Descartado",
    POSTPONED: "Adiado",
    SUSPENDED: "Suspenso"
  };
  return labels[status];
}

function getWeekday(value: string) {
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Sao_Paulo",
    weekday: "short"
  }).format(new Date(value));
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(label) + 1;
}

function buildAgendaWindow(view: AgendaView) {
  const today = getSaoPauloDayStart(new Date());
  if (view === "today") {
    return {
      start: today,
      end: addDays(today, 1)
    };
  }

  if (view === "week") {
    const weekday = getWeekday(today.toISOString()) || 1;
    const monday = addDays(today, -(weekday - 1));
    return {
      start: monday,
      end: addDays(monday, 7)
    };
  }

  if (view === "two_weeks") {
    return {
      start: today,
      end: addDays(today, 14)
    };
  }

  if (view === "month") {
    return {
      start: today,
      end: addDays(today, 31)
    };
  }

  return {
    start: today,
    end: addDays(today, 365)
  };
}

function getSaoPauloDayStart(date: Date) {
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
  return new Date(`${key}T03:00:00.000Z`);
}

function getDateKey(value: string) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Sao_Paulo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(new Date(value));
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function formatAgendaTitle(view: AgendaView) {
  const labels: Record<AgendaView, string> = {
    today: "Licitações de hoje",
    week: "Licitações da semana",
    two_weeks: "Próximas 2 semanas",
    month: "Próximos 30 dias",
    all: "Agenda futura"
  };
  return labels[view];
}

function formatDateLabel(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    weekday: "long",
    day: "2-digit",
    month: "2-digit"
  }).format(new Date(value));
}

function formatTime(value: string) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: "America/Sao_Paulo",
    hour: "2-digit",
    minute: "2-digit"
  }).format(new Date(value));
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Valor nao informado";
  }
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0
  }).format(value);
}
