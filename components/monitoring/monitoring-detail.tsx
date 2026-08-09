"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ArrowLeft, RefreshCw, ExternalLink, Clock } from "lucide-react";

type MonitoringDetail = {
  id: string;
  provider: string;
  status: string;
  url: string;
  title: string | null;
  description: string | null;
  externalId: string | null;
  processId: string | null;
  lastSyncAt: string | null;
  nextSyncAt: string | null;
  lastEventAt: string | null;
  syncErrorCount: number;
  lastError: string | null;
  createdAt: string;
  events: Array<{
    id: string;
    eventType: string;
    severity: string;
    title: string;
    description: string | null;
    message: string;
    sourceUrl: string | null;
    readAt: string | null;
    createdAt: string;
  }>;
  logs: Array<{
    id: string;
    action: string;
    status: string;
    durationMs: number | null;
    error: string | null;
    createdAt: string;
  }>;
};

const severityColors: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800",
  HIGH: "bg-orange-100 text-orange-800",
  MEDIUM: "bg-yellow-100 text-yellow-800",
  LOW: "bg-green-100 text-green-800",
  INFO: "bg-gray-100 text-gray-800"
};

const statusColors: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-800",
  PAUSED: "bg-yellow-100 text-yellow-800",
  ERROR: "bg-red-100 text-red-800",
  SYNCING: "bg-blue-100 text-blue-800"
};

const eventTypeLabels: Record<string, string> = {
  NEW_DOCUMENT: "Novo documento",
  NEW_ATTACHMENT: "Novo anexo",
  STATUS_CHANGED: "Mudanca de status",
  DATE_CHANGED: "Data alterada",
  RESULT_PUBLISHED: "Resultado publicado",
  NOTICE_UPDATED: "Aviso atualizado",
  SUSPENDED: "Suspenso",
  REVOKED: "Revogado",
  HOMOLOGATED: "Homologado",
  ERROR: "Erro"
};

