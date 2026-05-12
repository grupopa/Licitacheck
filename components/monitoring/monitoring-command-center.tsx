"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import {
  Activity,
  AlertTriangle,
  Bell,
  Download,
  ExternalLink,
  Globe,
  Link2,
  Mail,
  MessageSquare,
  Monitor,
  Plus,
  RefreshCw,
  Shield,
  Wifi,
  WifiOff,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  WorkspaceHeader,
  WorkspacePage,
} from "@/components/workspace/ops-components";
import { MonitoredLinksSection } from "./monitoring-links-section";
import { RecentMessagesPanel } from "./monitoring-recent-messages";
import { AddMonitoredLinkModal } from "./monitoring-add-link-modal";

// ─── Types ────────────────────────────────────────────────────────────────────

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

// ─── Component ────────────────────────────────────────────────────────────────

export function MonitoringCommandCenter() {
  const [data, setData] = useState<OverviewData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [showAddLink, setShowAddLink] = useState(false);
  const [refreshing, setRefreshing] = useState(false);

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
    loadOverview();
    // Auto-refresh every 60 seconds
    const interval = setInterval(() => loadOverview(true), 60_000);
    return () => clearInterval(interval);
  }, [loadOverview]);

  const handleLinkAdded = () => {
    setShowAddLink(false);
    loadOverview(true);
  };

  if (loading && !data) {
    return (
      <WorkspacePage>
        <div className="space-y-4">
          <div className="h-20 animate-pulse rounded-2xl border border-border bg-card" />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-24 animate-pulse rounded-xl border border-border bg-card" />
            ))}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-48 animate-pulse rounded-xl border border-border bg-card" />
            ))}
          </div>
        </div>
      </WorkspacePage>
    );
  }

  const monitor = data?.monitor;
  const metrics = data?.metrics;
  const sources = data?.sources || [];
  const links = data?.links || [];
  const messages = data?.recentMessages || [];
  const isOnline = (monitor?.devicesOnline ?? 0) > 0;

  return (
    <WorkspacePage>
      {/* Header */}
      <WorkspaceHeader
        eyebrow="Monitoramento"
        title="Central de Monitoramento"
        description="Centralize as mensagens capturadas pelo LicitaCheck Monitor e acompanhe alertas relevantes das suas licitações."
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => loadOverview(true)} disabled={refreshing}>
              <RefreshCw className={`mr-2 h-3.5 w-3.5 ${refreshing ? "animate-spin" : ""}`} />
              Atualizar
            </Button>
            <Button variant="outline" size="sm" onClick={() => setShowAddLink(true)}>
              <Plus className="mr-2 h-3.5 w-3.5" />
              Adicionar link BLL/BNC
            </Button>
            <Button variant="outline" size="sm" asChild>
              <Link href="/monitoring/messages">
                <MessageSquare className="mr-2 h-3.5 w-3.5" />
                Ver mensagens
              </Link>
            </Button>
            <Button size="sm" asChild>
              <Link href="/monitoring/download">
                <Download className="mr-2 h-3.5 w-3.5" />
                Baixar Monitor
              </Link>
            </Button>
          </div>
        }
      />

      {error && (
        <div className="rounded-lg border border-destructive/30 bg-destructive/5 px-4 py-3">
          <p className="text-sm text-destructive">{error}</p>
        </div>
      )}

      {/* Metrics row */}
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <MetricCard
          icon={isOnline ? <Wifi className="h-4 w-4 text-green-600" /> : <WifiOff className="h-4 w-4 text-muted-foreground" />}
          label="Monitor local"
          value={isOnline ? "Online" : "Offline"}
          hint={monitor?.lastSeenAt ? `Última comunicação: ${formatRelativeTime(monitor.lastSeenAt)}` : "Nenhum dispositivo conectado"}
          tone={isOnline ? "success" : "neutral"}
        />
        <MetricCard
          icon={<MessageSquare className="h-4 w-4 text-primary" />}
          label="Atualizações recebidas"
          value={String(metrics?.totalMessages ?? 0)}
          hint="Total de mensagens coletadas pelo monitor"
          tone="neutral"
        />
        <MetricCard
          icon={<Mail className="h-4 w-4 text-amber-600" />}
          label="Não lidas"
          value={String(metrics?.unreadMessages ?? 0)}
          hint="Mensagens aguardando leitura"
          tone={metrics?.unreadMessages ? "warning" : "neutral"}
        />
        <MetricCard
          icon={<AlertTriangle className="h-4 w-4 text-red-600" />}
          label="Alta prioridade"
          value={String(metrics?.highPriorityMessages ?? 0)}
          hint="Mensagens que citam sua empresa"
          tone={metrics?.highPriorityMessages ? "danger" : "neutral"}
        />
      </div>

      {/* Main grid */}
      <div className="grid gap-6 lg:grid-cols-5">
        {/* Left column: sources + links */}
        <div className="space-y-6 lg:col-span-3">
          {/* Monitor local status */}
          <MonitorLocalCard monitor={monitor} isOnline={isOnline} />

          {/* Portal sources */}
          <Card>
            <CardHeader className="pb-3">
              <CardTitle className="flex items-center gap-2 text-base">
                <Globe className="h-4 w-4 text-primary" />
                Fontes monitoradas
              </CardTitle>
              <CardDescription>
                Portais de licitação conectados ao monitoramento.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="grid gap-3 sm:grid-cols-3">
                {sources.map((source) => (
                  <SourceCard key={source.id} source={source} />
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Links BLL/BNC */}
          <MonitoredLinksSection
            links={links}
            onAddLink={() => setShowAddLink(true)}
            onRefresh={() => loadOverview(true)}
          />
        </div>

        {/* Right column: messages */}
        <div className="lg:col-span-2">
          <RecentMessagesPanel
            messages={messages}
            onRefresh={() => loadOverview(true)}
          />
        </div>
      </div>

      {/* Add link modal */}
      <AddMonitoredLinkModal
        open={showAddLink}
        onClose={() => setShowAddLink(false)}
        onSuccess={handleLinkAdded}
      />
    </WorkspacePage>
  );
}

