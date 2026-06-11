"use client";

import { useCallback, useEffect, useState } from "react";
import type { Route } from "next";
import Link from "next/link";
import {
  AlertTriangle,
  ChevronRight,
  Download,
  ExternalLink,
  Inbox,
  Loader2,
  MessageSquare,
  Monitor,
  RefreshCw,
  Wifi,
  WifiOff,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";
import {
  WorkspaceHeader,
  WorkspacePage,
} from "@/components/workspace/ops-components";
import { MonitoredLinksSection } from "./monitoring-links-section";
import { AddMonitoredLinkModal } from "./monitoring-add-link-modal";

// ─── Types ────────────────────────────────────────────────────────────────────

type FilterTab = "ALL" | "UNREAD" | "HIGH_PRIORITY";

interface MonitorStatus {
  devicesTotal: number;
  devicesOnline: number;
  lastSeenAt: string | null;
  activeDeviceName: string | null;
  activeDeviceVersion: string | null;
  activeDeviceOs: string | null;
  currentPhase: string | null;
}

interface Metrics {
  totalMessages: number;
  unreadMessages: number;
  highPriorityMessages: number;
  activeSources: number;
  activeLinks: number;
}

interface Source {
  id: string;
  label: string;
  status: string;
  activeItems?: number;
  activeLinks?: number;
  totalLinks?: number;
  lastSyncAt?: string | null;
  lastCheckedAt?: string | null;
  lastMessageAt?: string | null;
  lastError?: string | null;
  description?: string;
}

interface MonitoredLink {
  id: string;
  portal: string;
  url: string;
  label: string;
  status: string;
  lastCheckedAt: string | null;
  lastMessageAt: string | null;
  lastError: string | null;
  companyCnpj: string | null;
}

interface RecentMessage {
  id: string;
  portal: string;
  cnpj: string;
  compraId: string;
  sender: string;
  text: string;
  parsedDate: string | null;
  rawDate: string | null;
  isHighPriority: boolean;
  highPriorityReason: string | null;
  matchedClientCnpj: string | null;
  matchedClientName: string | null;
  readAt: string | null;
  collectedAt: string | null;
  createdAt: string;
  sourceUrl: string | null;
}

interface OverviewData {
  monitor: MonitorStatus;
  metrics: Metrics;
  sources: Source[];
  links: MonitoredLink[];
  recentMessages: RecentMessage[];
}

const PORTAL_LABELS: Record<string, string> = {
  comprasgov: "Compras.gov",
  comprasnet: "ComprasNet",
  bll: "BLL",
  bnc: "BNC",
};

const PORTAL_COLORS: Record<string, string> = {
  comprasgov: "bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-400/25",
  comprasnet: "bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-400/25",
  bll: "bg-purple-500/15 text-purple-200 border-purple-400/25",
  bnc: "bg-orange-500/15 text-orange-200 border-orange-400/25",
};

const FILTER_TABS: Array<{ key: FilterTab; label: string }> = [
  { key: "ALL", label: "Todas" },
  { key: "UNREAD", label: "Não lidas" },
  { key: "HIGH_PRIORITY", label: "Alta prioridade" },
];

export function MonitoringCommandCenter() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddLink, setShowAddLink] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [activeFilter, setActiveFilter] = useState<FilterTab>("ALL");
  const [selectedMessage, setSelectedMessage] = useState<RecentMessage | null>(null);
  const [markingRead, setMarkingRead] = useState(false);

  const loadOverview = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    else setRefreshing(true);
    setError(null);

    try {
      const res = await fetch("/api/monitoring/overview");
      const json = await res.json();
      if (json.ok) {
        setData(json);
      } else {
        setError(json.error || "Erro ao carregar painel.");
      }
    } catch {
      setError("Erro de conexao. Tente novamente.");
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
    const interval = setInterval(() => { void loadOverview(true); }, 60_000);
    return () => clearInterval(interval);
  }, [loadOverview]);

  const markAsRead = useCallback(async (messageId: string) => {
    setMarkingRead(true);
    try {
      await fetch("/api/monitoring-v2/agent-messages", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messageIds: [messageId] }),
      });
      setData((prev) => {
        if (!prev) return prev;
        return {
          ...prev,
          metrics: {
            ...prev.metrics,
            unreadMessages: Math.max(0, prev.metrics.unreadMessages - 1),
          },
          recentMessages: prev.recentMessages.map((msg) =>
            msg.id === messageId ? { ...msg, readAt: new Date().toISOString() } : msg
          ),
        };
      });
    } catch {
      /* silent */
    } finally {
      setMarkingRead(false);
    }
  }, []);

  const handleLinkAdded = () => {
    setShowAddLink(false);
    loadOverview(true);
  };

  if (loading && !data) {
    return (
      <WorkspacePage>
        <div className="flex items-center justify-center py-24">
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
          <span className="ml-2.5 text-sm text-muted-foreground">Carregando mensagens...</span>
        </div>
      </WorkspacePage>
    );
  }

  const metrics = data?.metrics;
  const messages = data?.recentMessages || [];
  const isOnline = (data?.monitor?.devicesOnline ?? 0) > 0;

  const filteredMessages = messages.filter((msg) => {
    if (activeFilter === "UNREAD") return !msg.readAt;
    if (activeFilter === "HIGH_PRIORITY") return msg.isHighPriority;
    return true;
  });

  return (
    <WorkspacePage>
      {/* Header */}
      <WorkspaceHeader
        eyebrow="Monitoramento"
        title="Caixa de entrada"
        description={`${metrics?.unreadMessages ?? 0} não lida(s) · ${metrics?.highPriorityMessages ?? 0} alta prioridade`}
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => loadOverview(true)} disabled={refreshing}>
              <RefreshCw className={`mr-2 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Atualizar
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/monitoring/messages">
                <MessageSquare className="mr-2 h-3.5 w-3.5" />
                Histórico
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href={"/download" as Route}>
                <Monitor className="mr-2 h-3.5 w-3.5" />
                Baixar Monitor
              </Link>
            </Button>
          </div>
        }
      />

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
          {error}
        </div>
      )}

      {/* Monitor status inline */}
      <div
        className={cn(
          "flex items-center gap-3 rounded-xl px-4 py-2.5 text-xs",
          isOnline
            ? "border border-emerald-400/20 bg-emerald-500/[0.06] text-emerald-200"
            : "border border-slate-400/20 bg-slate-500/[0.06] text-muted-foreground"
        )}
      >
        {isOnline ? (
          <Wifi className="h-3.5 w-3.5 text-emerald-400" />
        ) : (
          <WifiOff className="h-3.5 w-3.5" />
        )}
        <span className="font-medium">
          {isOnline
            ? `Monitor online · ${data?.monitor?.activeDeviceName || "desktop"} · ${data?.monitor?.currentPhase || "monitorando"}`
            : "Monitor offline"}
        </span>
        {data?.monitor?.lastSeenAt ? (
          <span className="text-muted-foreground">· Última comunicação: {formatRelativeTime(data.monitor.lastSeenAt)}</span>
        ) : null}
      </div>

      {/* Filter tabs */}
      <div className="flex items-center gap-2">
        {FILTER_TABS.map((tab) => (
          <button
            key={tab.key}
            type="button"
            onClick={() => setActiveFilter(tab.key)}
            className={cn(
              "rounded-full px-3.5 py-1.5 text-xs font-semibold transition-colors",
              activeFilter === tab.key
                ? "bg-white/10 text-foreground"
                : "text-muted-foreground hover:text-foreground hover:bg-white/[0.06]"
            )}
          >
            {tab.label}
          </button>
        ))}
        <div className="flex-1" />
        {activeFilter === "UNREAD" && (
          <span className="text-xs text-muted-foreground">{filteredMessages.length} não lida(s)</span>
        )}
      </div>

      {/* Inbox layout */}
      <div
        className={cn(
          "grid gap-0 overflow-hidden rounded-2xl border border-white/10 bg-[#0B1220] shadow-sm shadow-black/30",
          selectedMessage ? "lg:grid-cols-[340px_1fr]" : "lg:grid-cols-1"
        )}
      >
        {/* Left panel — message list */}
        <div className={cn("flex flex-col overflow-hidden", selectedMessage && "border-r border-white/10")}>
          <div className="flex-1 overflow-y-auto">
            {filteredMessages.length === 0 ? (
              <div className="flex flex-col items-center justify-center px-4 py-16 text-center">
                <Inbox className="h-10 w-10 text-muted-foreground" />
                <p className="mt-3 text-sm font-medium text-muted-foreground">
                  {activeFilter === "UNREAD"
                    ? "Nenhuma mensagem não lida"
                    : activeFilter === "HIGH_PRIORITY"
                      ? "Nenhuma mensagem de alta prioridade"
                      : "Nenhuma mensagem recebida"}
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  {activeFilter === "ALL"
                    ? "Conecte o monitor para começar a receber."
                    : "Ajuste os filtros ou aguarde novas capturas."}
                </p>
              </div>
            ) : (
              <div className="divide-y divide-white/5" role="feed" aria-label="Mensagens recentes">
                {filteredMessages.map((msg) => (
                  <button
                    key={msg.id}
                    aria-label={`Mensagem de ${msg.sender || "monitoramento"}`}
                    type="button"
                    onClick={() => {
                      setSelectedMessage(msg);
                      if (!msg.readAt) markAsRead(msg.id);
                    }}
                    className={cn(
                      "flex w-full gap-3 px-4 py-3.5 text-left transition-colors hover:bg-white/[0.04]",
                      selectedMessage?.id === msg.id && "bg-white/[0.06]",
                      !msg.readAt && "bg-blue-100/70 dark:bg-blue-500/[0.04]"
                    )}
                  >
                    {/* Priority indicator */}
                    <span
                      className={cn(
                        "mt-0.5 h-2 w-2 shrink-0 rounded-full",
                        msg.isHighPriority ? "bg-rose-400" : msg.readAt ? "bg-slate-600" : "bg-blue-400"
                      )}
                    />

                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-2">
                        <span
                          className={cn(
                            "rounded-full border px-1.5 py-0.5 text-[10px] font-semibold",
                            PORTAL_COLORS[msg.portal] || "bg-slate-500/15 text-muted-foreground border-slate-400/25"
                          )}
                        >
                          {PORTAL_LABELS[msg.portal] || msg.portal || "Portal"}
                        </span>
                        {msg.compraId && (
                          <span className="truncate text-[10px] text-muted-foreground">{msg.compraId}</span>
                        )}
                      </div>
                      {msg.sender && (
                        <p className="mt-1 truncate text-xs text-muted-foreground">{msg.sender}</p>
                      )}
                      <p
                        className={cn(
                          "mt-0.5 line-clamp-2 text-sm leading-5",
                          !msg.readAt ? "font-semibold text-foreground" : "text-muted-foreground"
                        )}
                      >
                        {msg.text}
                      </p>
                      {msg.isHighPriority && msg.highPriorityReason && (
                        <div className="mt-1.5 flex items-center gap-1">
                          <AlertTriangle className="h-3 w-3 text-rose-400" />
                          <span className="text-[10px] text-rose-300">{msg.highPriorityReason}</span>
                        </div>
                      )}
                    </div>

                    <div className="flex shrink-0 flex-col items-end gap-1.5">
                      <span className="text-[10px] text-muted-foreground">
                        {msg.collectedAt ? formatRelativeTime(msg.collectedAt) : ""}
                      </span>
                      {!msg.readAt && (
                        <span className="h-2 w-2 rounded-full bg-blue-400" />
                      )}
                      <ChevronRight className="mt-auto h-3.5 w-3.5 text-muted-foreground" />
                    </div>
                  </button>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Right panel — message detail */}
        {selectedMessage ? (
          <div className="flex flex-col overflow-hidden">
            <div className="flex items-center justify-between gap-3 border-b border-white/10 px-5 py-4">
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span
                    className={cn(
                      "rounded-full border px-2 py-0.5 text-[10px] font-semibold",
                      PORTAL_COLORS[selectedMessage.portal] || "bg-slate-500/15 text-muted-foreground border-slate-400/25"
                    )}
                  >
                    {PORTAL_LABELS[selectedMessage.portal] || selectedMessage.portal || "Portal"}
                  </span>
                  {selectedMessage.isHighPriority && (
                    <Badge variant="destructive" className="text-[10px]">Alta prioridade</Badge>
                  )}
                  {!selectedMessage.readAt && (
                    <Badge variant="secondary" className="text-[10px] bg-blue-100 text-blue-900 border-blue-300 dark:bg-blue-500/15 dark:text-blue-200 dark:border-blue-400/25">
                      Não lida
                    </Badge>
                  )}
                </div>
              </div>
              <button
                type="button"
                onClick={() => setSelectedMessage(null)}
                className="shrink-0 rounded-lg p-1.5 text-muted-foreground hover:bg-white/10 hover:text-foreground"
              >
                <ChevronRight className="h-4 w-4 rotate-180" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              {/* Message info */}
              <div className="grid gap-3 text-sm">
                {selectedMessage.sender && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Remetente</p>
                    <p className="mt-1 text-muted-foreground">{selectedMessage.sender}</p>
                  </div>
                )}

                {selectedMessage.compraId && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Licitação</p>
                    <p className="mt-1 text-muted-foreground">{selectedMessage.compraId}</p>
                  </div>
                )}

                {selectedMessage.cnpj && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">CNPJ</p>
                    <p className="mt-1 font-mono text-xs text-muted-foreground">{selectedMessage.cnpj}</p>
                  </div>
                )}

                {selectedMessage.parsedDate && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Data</p>
                    <p className="mt-1 text-muted-foreground">
                      {new Date(selectedMessage.parsedDate).toLocaleString("pt-BR")}
                    </p>
                  </div>
                )}

                {selectedMessage.matchedClientName && (
                  <div className="rounded-xl border border-emerald-400/20 bg-emerald-500/[0.06] px-3 py-2">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-emerald-300">
                      Sua empresa foi mencionada
                    </p>
                    <p className="mt-1 text-sm text-emerald-100">
                      {selectedMessage.matchedClientName}
                      {selectedMessage.matchedClientCnpj && (
                        <span className="ml-2 font-mono text-xs text-emerald-300">
                          CNPJ {selectedMessage.matchedClientCnpj}
                        </span>
                      )}
                    </p>
                  </div>
                )}

                {selectedMessage.highPriorityReason && (
                  <div className="rounded-xl border border-rose-400/20 bg-rose-500/[0.06] px-3 py-2">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="h-4 w-4 text-rose-400" />
                      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-rose-300">
                        Motivo da prioridade
                      </p>
                    </div>
                    <p className="mt-1 text-sm text-rose-100">{selectedMessage.highPriorityReason}</p>
                  </div>
                )}

                {/* Message content */}
                <div>
                  <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Conteúdo</p>
                  <div className="mt-2 whitespace-pre-wrap rounded-xl border border-white/10 bg-[#0F172A] px-4 py-3 text-sm leading-6 text-muted-foreground">
                    {selectedMessage.text}
                  </div>
                </div>

                {selectedMessage.collectedAt && (
                  <div>
                    <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">Recebida em</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      {new Date(selectedMessage.collectedAt).toLocaleString("pt-BR")}
                    </p>
                  </div>
                )}
              </div>
            </div>

            {/* Detail actions */}
            <div className="flex items-center gap-2 border-t border-white/10 px-5 py-3">
              {!selectedMessage.readAt && (
                <Button
                  variant="outline"
                  size="sm"
                  disabled={markingRead}
                  onClick={() => markAsRead(selectedMessage.id)}
                  className="h-8 gap-1.5 rounded-lg text-xs"
                >
                  {markingRead ? (
                    <Loader2 className="h-3.5 w-3.5 animate-spin" />
                  ) : (
                    <MessageSquare className="h-3.5 w-3.5" />
                  )}
                  Marcar como lida
                </Button>
              )}
              {selectedMessage.sourceUrl && (
                <Button variant="outline" size="sm" asChild className="h-8 gap-1.5 rounded-lg text-xs">
                  <a href={selectedMessage.sourceUrl} target="_blank" rel="noreferrer">
                    <ExternalLink className="h-3.5 w-3.5" />
                    Abrir portal
                  </a>
                </Button>
              )}
            </div>
          </div>
        ) : filteredMessages.length > 0 ? (
          <div className="hidden lg:flex flex-col items-center justify-center border-l border-white/10 px-6 py-16 text-center">
            <MessageSquare className="h-12 w-12 text-muted-foreground" />
            <p className="mt-4 text-sm font-medium text-muted-foreground">
              Selecione uma mensagem
            </p>
            <p className="mt-1 text-xs text-muted-foreground">
              Clique em uma mensagem à esquerda para ver o conteúdo completo.
            </p>
          </div>
        ) : null}

      </div>

      {/* Monitor local & links section */}
      <div className="grid gap-4 lg:grid-cols-2">
        <MonitorStatusCard monitor={data?.monitor} isOnline={isOnline} />
        <MonitoredLinksSection
          links={data?.links || []}
          onAddLink={() => setShowAddLink(true)}
          onRefresh={() => loadOverview(true)}
        />
      </div>

      <AddMonitoredLinkModal
        open={showAddLink}
        onClose={() => setShowAddLink(false)}
        onSuccess={handleLinkAdded}
      />
    </WorkspacePage>
  );
}

// ─── Subcomponents ────────────────────────────────────────────────────────────

function MonitorStatusCard({
  monitor,
  isOnline,
}: {
  monitor: MonitorStatus | undefined;
  isOnline: boolean;
}) {
  if (!monitor || monitor.devicesTotal === 0) {
    return (
      <div className="rounded-2xl border border-white/10 bg-[#0B1220] p-5 shadow-sm shadow-black/30">
        <div className="flex items-start gap-3">
          <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-white/[0.04]">
            <Monitor className="h-4 w-4 text-muted-foreground" />
          </div>
          <div>
            <h3 className="text-sm font-semibold text-foreground">Monitor local não configurado</h3>
            <p className="mt-1 text-xs text-muted-foreground">
              Instale o LicitaCheck Monitor no seu computador para capturar mensagens automaticamente.
            </p>
            <Button size="sm" className="mt-3 h-8 text-xs" asChild>
              <Link href={"/download" as Route}>
                <Download className="mr-1.5 h-3.5 w-3.5" />
                Baixar e configurar
              </Link>
            </Button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="rounded-2xl border border-white/10 bg-[#0B1220] p-5 shadow-sm shadow-black/30">
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg",
            isOnline ? "bg-emerald-500/[0.12] text-emerald-400" : "bg-white/[0.04] text-muted-foreground"
          )}
        >
          {isOnline ? <Wifi className="h-4 w-4" /> : <WifiOff className="h-4 w-4" />}
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <h3 className="text-sm font-semibold text-foreground">
              {monitor.activeDeviceName || "Monitor local"}
            </h3>
            <Badge
              className={cn(
                "text-[10px]",
                isOnline
                  ? "bg-emerald-500/15 text-emerald-200 border-emerald-400/25"
                  : "bg-slate-500/15 text-muted-foreground border-slate-400/25"
              )}
              variant="outline"
            >
              {isOnline ? "Online" : "Offline"}
            </Badge>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {isOnline
              ? monitor.currentPhase || "Monitorando"
              : monitor.lastSeenAt
                ? `Última comunicação: ${formatRelativeTime(monitor.lastSeenAt)}`
                : "Sem comunicação recente"}
          </p>
        </div>
        <Button variant="outline" size="sm" asChild className="h-8 text-xs">
          <Link href="/monitoring/download">Gerenciar</Link>
        </Button>
      </div>
    </div>
  );
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

function formatRelativeTime(dateStr: string): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const minutes = Math.floor(diff / 60_000);
  if (minutes < 1) return "agora";
  if (minutes < 60) return `${minutes}min atrás`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return `${hours}h atrás`;
  const days = Math.floor(hours / 24);
  return `${days}d atrás`;
}
