"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import type { Route } from "next";
import { useRouter, useSearchParams } from "next/navigation";
import {
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Download,
  ExternalLink,
  FileSearch,
  Loader2,
  MoreHorizontal,
  PauseCircle,
  Plus,
  Clock,
  Sparkles,
  Trophy,
  X
} from "lucide-react";

import { toast } from "sonner";

import { Button } from "@/components/ui/button";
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
  radarUrl: string | null;
  officialUrl: string | null;
};

type AgendaView = "today" | "week" | "two_weeks" | "month" | "all";

const weekDays = ["Segunda", "Terça", "Quarta", "Quinta", "Sexta", "Sábado", "Domingo"];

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
  const [loading, setLoading] = useState(true);
  const [agendaView, setAgendaView] = useState<AgendaView>("week");
  const [weekOffset, setWeekOffset] = useState(0);
  const [message, setMessage] = useState<string | null>(null);
  const [movingToOpportunities, setMovingToOpportunities] = useState<Record<string, true>>({});
  const [markingWon, setMarkingWon] = useState<Record<string, true>>({});
  const [isPending, startTransition] = useTransition();
  const addControl = searchParams.get("add")?.trim();
  const addManyParam = searchParams.get("addMany") ?? "";
  const addManyControls = useMemo(
    () => addManyParam.split(",").map((item) => item.trim()).filter(Boolean),
    [addManyParam]
  );
  const agendaWindow = useMemo(
    () => buildAgendaWindow(agendaView, weekOffset),
    [agendaView, weekOffset]
  );

  const loadAgenda = useCallback(async () => {
    setLoading(true);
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
    } else {
      setItems(payload?.items ?? []);
    }
    setLoading(false);
  }, [agendaWindow.end, agendaWindow.start]);

  useEffect(() => {
    const timeoutId = window.setTimeout(() => {
      void loadAgenda();
    }, 0);

    return () => window.clearTimeout(timeoutId);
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

  const grouped = useMemo(() => {
    const map = new Map<string, AgendaItem[]>();
    for (const item of items) {
      const dateKey = getDateKey(item.eventDate);
      map.set(dateKey, [...(map.get(dateKey) ?? []), item]);
    }
    return map;
  }, [items]);

  const boardColumns = useMemo(() => {
    const fmt = (d: Date) => new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo", day: "2-digit", month: "2-digit"
    }).format(d);
    if (agendaView === "today") {
      return [{ key: getDateKey(agendaWindow.start.toISOString()), label: "Hoje", dateLabel: fmt(agendaWindow.start) }];
    }
    return weekDays.map((label, index) => {
      const date = addDays(agendaWindow.start, index);
      return { key: getDateKey(date.toISOString()), label, dateLabel: fmt(date) };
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

  // Contadores para o resumo
  const todayKey = getDateKey(new Date().toISOString());
  const todayCount = grouped.get(todayKey)?.length ?? 0;
  const pendingProposal = items.filter((i) => i.status === "PROPOSAL" || i.status === "ANALYZING").length;
  const doneCount = items.filter((i) => i.status === "DONE").length;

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

  async function ensureInOpportunities(item: AgendaItem) {
    const response = await fetch("/api/analysis/start", {
      method: "POST",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        editalId: item.opportunityId,
        reanalyze: false
      })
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
      setMovingToOpportunities((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
    }
  }

  async function markWon(item: AgendaItem) {
    if (markingWon[item.id]) return;
    setMarkingWon((current) => ({ ...current, [item.id]: true }));
    setItems((current) => current.filter((entry) => entry.id !== item.id));

    try {
      const analysisId = await ensureInOpportunities(item);
      const [stageResponse, feedbackResponse, agendaResponse] = await Promise.all([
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
          body: JSON.stringify({
            participated: true,
            result: "GANHOU",
            reason: "Marcado como ganho pela Agenda."
          })
        }),
        fetch("/api/agenda", {
          method: "PATCH",
          credentials: "include",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ id: item.id, status: "DONE" })
        })
      ]);

      if (!stageResponse.ok) {
        const payload = (await stageResponse.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error ?? "Licitação importada, mas não foi possível marcar como ganha.");
      }
      if (!feedbackResponse.ok) {
        const payload = (await feedbackResponse.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error ?? "Licitação importada, mas não foi possível registrar o resultado.");
      }
      if (!agendaResponse.ok) {
        const payload = (await agendaResponse.json().catch(() => null)) as { error?: string } | null;
        throw new Error(payload?.error ?? "Ganho registrado, mas não foi possível remover da agenda.");
      }

      toast.success("Ganho registrado e movido para Minhas Licitações.");
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Não foi possível registrar ganho.");
      await loadAgenda();
    } finally {
      setMarkingWon((current) => {
        const next = { ...current };
        delete next[item.id];
        return next;
      });
    }
  }

  async function postponeItem(item: AgendaItem, newDate: Date) {
    const eventDate = newDate.toISOString();
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    const res = await fetch("/api/agenda", {
      method: "PATCH",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id, status: "POSTPONED", eventDate })
    });
    if (res.ok) {
      const dateLabel = new Intl.DateTimeFormat("pt-BR", {
        timeZone: "America/Sao_Paulo",
        day: "2-digit",
        month: "2-digit"
      }).format(newDate);
      toast.success(`Adiado para ${dateLabel}.`);
    } else {
      toast.error("Falha ao adiar. Tente novamente.");
    }
    await loadAgenda();
  }

  async function removeItem(item: AgendaItem) {
    setItems((current) => current.filter((entry) => entry.id !== item.id));
    const res = await fetch("/api/agenda", {
      method: "DELETE",
      credentials: "include",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: item.id })
    });
    if (res.ok) {
      toast.success("Removido da agenda.");
    } else {
      toast.error("Falha ao remover. Tente novamente.");
      await loadAgenda();
    }
  }

  const canNavigate = agendaView === "week" || agendaView === "today";

  return (
    <main className="space-y-5">
      {/* Cabeçalho */}
      <section className="rounded-2xl border border-border bg-card p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Agenda de prazos e ações</p>
            <h1 className="mt-2 text-2xl font-semibold text-foreground">
              {formatAgendaTitle(agendaView, agendaWindow)}
            </h1>
          </div>
          <div className="flex items-center gap-2">
            {canNavigate && (
              <>
                <button
                  type="button"
                  aria-label="Período anterior"
                  onClick={() => setWeekOffset((o) => o - 1)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground transition hover:text-foreground"
                >
                  <ChevronLeft className="h-4 w-4" />
                </button>
                {weekOffset !== 0 && (
                  <button
                    type="button"
                    onClick={() => setWeekOffset(0)}
                    className="rounded-full border border-border bg-background px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:text-foreground"
                  >
                    Hoje
                  </button>
                )}
                <button
                  type="button"
                  aria-label="Próximo período"
                  onClick={() => setWeekOffset((o) => o + 1)}
                  className="inline-flex h-9 w-9 items-center justify-center rounded-xl border border-border bg-background text-muted-foreground transition hover:text-foreground"
                >
                  <ChevronRight className="h-4 w-4" />
                </button>
              </>
            )}
            {!loading && items.length > 0 && (
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="gap-2"
                onClick={() => downloadAgendaCsv(items)}
                title="Exportar agenda como CSV"
              >
                <Download className="h-4 w-4" />
                <span className="hidden sm:inline">CSV</span>
              </Button>
            )}
            <Button type="button" variant="outline" className="gap-2" onClick={() => router.push("/radar")}>
              <Plus className="h-4 w-4" />
              Buscar no Radar
            </Button>
          </div>
        </div>

        {message ? (
          <div className="mt-4 rounded-xl border border-border bg-muted px-3 py-2 text-sm text-foreground">
            {isPending ? <Loader2 className="mr-2 inline h-4 w-4 animate-spin" /> : null}
            {message}
          </div>
        ) : null}

        {/* Filtros de view */}
        <div className="mt-4 flex flex-wrap gap-2">
          {agendaViews.map((view) => (
            <button
              key={view.key}
              type="button"
              className={cn(
                "inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-sm font-medium transition",
                agendaView === view.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border bg-background text-muted-foreground hover:text-foreground"
              )}
              onClick={() => {
                setAgendaView(view.key);
                setWeekOffset(0);
              }}
            >
              {view.label}
              {agendaView === view.key && !loading && items.length > 0 && (
                <span className="rounded-full bg-white/20 px-1.5 py-0 text-xs tabular-nums">
                  {items.length}
                </span>
              )}
            </button>
          ))}
        </div>

        {/* Resumo de contadores */}
        {!loading && items.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-3 border-t border-border pt-4">
            <SummaryPill label="Total no período" value={items.length} />
            {todayCount > 0 && <SummaryPill label="Hoje" value={todayCount} tone="warning" />}
            {pendingProposal > 0 && <SummaryPill label="Em proposta / análise" value={pendingProposal} tone="info" />}
            {doneCount > 0 && <SummaryPill label="Concluídas" value={doneCount} tone="success" />}
          </div>
        )}
      </section>

      {/* Loading skeleton */}
      {loading ? (
        <AgendaSkeleton isBoardView={isBoardView} columns={boardColumns.length} />
      ) : isBoardView ? (
        (() => {
          // Ocultar sábado/domingo quando ambos estiverem vazios na view semanal
          const visibleColumns = agendaView === "week"
            ? boardColumns.filter((col, idx) => {
                if (idx < 5) return true; // seg–sex sempre visíveis
                return (grouped.get(col.key) ?? []).length > 0;
              })
            : boardColumns;
          const colCount = visibleColumns.length;
          const gridClass =
            agendaView === "today"
              ? "xl:grid-cols-1"
              : colCount <= 5
                ? "grid-cols-2 md:grid-cols-3 lg:grid-cols-5"
                : colCount === 6
                  ? "grid-cols-2 md:grid-cols-3 lg:grid-cols-6"
                  : "grid-cols-2 md:grid-cols-4 xl:grid-cols-7";

          return (
            <section className={cn("grid gap-3", gridClass)}>
              {visibleColumns.map((column) => {
                const dayItems = grouped.get(column.key) ?? [];
                const isToday = column.key === todayKey;
                return (
                  <div
                    key={column.key}
                    className={cn(
                      "min-h-[260px] rounded-2xl border bg-card p-3",
                      isToday ? "border-primary/40 bg-primary/[0.03]" : "border-border"
                    )}
                  >
                <div className="flex items-center gap-2 border-b border-border pb-3">
                  <CalendarDays className={cn("h-4 w-4 shrink-0", isToday ? "text-primary" : "text-muted-foreground")} />
                  <div className="min-w-0">
                    <h2 className={cn("text-sm font-semibold leading-4", isToday ? "text-primary" : "text-foreground")}>
                      {column.label}
                    </h2>
                    {"dateLabel" in column && column.dateLabel && (
                      <p className="text-[10px] text-muted-foreground">{column.dateLabel}</p>
                    )}
                  </div>
                  <span className="ml-auto rounded-full bg-muted px-2 py-0.5 text-xs text-muted-foreground">
                    {dayItems.length}
                  </span>
                </div>
                <div className="mt-3 space-y-2">
                  {dayItems.length === 0 ? (
                    <p className="rounded-xl border border-dashed border-border px-3 py-6 text-center text-xs text-muted-foreground">
                      Nenhum prazo ou tarefa
                    </p>
                  ) : (
                    dayItems.map((item) => (
                      <AgendaItemCard
                        key={item.id}
                        item={item}
                        onSetStatus={setStatus}
                        onPostpone={postponeItem}
                        onRemove={removeItem}
                        onMoveToOpportunities={moveToOpportunities}
                        onMarkWon={markWon}
                        movingToOpportunities={Boolean(movingToOpportunities[item.id])}
                        markingWon={Boolean(markingWon[item.id])}
                      />
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </section>
          );
        })()
      ) : (
        <section className="space-y-3">
          {timelineGroups.length === 0 ? (
            <EmptyAgenda onGoToRadar={() => router.push("/radar")} />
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
                      onMoveToOpportunities={moveToOpportunities}
                      onMarkWon={markWon}
                      movingToOpportunities={Boolean(movingToOpportunities[item.id])}
                      markingWon={Boolean(markingWon[item.id])}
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

// ---------------------------------------------------------------------------
// SummaryPill
// ---------------------------------------------------------------------------

function SummaryPill({
  label,
  value,
  tone = "neutral"
}: {
  label: string;
  value: number;
  tone?: "neutral" | "warning" | "info" | "success";
}) {
  const cls =
    tone === "warning"
      ? "border-amber-400/20 bg-amber-400/[0.08] text-amber-300"
      : tone === "info"
        ? "border-blue-400/20 bg-blue-400/[0.08] text-blue-300"
        : tone === "success"
          ? "border-emerald-400/20 bg-emerald-400/[0.08] text-emerald-300"
          : "border-border bg-muted text-muted-foreground";

  return (
    <span className={cn("inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium", cls)}>
      <span className="text-sm font-bold">{value}</span>
      {label}
    </span>
  );
}

// ---------------------------------------------------------------------------
// EmptyAgenda
// ---------------------------------------------------------------------------

function EmptyAgenda({ onGoToRadar }: { onGoToRadar: () => void }) {
  return (
    <div className="flex flex-col items-center gap-4 rounded-2xl border border-dashed border-border bg-card px-6 py-14 text-center">
      <span className="inline-flex h-12 w-12 items-center justify-center rounded-2xl border border-border bg-muted text-muted-foreground">
        <FileSearch className="h-6 w-6" />
      </span>
      <div>
        <p className="text-sm font-semibold text-foreground">Nenhum prazo ou tarefa neste período</p>
        <p className="mt-1 text-xs text-muted-foreground">
          Adicione sessões, propostas, documentos e acompanhamentos a partir do Radar ou de Minhas Licitações.
        </p>
      </div>
      <Button type="button" variant="outline" className="gap-2" onClick={onGoToRadar}>
        <Plus className="h-4 w-4" />
        Buscar no Radar
      </Button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// AgendaSkeleton
// ---------------------------------------------------------------------------

function AgendaSkeleton({ isBoardView, columns }: { isBoardView: boolean; columns: number }) {
  if (isBoardView) {
    return (
      <section
        className={cn(
          "grid gap-3",
          columns === 1 ? "xl:grid-cols-1" : "grid-cols-2 md:grid-cols-4 xl:grid-cols-7"
        )}
      >
        {Array.from({ length: columns }).map((_, i) => (
          <div key={i} className="min-h-[260px] rounded-2xl border border-border bg-card p-3">
            <div className="flex items-center gap-2 border-b border-border pb-3">
              <div className="h-4 w-4 animate-pulse rounded bg-muted" />
              <div className="h-3 w-16 animate-pulse rounded bg-muted" />
            </div>
            <div className="mt-3 space-y-2">
              {Array.from({ length: 2 }).map((__, j) => (
                <div key={j} className="rounded-xl border border-border bg-background p-3 space-y-2">
                  <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                  <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </section>
    );
  }

  return (
    <section className="space-y-3">
      {Array.from({ length: 3 }).map((_, i) => (
        <div key={i} className="rounded-2xl border border-border bg-card p-3">
          <div className="flex items-center gap-2 border-b border-border pb-3">
            <div className="h-4 w-4 animate-pulse rounded bg-muted" />
            <div className="h-3 w-32 animate-pulse rounded bg-muted" />
          </div>
          <div className="mt-3 grid gap-2 lg:grid-cols-2 xl:grid-cols-3">
            {Array.from({ length: 3 }).map((__, j) => (
              <div key={j} className="rounded-xl border border-border bg-background p-3 space-y-2">
                <div className="h-3 w-3/4 animate-pulse rounded bg-muted" />
                <div className="h-3 w-1/2 animate-pulse rounded bg-muted" />
                <div className="h-3 w-2/3 animate-pulse rounded bg-muted" />
              </div>
            ))}
          </div>
        </div>
      ))}
    </section>
  );
}

// ---------------------------------------------------------------------------
// AgendaItemCard
// ---------------------------------------------------------------------------

type QuickOpinionState =
  | { status: "idle" }
  | { status: "loading" }
  | { status: "done"; verdict: string; reasoning: string }
  | { status: "error"; message: string };

function AgendaItemCard({
  item,
  onSetStatus,
  onPostpone,
  onRemove,
  onMoveToOpportunities,
  onMarkWon,
  movingToOpportunities,
  markingWon
}: {
  item: AgendaItem;
  onSetStatus: (item: AgendaItem, status: AgendaStatus) => Promise<void>;
  onPostpone: (item: AgendaItem, newDate: Date) => Promise<void>;
  onRemove: (item: AgendaItem) => Promise<void>;
  onMoveToOpportunities: (item: AgendaItem) => Promise<void>;
  onMarkWon: (item: AgendaItem) => Promise<void>;
  movingToOpportunities: boolean;
  markingWon: boolean;
}) {
  const dateInputRef = useRef<HTMLInputElement>(null);
  const [overflowOpen, setOverflowOpen] = useState(false);
  const [opinion, setOpinion] = useState<QuickOpinionState>({ status: "idle" });
  const urgency = resolveCardUrgency(item.eventDate);

  function handlePostponeClick() {
    setTimeout(() => dateInputRef.current?.showPicker?.(), 50);
  }

  function handleDateChange(e: React.ChangeEvent<HTMLInputElement>) {
    const value = e.target.value;
    if (!value) return;
    const newDate = new Date(`${value}T03:00:00.000Z`);
    void onPostpone(item, newDate);
  }

  async function handleAnalyze() {
    if (opinion.status === "loading") return;
    if (opinion.status === "done") {
      setOpinion({ status: "idle" });
      return;
    }
    setOpinion({ status: "loading" });
    try {
      const res = await fetch("/api/agenda/quick-opinion", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: item.title,
          agency: item.agency,
          modality: item.modality,
          estimatedValue: item.estimatedValue,
          location: item.location
        })
      });
      const data = await res.json() as { verdict?: string; reasoning?: string; error?: string };
      if (!res.ok || data.error) {
        setOpinion({ status: "error", message: data.error ?? "Não foi possível obter opinião." });
        return;
      }
      setOpinion({ status: "done", verdict: data.verdict ?? "", reasoning: data.reasoning ?? "" });
    } catch {
      setOpinion({ status: "error", message: "Falha de comunicação com a IA." });
    }
  }

  const isDone = item.status === "DONE";
  const isSuspended = item.status === "SUSPENDED";
  const isPostponed = item.status === "POSTPONED";
  const isDismissed = item.status === "DISMISSED";
  const isInactive = isDone || isSuspended || isDismissed;
  const eventType = resolveAgendaEventType(item);

  return (
    <article
      className={cn(
        "animate-slide-up relative overflow-hidden rounded-xl border bg-background pl-3.5 pr-3 pt-3 pb-3 transition-opacity",
        isInactive ? "opacity-55" : "opacity-100",
        // borda direita normal
        isDone
          ? "border-emerald-400/25"
          : isSuspended
            ? "border-rose-400/25"
            : "border-border"
      )}
    >
      {/* Borda esquerda de urgência */}
      <span
        className={cn(
          "absolute left-0 top-0 h-full w-1 rounded-l-xl",
          isDone
            ? "bg-emerald-500/40"
            : isSuspended || isDismissed
              ? "bg-rose-500/30"
              : urgency === "critical"
                ? "bg-rose-500"
                : urgency === "soon"
                  ? "bg-amber-400"
                  : "bg-emerald-500/50"
        )}
      />

      {/* Remover */}
      <button
        type="button"
        aria-label="Remover da agenda"
        className="absolute right-2 top-2 flex h-7 w-7 items-center justify-center rounded-full text-muted-foreground transition hover:bg-destructive/10 hover:text-destructive"
        onClick={() => void onRemove(item)}
      >
        <X className="h-3.5 w-3.5" />
      </button>

      {/* Badge de urgência (só quando ativo e próximo) */}
      {!isInactive && urgency === "critical" && (
        <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-rose-500/15 px-2 py-0.5 text-[10px] font-semibold text-rose-400">
          <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-rose-400" />
          Hoje
        </span>
      )}
      {!isInactive && urgency === "soon" && (
        <span className="mb-1.5 inline-flex items-center gap-1 rounded-full bg-amber-400/10 px-2 py-0.5 text-[10px] font-semibold text-amber-400">
          Esta semana
        </span>
      )}

      <span className="mb-1.5 inline-flex items-center gap-1 rounded-full border border-border bg-muted px-2 py-0.5 text-[10px] font-semibold text-muted-foreground">
        {eventType}
      </span>

      {/* Título */}
      <p className="line-clamp-2 pr-6 text-sm font-semibold leading-5 text-foreground">{item.title}</p>

      {/* Meta */}
      <p className="mt-1 flex flex-wrap items-baseline gap-x-1 text-xs text-muted-foreground">
        <span>{formatTime(item.eventDate)}</span>
        {!isInactive && (
          <span className={cn("font-medium", countdownColor(item.eventDate))}>
            · {formatCountdown(item.eventDate)}
          </span>
        )}
        {item.location ? <span>· {item.location}</span> : null}
      </p>
      {item.agency ? (
        <p className="mt-0.5 line-clamp-1 text-xs text-muted-foreground">{item.agency}</p>
      ) : null}

      {/* Valor em destaque + badge de status */}
      <div className="mt-2.5 flex items-center justify-between gap-2">
        <p className={cn(
          "text-sm font-bold",
          item.estimatedValue ? "text-foreground" : "text-muted-foreground"
        )}>
          {formatCurrency(item.estimatedValue)}
        </p>
        <span className={cn("rounded-full px-2 py-0.5 text-[10px] font-semibold", statusBadgeClass(item.status))}>
          {formatStatus(item.status)}
        </span>
      </div>

      {/* Ações primárias */}
      <div className="mt-3 flex gap-2">
        <Button asChild size="sm" variant="outline" className="flex-1 h-9">
          <a href={item.radarUrl ?? `/radar/detalhe?controle=${encodeURIComponent(item.opportunityId)}`}>
            Abrir licitação
          </a>
        </Button>
        <Button
          type="button"
          size="sm"
          className={cn(
            "flex-1 h-9 gap-1",
            isDone
              ? "bg-emerald-600 text-white hover:bg-emerald-500"
              : "bg-primary text-primary-foreground hover:bg-primary/90"
          )}
          onClick={() => void onSetStatus(item, isDone ? "PLANNED" : "DONE")}
        >
          <Check className="h-3.5 w-3.5" />
          {isDone ? "Reabrir" : "Concluir"}
        </Button>
        {item.officialUrl ? (
          <Button asChild size="sm" variant="outline" className="h-9 px-2.5">
            <a href={item.officialUrl} target="_blank" rel="noreferrer" aria-label="Abrir portal oficial">
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          </Button>
        ) : null}
      </div>

      {/* Ações secundárias — apenas as mais usadas visíveis, resto no overflow */}
      <div className="mt-2 flex items-center gap-1.5">
        <SecondaryAction
          label={markingWon ? "Registrando..." : "Ganhei"}
          active
          icon={markingWon ? <Loader2 className="h-3 w-3 animate-spin" /> : <Trophy className="h-3 w-3" />}
          onClick={() => void onMarkWon(item)}
        />
        <SecondaryAction
          label={opinion.status === "loading" ? "Analisando..." : opinion.status === "done" ? "Ver análise" : "Analisar"}
          active={opinion.status === "done"}
          icon={opinion.status === "loading" ? <Loader2 className="h-3 w-3 animate-spin" /> : <Sparkles className="h-3 w-3" />}
          onClick={() => void handleAnalyze()}
        />
        <div className="relative">
          <SecondaryAction
            label="Adiar"
            active={isPostponed}
            icon={<Clock className="h-3 w-3" />}
            onClick={handlePostponeClick}
          />
          <input
            ref={dateInputRef}
            type="date"
            className="pointer-events-none absolute inset-0 h-full w-full opacity-0"
            min={new Date().toISOString().slice(0, 10)}
            onChange={handleDateChange}
            tabIndex={-1}
            aria-hidden="true"
          />
        </div>

        {/* Overflow — ações menos frequentes */}
        <div className="relative ml-auto">
          <button
            type="button"
            onClick={() => setOverflowOpen((v) => !v)}
            className="inline-flex h-9 w-9 items-center justify-center rounded-full border border-border bg-background text-muted-foreground transition hover:text-foreground"
            aria-label="Mais ações"
          >
            <MoreHorizontal className="h-3.5 w-3.5" />
          </button>
          {overflowOpen && (
            <div className="absolute right-0 top-10 z-20 min-w-[160px] rounded-xl border border-border bg-background py-1 shadow-lg">
              <OverflowItem
                label={movingToOpportunities ? "Enviando..." : "Minhas Licitações"}
                icon={movingToOpportunities ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <FileSearch className="h-3.5 w-3.5" />}
                onClick={() => { setOverflowOpen(false); void onMoveToOpportunities(item); }}
              />
              <OverflowItem
                label="Proposta"
                active={item.status === "PROPOSAL"}
                onClick={() => { setOverflowOpen(false); void onSetStatus(item, item.status === "PROPOSAL" ? "PLANNED" : "PROPOSAL"); }}
              />
              <OverflowItem
                label="Suspender"
                active={isSuspended}
                icon={<PauseCircle className="h-3.5 w-3.5" />}
                onClick={() => { setOverflowOpen(false); void onSetStatus(item, isSuspended ? "PLANNED" : "SUSPENDED"); }}
              />
              <div className="my-1 border-t border-border" />
              <OverflowItem
                label="Descartar"
                danger
                active={isDismissed}
                onClick={() => { setOverflowOpen(false); void onSetStatus(item, isDismissed ? "PLANNED" : "DISMISSED"); }}
              />
            </div>
          )}
        </div>
      </div>

      {/* Opinião da IA inline */}
      {opinion.status === "done" && (
        <div className="mt-3 rounded-xl border border-primary/20 bg-primary/5 px-3 py-2.5">
          <p className={cn(
            "text-xs font-bold uppercase tracking-wide",
            opinion.verdict === "PARTICIPAR" ? "text-emerald-400" :
            opinion.verdict === "NÃO PARTICIPAR" ? "text-rose-400" :
            "text-amber-400"
          )}>
            {opinion.verdict}
          </p>
          <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{opinion.reasoning}</p>
        </div>
      )}
      {opinion.status === "error" && (
        <p className="mt-2 text-xs text-destructive">{opinion.message}</p>
      )}
    </article>
  );
}

function SecondaryAction({
  label,
  active = false,
  danger = false,
  icon,
  onClick
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "inline-flex min-h-[36px] items-center gap-1.5 rounded-full border px-3 py-1.5 text-[11px] font-medium transition",
        active && danger
          ? "border-rose-400/40 bg-rose-500/15 text-rose-300"
          : active
            ? "border-primary/40 bg-primary/10 text-primary"
            : danger
              ? "border-border bg-background text-muted-foreground hover:border-rose-400/30 hover:text-rose-300"
              : "border-border bg-background text-muted-foreground hover:text-foreground"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

function OverflowItem({
  label,
  active = false,
  danger = false,
  icon,
  onClick
}: {
  label: string;
  active?: boolean;
  danger?: boolean;
  icon?: React.ReactNode;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cn(
        "flex w-full items-center gap-2 px-3 py-2 text-[12px] font-medium transition hover:bg-muted",
        active && danger ? "text-rose-400" :
        active ? "text-primary" :
        danger ? "text-muted-foreground hover:text-rose-400" :
        "text-muted-foreground hover:text-foreground"
      )}
    >
      {icon}
      {label}
    </button>
  );
}

// ---------------------------------------------------------------------------
// Utilitários
// ---------------------------------------------------------------------------

function resolveAgendaEventType(item: AgendaItem) {
  const haystack = `${item.title} ${item.modality ?? ""}`.toLowerCase();

  if (item.status === "PROPOSAL" || haystack.includes("proposta")) {
    return "Prazo final de proposta";
  }

  if (item.status === "WAITING_SESSION" || haystack.includes("sess")) {
    return "Sessão pública";
  }

  if (haystack.includes("impugna")) {
    return "Prazo de impugnação";
  }

  if (haystack.includes("esclare")) {
    return "Prazo de esclarecimento";
  }

  if (haystack.includes("recurso")) {
    return "Prazo de recurso";
  }

  if (haystack.includes("document")) {
    return "Prazo de envio de documentos";
  }

  if (haystack.includes("contrato")) {
    return "Prazo de assinatura de contrato";
  }

  if (haystack.includes("entrega") || haystack.includes("execu")) {
    return "Prazo de entrega/execução";
  }

  return "Prazo operacional";
}

function resolveCardUrgency(eventDate: string): "critical" | "soon" | "ok" {
  const diff = new Date(eventDate).getTime() - Date.now();
  const hours = diff / (1000 * 60 * 60);
  if (hours <= 24) return "critical";
  if (hours <= 7 * 24) return "soon";
  return "ok";
}

function statusBadgeClass(status: AgendaStatus) {
  switch (status) {
    case "DONE": return "bg-emerald-100 text-emerald-700 dark:bg-emerald-900/30 dark:text-emerald-400";
    case "POSTPONED": return "bg-amber-100 text-amber-700 dark:bg-amber-900/30 dark:text-amber-400";
    case "SUSPENDED": return "bg-rose-100 text-rose-700 dark:bg-rose-900/30 dark:text-rose-400";
    case "DISMISSED": return "bg-muted text-muted-foreground";
    case "PROPOSAL": return "bg-blue-100 text-blue-700 dark:bg-blue-900/30 dark:text-blue-400";
    case "ANALYZING": return "bg-violet-100 text-violet-700 dark:bg-violet-900/30 dark:text-violet-400";
    case "WAITING_SESSION": return "bg-orange-100 text-orange-700 dark:bg-orange-900/30 dark:text-orange-400";
    default: return "bg-muted text-muted-foreground";
  }
}

function formatStatus(status: AgendaStatus) {
  const labels: Record<AgendaStatus, string> = {
    PLANNED: "Novo",
    IN_PROGRESS: "Em andamento",
    ANALYZING: "Em análise",
    PROPOSAL: "Proposta",
    WAITING_SESSION: "Sessão",
    DONE: "Concluído",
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

function buildAgendaWindow(view: AgendaView, weekOffset = 0) {
  const today = getSaoPauloDayStart(new Date());

  if (view === "today") {
    const base = addDays(today, weekOffset);
    return { start: base, end: addDays(base, 1) };
  }

  if (view === "week") {
    const weekday = getWeekday(today.toISOString()) || 1;
    const monday = addDays(today, -(weekday - 1) + weekOffset * 7);
    return { start: monday, end: addDays(monday, 7) };
  }

  if (view === "two_weeks") {
    return { start: today, end: addDays(today, 14) };
  }

  if (view === "month") {
    return { start: today, end: addDays(today, 31) };
  }

  return { start: today, end: addDays(today, 365) };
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

function formatAgendaTitle(view: AgendaView, window: { start: Date; end: Date }) {
  if (view === "today") {
    return new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      weekday: "long",
      day: "2-digit",
      month: "long"
    }).format(window.start);
  }

  if (view === "week") {
    const startLabel = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "short"
    }).format(window.start);
    const endLabel = new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit",
      month: "short"
    }).format(addDays(window.end, -1));
    return `${startLabel} – ${endLabel}`;
  }

  const labels: Record<AgendaView, string> = {
    today: "Hoje",
    week: "Esta semana",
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
    return "Valor não informado";
  }
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatCountdown(value: string): string {
  const diff = new Date(value).getTime() - Date.now();
  const abs = Math.abs(diff);
  const past = diff < 0;
  if (abs < 60_000) return "agora";
  if (abs < 3_600_000) {
    const m = Math.round(abs / 60_000);
    return past ? `há ${m}min` : `em ${m}min`;
  }
  if (abs < 86_400_000) {
    const h = Math.floor(abs / 3_600_000);
    const m = Math.round((abs % 3_600_000) / 60_000);
    const s = m > 0 ? `${h}h${m}min` : `${h}h`;
    return past ? `há ${s}` : `em ${s}`;
  }
  const d = Math.floor(abs / 86_400_000);
  return past ? `há ${d}d` : `em ${d}d`;
}

function countdownColor(value: string): string {
  const diff = new Date(value).getTime() - Date.now();
  if (diff < 0) return "text-muted-foreground/60";
  if (diff < 3_600_000) return "text-rose-400";
  if (diff < 86_400_000) return "text-amber-400";
  return "";
}

function downloadAgendaCsv(items: AgendaItem[]) {
  const header = ["Título", "Órgão", "Data/Hora", "Status", "Valor estimado", "Localidade", "Link Radar", "Link Oficial"];
  const rows = items.map((item) => [
    item.title,
    item.agency ?? "",
    new Intl.DateTimeFormat("pt-BR", {
      timeZone: "America/Sao_Paulo",
      day: "2-digit", month: "2-digit", year: "numeric",
      hour: "2-digit", minute: "2-digit"
    }).format(new Date(item.eventDate)),
    formatStatus(item.status),
    formatCurrency(item.estimatedValue),
    item.location ?? "",
    item.radarUrl ?? "",
    item.officialUrl ?? ""
  ]);
  const csv = "﻿" + [header, ...rows]
    .map((r) => r.map((c) => `"${c.replace(/"/g, '""')}"`).join(","))
    .join("\n");
  const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `agenda-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}