export function MonitoringDetail({ monitoringId }: { monitoringId: string }) {
  const router = useRouter();
  const [data, setData] = useState<MonitoringDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [activeTab, setActiveTab] = useState<"timeline" | "events" | "logs">("timeline");

  const fetchData = useCallback(async () => {
    try {
      const res = await fetch(`/api/monitoring/${monitoringId}`);
      if (res.ok) {
        setData(await res.json());
      }
    } finally {
      setLoading(false);
    }
  }, [monitoringId]);

  useEffect(() => { fetchData(); }, [fetchData]);

  async function handleSync() {
    setSyncing(true);
    try {
      await fetch(`/api/monitoring/${monitoringId}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" })
      });
      fetchData();
    } finally {
      setSyncing(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-muted-foreground">Carregando detalhes...</div>
      </div>
    );
  }

  if (!data) {
    return (
      <div className="flex flex-col items-center justify-center py-20">
        <p className="text-muted-foreground">Monitoramento nao encontrado.</p>
        <Button variant="link" onClick={() => router.push("/monitoring")}>
          Voltar
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center gap-4">
        <Button variant="ghost" size="icon" onClick={() => router.push("/monitoring")}>
          <ArrowLeft className="h-4 w-4" />
        </Button>
        <div className="flex-1">
          <div className="flex items-center gap-2">
            <Badge variant="outline" className={statusColors[data.status] ?? ""}>
              {data.status}
            </Badge>
            <Badge variant="outline">{data.provider}</Badge>
          </div>
          <h1 className="mt-1 text-2xl font-bold text-foreground">{data.title || data.url}</h1>
          {data.description && (
            <p className="mt-1 text-sm text-muted-foreground">{data.description}</p>
          )}
        </div>
        <img
          src={`/portals/${data.provider.toLowerCase()}.png`}
          alt={data.provider}
          className="h-12 w-12 rounded-xl object-contain"
          onError={(e) => { (e.target as HTMLImageElement).style.display = "none"; }}
        />
        <Button onClick={handleSync} disabled={syncing}>
          <RefreshCw className={`mr-2 h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
          Sincronizar
        </Button>
      </div>

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Portal</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold">{data.provider}</p>
            <a
              href={data.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-1 flex items-center gap-1 text-xs text-blue-600 hover:underline"
            >
              <ExternalLink className="h-3 w-3" />
              Abrir no portal
            </a>
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Sincronização</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-lg font-semibold">{data.events.length} evento(s)</p>
            {data.lastSyncAt && (
              <p className="mt-1 flex items-center gap-1 text-xs text-muted-foreground">
                <Clock className="h-3 w-3" />
                {new Date(data.lastSyncAt).toLocaleString("pt-BR")}
              </p>
            )}
          </CardContent>
        </Card>
        <Card>
          <CardHeader className="pb-2">
            <CardTitle className="text-sm text-muted-foreground">Status</CardTitle>
          </CardHeader>
          <CardContent>
            {data.syncErrorCount > 0 && (
              <p className="text-sm text-red-600">{data.syncErrorCount} erro(s) consecutivos</p>
            )}
            {data.lastError && (
              <p className="mt-1 text-xs text-red-500 line-clamp-2">{data.lastError}</p>
            )}
            {data.nextSyncAt && (
              <p className="mt-1 text-xs text-muted-foreground">
                Próxima: {new Date(data.nextSyncAt).toLocaleString("pt-BR")}
              </p>
            )}
          </CardContent>
        </Card>
      </div>

      <div className="flex gap-1 border-b">
        {(["timeline", "events", "logs"] as const).map((tab) => (
          <button
            key={tab}
            className={`px-4 py-2 text-sm font-medium transition-colors ${
              activeTab === tab
                ? "border-b-2 border-border text-foreground"
                : "text-muted-foreground hover:text-foreground"
            }`}
            onClick={() => setActiveTab(tab)}
          >
            {tab === "timeline" ? "Linha do Tempo" : tab === "events" ? "Eventos" : "Logs"}
          </button>
        ))}
      </div>

      {activeTab === "timeline" && (
        <div className="space-y-4">
          {data.events.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">Nenhum evento registrado.</p>
          ) : (
            data.events.map((event) => (
              <div key={event.id} className="flex gap-4">
                <div className="flex flex-col items-center">
                  <div className="h-3 w-3 rounded-full bg-muted" />
                  <div className="w-px flex-1 bg-muted" />
                </div>
                <div className="flex-1 pb-4">
                  <div className="flex items-center gap-2">
                    <Badge variant="outline" className={`text-xs ${severityColors[event.severity] ?? ""}`}>
                      {event.severity}
                    </Badge>
                    <span className="text-xs text-muted-foreground">
                      {eventTypeLabels[event.eventType] ?? event.eventType}
                    </span>
                    <span className="text-xs text-muted-foreground">
                      {new Date(event.createdAt).toLocaleString("pt-BR")}
                    </span>
                  </div>
                  <p className="mt-1 font-medium text-foreground">{event.title}</p>
                  <p className="mt-1 text-sm text-muted-foreground">{event.message}</p>
                  {event.sourceUrl && (
                    <a
                      href={event.sourceUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="mt-1 flex items-center gap-1 text-xs text-blue-600 hover:underline"
                    >
                      <ExternalLink className="h-3 w-3" />
                      Ver no portal
                    </a>
                  )}
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {activeTab === "events" && (
        <div className="space-y-2">
          {data.events.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">Nenhum evento.</p>
          ) : (
            data.events.map((event) => (
              <Card key={event.id}>
                <CardContent className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <Badge variant="outline" className={`text-xs ${severityColors[event.severity] ?? ""}`}>
                      {event.severity}
                    </Badge>
                    <div>
                      <p className="text-sm font-medium">{event.title}</p>
                      <p className="text-xs text-muted-foreground">{event.message}</p>
                    </div>
                  </div>
                  <span className="text-xs text-muted-foreground">
                    {new Date(event.createdAt).toLocaleString("pt-BR")}
                  </span>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}

      {activeTab === "logs" && (
        <div className="space-y-2">
          {data.logs.length === 0 ? (
            <p className="py-8 text-center text-muted-foreground">Nenhum log de sincronização.</p>
          ) : (
            data.logs.map((log) => (
              <Card key={log.id}>
                <CardContent className="flex items-center justify-between py-3">
                  <div className="flex items-center gap-3">
                    <Badge
                      variant="outline"
                      className={log.status === "OK" || log.status === "CHANGES_DETECTED"
                        ? "bg-green-100 text-green-800"
                        : "bg-red-100 text-red-800"}
                    >
                      {log.status}
                    </Badge>
                    <div>
                      <p className="text-sm font-medium">{log.action}</p>
                      {log.error && <p className="text-xs text-red-500">{log.error}</p>}
                    </div>
                  </div>
                  <div className="text-right">
                    <span className="text-xs text-muted-foreground">
                      {new Date(log.createdAt).toLocaleString("pt-BR")}
                    </span>
                    {log.durationMs && (
                      <p className="text-xs text-muted-foreground">{log.durationMs}ms</p>
                    )}
                  </div>
                </CardContent>
              </Card>
            ))
          )}
        </div>
      )}
    </div>
  );
}