// ─── Subcomponents ────────────────────────────────────────────────────────────

function MetricCard({
  icon,
  label,
  value,
  hint,
  tone = "neutral",
}: {
  icon: React.ReactNode;
  label: string;
  value: string;
  hint?: string;
  tone?: "neutral" | "success" | "warning" | "danger";
}) {
  const toneClasses: Record<string, string> = {
    neutral: "text-foreground",
    success: "text-green-600",
    warning: "text-amber-600",
    danger: "text-red-600",
  };

  return (
    <Card className="relative overflow-hidden">
      <CardContent className="px-4 py-4">
        <div className="flex items-center gap-2">
          {icon}
          <span className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
            {label}
          </span>
        </div>
        <p className={`mt-2 text-2xl font-bold tracking-tight ${toneClasses[tone]}`}>
          {value}
        </p>
        {hint && (
          <p className="mt-1 text-[11px] text-muted-foreground">{hint}</p>
        )}
      </CardContent>
    </Card>
  );
}

function MonitorLocalCard({
  monitor,
  isOnline,
}: {
  monitor: MonitorStatus | undefined;
  isOnline: boolean;
}) {
  if (!monitor || monitor.devicesTotal === 0) {
    return (
      <Card>
        <CardContent className="px-5 py-6">
          <div className="flex items-start gap-4">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-muted">
              <Monitor className="h-5 w-5 text-muted-foreground" />
            </div>
            <div>
              <h3 className="text-sm font-semibold text-foreground">
                Monitor local não configurado
              </h3>
              <p className="mt-1 text-sm text-muted-foreground">
              Instale o LicitaCheck Monitor no seu computador para capturar mensagens do Compras.gov automaticamente.
              </p>
              <Button size="sm" className="mt-3" asChild>
                <Link href="/monitoring/download">
                  <Download className="mr-2 h-3.5 w-3.5" />
                  Baixar e configurar
                </Link>
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card>
      <CardContent className="px-5 py-4">
        <div className="flex items-center gap-4">
          <div className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-lg ${isOnline ? "bg-green-50 dark:bg-green-950/30" : "bg-muted"}`}>
            {isOnline ? (
              <Wifi className="h-5 w-5 text-green-600" />
            ) : (
              <WifiOff className="h-5 w-5 text-muted-foreground" />
            )}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-2">
              <h3 className="text-sm font-semibold text-foreground">
                {monitor.activeDeviceName || "Monitor local"}
              </h3>
              <Badge variant={isOnline ? "default" : "secondary"} className="text-[10px]">
                {isOnline ? "Online" : "Offline"}
              </Badge>
              {monitor.activeDeviceVersion && (
                <span className="text-[10px] text-muted-foreground">
                  v{monitor.activeDeviceVersion}
                </span>
              )}
            </div>
            <p className="mt-0.5 text-xs text-muted-foreground">
              {isOnline
                ? `Conectado — ${monitor.currentPhase || "monitorando"}`
                : monitor.lastSeenAt
                  ? `Última comunicação: ${formatRelativeTime(monitor.lastSeenAt)}`
                  : "Sem comunicação recente"}
            </p>
          </div>
          <Button variant="outline" size="sm" asChild>
            <Link href="/monitoring/download">
              <Activity className="mr-2 h-3.5 w-3.5" />
              Detalhes
            </Link>
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}

function SourceCard({ source }: { source: Source }) {
  const statusConfig: Record<string, { label: string; className: string }> = {
    monitoring: { label: "Monitorando", className: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" },
    connected: { label: "Conectado", className: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" },
    active: { label: "Ativo", className: "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400" },
    offline: { label: "Monitor offline", className: "bg-muted text-muted-foreground" },
    not_configured: { label: "Não configurado", className: "bg-muted text-muted-foreground" },
    empty: { label: "Sem links", className: "bg-muted text-muted-foreground" },
    needs_user_action: { label: "Ação necessária", className: "bg-amber-100 text-amber-800 dark:bg-amber-900/30 dark:text-amber-400" },
    error: { label: "Erro", className: "bg-red-100 text-red-800 dark:bg-red-900/30 dark:text-red-400" },
  };

  const config = statusConfig[source.status] || statusConfig.offline;

  const iconMap: Record<string, React.ReactNode> = {
    comprasgov: <Shield className="h-5 w-5 text-blue-600" />,
    bll: <Link2 className="h-5 w-5 text-purple-600" />,
    bnc: <Link2 className="h-5 w-5 text-orange-600" />,
  };

  return (
    <div className="rounded-lg border border-border bg-card p-4 transition-colors hover:bg-muted/30">
      <div className="flex items-start justify-between">
        <div className="flex h-8 w-8 items-center justify-center rounded-md bg-muted/50">
          {iconMap[source.id] || <Globe className="h-5 w-5" />}
        </div>
        <Badge variant="outline" className={`text-[10px] ${config.className}`}>
          {config.label}
        </Badge>
      </div>
      <h4 className="mt-3 text-sm font-semibold text-foreground">{source.label}</h4>
      <p className="mt-1 text-[11px] text-muted-foreground line-clamp-2">
        {source.description}
      </p>
      {"activeLinks" in source && source.activeLinks !== undefined && (
        <p className="mt-2 text-xs text-muted-foreground">
          {source.activeLinks} link{source.activeLinks !== 1 ? "s" : ""} ativo{source.activeLinks !== 1 ? "s" : ""}
        </p>
      )}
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
