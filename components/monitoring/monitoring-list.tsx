"use client";

import { useState, useEffect, useCallback } from "react";
import { useRouter } from "next/navigation";
import type { Route } from "next";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Plus, RefreshCw, Trash2, ExternalLink, Pause, Play } from "lucide-react";

type Provider = { id: string; name: string; domain: string; logoUrl: string; brandColor: string };

type MonitoringItem = {
  id: string;
  provider: string;
  status: string;
  url: string;
  title: string | null;
  description: string | null;
  lastSyncAt: string | null;
  lastEventAt: string | null;
  syncErrorCount: number;
  _count: { events: number };
  events: Array<{ id: string; title: string; createdAt: string; severity: string }>;
};

const providerColors: Record<string, string> = {
  COMPRASGOV: "bg-teal-100 text-teal-800 border-teal-300",
  BLL: "bg-blue-100 text-blue-800 border-blue-300",
  BNC: "bg-purple-100 text-purple-800 border-purple-300",
  COMPRASMG: "bg-orange-100 text-orange-800 border-orange-300",
  PORTALCOMPRASPUBLICAS: "bg-green-100 text-green-800 border-green-300",
  LICITANET: "bg-pink-100 text-pink-800 border-pink-300",
  LICITARDIGITAL: "bg-indigo-100 text-indigo-800 border-indigo-300"
};

const statusColors: Record<string, string> = {
  ACTIVE: "bg-green-100 text-green-800",
  PAUSED: "bg-yellow-100 text-yellow-800",
  ERROR: "bg-red-100 text-red-800",
  SYNCING: "bg-blue-100 text-blue-800"
};

const severityColors: Record<string, string> = {
  CRITICAL: "bg-red-100 text-red-800",
  HIGH: "bg-orange-100 text-orange-800",
  MEDIUM: "bg-yellow-100 text-yellow-800",
  LOW: "bg-green-100 text-green-800",
  INFO: "bg-gray-100 text-gray-800"
};

export function MonitoringList() {
  const router = useRouter();
  const [monitorings, setMonitorings] = useState<MonitoringItem[]>([]);
  const [providers, setProviders] = useState<Provider[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddDialog, setShowAddDialog] = useState(false);
  const [newProvider, setNewProvider] = useState("");
  const [newUrl, setNewUrl] = useState("");
  const [newTitle, setNewTitle] = useState("");
  const [newDescription, setNewDescription] = useState("");
  const [creating, setCreating] = useState(false);
  const [syncingId, setSyncingId] = useState<string | null>(null);

  const fetchData = useCallback(async () => {
    try {
      const [monitoringsRes, providersRes] = await Promise.all([
        fetch("/api/monitoring"),
        fetch("/api/monitoring/portals")
      ]);

      if (monitoringsRes.ok) {
        const data = await monitoringsRes.json();
        setMonitorings(data.items);
      }

      if (providersRes.ok) {
        const data = await providersRes.json();
        setProviders(data.providers);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { fetchData(); }, [fetchData]);

  async function handleCreate() {
    if (!newProvider || !newUrl) return;
    setCreating(true);
    try {
      const res = await fetch("/api/monitoring", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          provider: newProvider,
          url: newUrl,
          title: newTitle || undefined,
          description: newDescription || undefined
        })
      });

      if (res.ok) {
        setShowAddDialog(false);
        setNewProvider("");
        setNewUrl("");
        setNewTitle("");
        setNewDescription("");
        fetchData();
      }
    } finally {
      setCreating(false);
    }
  }

  async function handleSync(id: string) {
    setSyncingId(id);
    try {
      await fetch(`/api/monitoring/${id}`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "sync" })
      });
      fetchData();
    } finally {
      setSyncingId(null);
    }
  }

  async function handleToggleStatus(id: string, currentStatus: string) {
    await fetch(`/api/monitoring/${id}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ status: currentStatus === "ACTIVE" ? "PAUSED" : "ACTIVE" })
    });
    fetchData();
  }

  async function handleDelete(id: string) {
    if (!confirm("Tem certeza que deseja excluir este monitoramento?")) return;
    await fetch(`/api/monitoring/${id}`, { method: "DELETE" });
    fetchData();
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center py-20">
        <div className="text-muted-foreground">Carregando monitoramentos...</div>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-foreground">Monitoramento</h1>
          <p className="text-sm text-muted-foreground">
            Acompanhe licitações em portais de compras públicas.
          </p>
        </div>
        <Dialog open={showAddDialog} onOpenChange={setShowAddDialog}>
          <DialogTrigger asChild>
            <Button>
              <Plus className="mr-2 h-4 w-4" />
              Novo Monitoramento
            </Button>
          </DialogTrigger>
          <DialogContent>
            <DialogHeader>
              <DialogTitle>Novo Monitoramento</DialogTitle>
            </DialogHeader>
            <div className="space-y-4">
              <div>
                <label className="text-sm font-medium text-foreground">Portal</label>
                <Select value={newProvider} onValueChange={setNewProvider}>
                  <SelectTrigger className="mt-1">
                    <SelectValue placeholder="Selecione o portal" />
                  </SelectTrigger>
                  <SelectContent>
                    {providers.map((p) => (
                      <SelectItem key={p.id} value={p.id}>
                        <div className="flex items-center gap-2">
                          <img src={p.logoUrl} alt={p.name} className="h-5 w-5 rounded object-contain" />
                          <span>{p.name}</span>
                        </div>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">URL da Licitação</label>
                <Input
                  className="mt-1"
                  placeholder="Cole o link da licitação aqui"
                  value={newUrl}
                  onChange={(e) => setNewUrl(e.target.value)}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Título (opcional)</label>
                <Input
                  className="mt-1"
                  placeholder="Nome personalizado"
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                />
              </div>
              <div>
                <label className="text-sm font-medium text-foreground">Descrição (opcional)</label>
                <Textarea
                  className="mt-1"
                  placeholder="Notas sobre este monitoramento"
                  value={newDescription}
                  onChange={(e) => setNewDescription(e.target.value)}
                />
              </div>
              <Button onClick={handleCreate} disabled={creating || !newProvider || !newUrl} className="w-full">
                {creating ? "Criando..." : "Criar Monitoramento"}
              </Button>
            </div>
          </DialogContent>
        </Dialog>
      </div>

      {monitorings.length === 0 ? (
        <Card>
          <CardContent className="flex flex-col items-center justify-center py-12">
            <p className="text-muted-foreground">Nenhum monitoramento configurado.</p>
            <p className="mt-1 text-sm text-muted-foreground">
              Clique em &quot;Novo Monitoramento&quot; para começar.
            </p>
          </CardContent>
        </Card>
      ) : (
        <div className="grid gap-4">
          {monitorings.map((m) => (
            <Card key={m.id} className="cursor-pointer transition-shadow hover:shadow-md" onClick={() => router.push(`/monitoring/${m.id}` as Route)}>
              <CardHeader className="pb-3">
                <div className="flex items-start justify-between">
                  <div className="flex items-center gap-3">
                    {(() => {
                      const p = providers.find((pr) => pr.id === m.provider);
                      return p ? (
                        <img src={p.logoUrl} alt={p.name} className="h-10 w-10 rounded-lg object-contain" />
                      ) : null;
                    })()}
                    <div className="flex-1">
                      <div className="flex items-center gap-2">
                        <Badge variant="outline" className={providerColors[m.provider] ?? "bg-gray-100 text-gray-800"}>
                          {m.provider}
                        </Badge>
                        <Badge variant="outline" className={statusColors[m.status] ?? ""}>
                          {m.status}
                        </Badge>
                        {m.syncErrorCount > 0 && (
                          <Badge variant="outline" className="bg-red-100 text-red-800">
                            {m.syncErrorCount} erro(s)
                          </Badge>
                        )}
                      </div>
                      <CardTitle className="mt-2 text-lg">{m.title || m.url}</CardTitle>
                      {m.description && (
                        <p className="mt-1 text-sm text-muted-foreground line-clamp-2">{m.description}</p>
                      )}
                    </div>
                  </div>
                  <div className="flex items-center gap-1" onClick={(e) => e.stopPropagation()}>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleSync(m.id)}
                      disabled={syncingId === m.id}
                      title="Sincronizar agora"
                    >
                      <RefreshCw className={`h-4 w-4 ${syncingId === m.id ? "animate-spin" : ""}`} />
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8"
                      onClick={() => handleToggleStatus(m.id, m.status)}
                      title={m.status === "ACTIVE" ? "Pausar" : "Retomar"}
                    >
                      {m.status === "ACTIVE" ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
                    </Button>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="h-8 w-8 text-red-500 hover:text-red-700"
                      onClick={() => handleDelete(m.id)}
                      title="Excluir"
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </CardHeader>
              <CardContent className="pt-0">
                <div className="flex items-center gap-4 text-xs text-muted-foreground">
                  <span className="flex items-center gap-1">
                    <ExternalLink className="h-3 w-3" />
                    {m._count.events} evento(s)
                  </span>
                  {m.lastSyncAt && (
                    <span>Última sincronização: {new Date(m.lastSyncAt).toLocaleString("pt-BR")}</span>
                  )}
                  {m.lastEventAt && (
                    <span>Última atualização: {new Date(m.lastEventAt).toLocaleString("pt-BR")}</span>
                  )}
                </div>
                {m.events.length > 0 && (
                  <div className="mt-3 space-y-1">
                    {m.events.slice(0, 2).map((event) => (
                      <div key={event.id} className="flex items-center gap-2 text-sm">
                        <Badge variant="outline" className={`text-xs ${severityColors[event.severity] ?? ""}`}>
                          {event.severity}
                        </Badge>
                        <span className="truncate text-foreground">{event.title}</span>
                      </div>
                    ))}
                  </div>
                )}
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
