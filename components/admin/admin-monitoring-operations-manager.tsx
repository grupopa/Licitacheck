"use client";

import { useMemo, useState } from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatDateTime } from "@/lib/format";

type MonitoringItemStatus = "ACTIVE" | "PAUSED" | "ERROR" | "EXPIRED" | "ARCHIVED";
type MonitoringPriority = "LOW" | "MEDIUM" | "HIGH" | "CRITICAL";

type MonitoringRow = {
  id: string;
  portal: string;
  sourceUrl: string;
  title: string | null;
  status: MonitoringItemStatus;
  priority: MonitoringPriority;
  alertChannels: Array<"INAPP" | "EMAIL" | "WHATSAPP">;
  updatedAt: string;
  user: {
    id: string;
    name: string;
    email: string;
  };
  portalConnection: {
    id: string;
    provider: "API" | "EMAIL" | "SESSION";
    status: "ACTIVE" | "PAUSED" | "ERROR" | "EXPIRED" | "DISCONNECTED" | "ATTENTION_REQUIRED";
    portal: string;
  };
};

export function AdminMonitoringOperationsManager({
  initialItems
}: {
  initialItems: MonitoringRow[];
}) {
  const [rows, setRows] = useState(initialItems);
  const [query, setQuery] = useState("");
  const [loadingId, setLoadingId] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [draftById, setDraftById] = useState<Record<string, { status: MonitoringItemStatus; priority: MonitoringPriority }>>(
    () =>
      Object.fromEntries(
        initialItems.map((row) => [
          row.id,
          {
            status: row.status,
            priority: row.priority
          }
        ])
      )
  );

  const filteredRows = useMemo(() => {
    const normalized = query.trim().toLowerCase();
    if (!normalized) {
      return rows;
    }

    return rows.filter((row) => {
      return (
        row.portal.toLowerCase().includes(normalized) ||
        row.sourceUrl.toLowerCase().includes(normalized) ||
        (row.title ?? "").toLowerCase().includes(normalized) ||
        row.user.name.toLowerCase().includes(normalized) ||
        row.user.email.toLowerCase().includes(normalized)
      );
    });
  }, [query, rows]);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function saveItem(id: string) {
    const draft = draftById[id];
    if (!draft) {
      feedback("error", "Rascunho do item não encontrado.");
      return;
    }

    setLoadingId(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/monitoring/items/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          status: draft.status,
          priority: draft.priority
        })
      });
      const payload = (await response.json().catch(() => null)) as
        | {
            error?: string;
            item?: {
              id: string;
              status: MonitoringItemStatus;
              priority: MonitoringPriority;
              updatedAt: string;
            };
          }
        | null;
      if (!response.ok || !payload?.item) {
        feedback("error", payload?.error ?? "Falha ao atualizar item.");
        return;
      }
      const item = payload.item;

      setRows((current) =>
        current.map((row) =>
          row.id === id
            ? {
                ...row,
                status: item.status,
                priority: item.priority,
                updatedAt: item.updatedAt
              }
            : row
        )
      );
      feedback("success", "Item de monitoramento atualizado.");
    } catch {
      feedback("error", "Falha de comunicação ao atualizar item.");
    } finally {
      setLoadingId(null);
    }
  }

  async function runItemNow(id: string) {
    setLoadingId(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/monitoring/items/${id}/run`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({})
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao executar item.");
        return;
      }

      setRows((current) =>
        current.map((row) => (row.id === id ? { ...row, status: "ACTIVE", updatedAt: new Date().toISOString() } : row))
      );
      feedback("success", "Execução manual disparada.");
    } catch {
      feedback("error", "Falha de comunicação ao executar item.");
    } finally {
      setLoadingId(null);
    }
  }

  async function deleteItem(id: string) {
    setLoadingId(id);
    setMessage(null);
    try {
      const response = await fetch(`/api/admin/monitoring/items/${id}`, {
        method: "DELETE"
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        feedback("error", payload?.error ?? "Falha ao remover item.");
        return;
      }

      setRows((current) => current.filter((row) => row.id !== id));
      feedback("success", "Item removido.");
    } catch {
      feedback("error", "Falha de comunicação ao remover item.");
    } finally {
      setLoadingId(null);
    }
  }

  return (
    <div className="space-y-4">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="Buscar por portal, URL ou cliente"
      />

      <div className="overflow-hidden rounded-2xl border border-border/80 bg-card shadow-sm">
        <table className="w-full border-collapse">
          <thead className="bg-slate-50/90">
            <tr className="text-left text-xs uppercase tracking-[0.14em] text-muted-foreground">
              <th className="px-4 py-3">Item</th>
              <th className="px-4 py-3">Status</th>
              <th className="px-4 py-3">Prioridade</th>
              <th className="px-4 py-3">Conexão</th>
              <th className="px-4 py-3">Cliente</th>
              <th className="px-4 py-3">Ações</th>
            </tr>
          </thead>
          <tbody>
            {filteredRows.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-6 text-center text-sm text-muted-foreground">
                  Nenhum item de monitoramento encontrado.
                </td>
              </tr>
            ) : (
              filteredRows.map((row) => {
                const draft = draftById[row.id] ?? {
                  status: row.status,
                  priority: row.priority
                };

                return (
                  <tr key={row.id} className="border-t border-border align-top">
                    <td className="px-4 py-3">
                      <p className="text-sm font-semibold text-card-foreground">{row.title || row.portal}</p>
                      <p className="text-xs text-muted-foreground">{row.sourceUrl}</p>
                      <p className="text-xs text-muted-foreground">
                        Atualizado: {formatDateTime(row.updatedAt)}
                      </p>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="h-9 rounded-xl border border-input/90 bg-white px-2 text-sm"
                        value={draft.status}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: {
                              ...draft,
                              status: event.target.value as MonitoringItemStatus
                            }
                          }))
                        }
                      >
                        <option value="ACTIVE">Ativo</option>
                        <option value="PAUSED">Pausado</option>
                        <option value="ERROR">Erro</option>
                        <option value="EXPIRED">Expirado</option>
                        <option value="ARCHIVED">Arquivado</option>
                      </select>
                    </td>
                    <td className="px-4 py-3">
                      <select
                        className="h-9 rounded-xl border border-input/90 bg-white px-2 text-sm"
                        value={draft.priority}
                        onChange={(event) =>
                          setDraftById((current) => ({
                            ...current,
                            [row.id]: {
                              ...draft,
                              priority: event.target.value as MonitoringPriority
                            }
                          }))
                        }
                      >
                        <option value="LOW">Baixa</option>
                        <option value="MEDIUM">Média</option>
                        <option value="HIGH">Alta</option>
                        <option value="CRITICAL">Crítica</option>
                      </select>
                    </td>
                    <td className="px-4 py-3 text-sm text-muted-foreground">
                      <p>{row.portalConnection.provider}</p>
                      <p className="text-xs text-muted-foreground">{row.portalConnection.status}</p>
                    </td>
                    <td className="px-4 py-3">
                      <p className="text-sm text-card-foreground">{row.user.name}</p>
                      <p className="text-xs text-muted-foreground">{row.user.email}</p>
                    </td>
                    <td className="px-4 py-3">
                      <div className="flex flex-wrap gap-2">
                        <Button size="sm" disabled={loadingId === row.id} onClick={() => saveItem(row.id)}>
                          {loadingId === row.id ? "Salvando..." : "Salvar"}
                        </Button>
                        <Button
                          size="sm"
                          variant="outline"
                          disabled={loadingId === row.id}
                          onClick={() => runItemNow(row.id)}
                        >
                          Executar agora
                        </Button>
                        <Button
                          size="sm"
                          variant="destructive"
                          disabled={loadingId === row.id}
                          onClick={() => deleteItem(row.id)}
                        >
                          Excluir
                        </Button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {message ? (
        <div
          className={
            messageTone === "success"
              ? "rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700"
              : "rounded-xl border border-rose-300/70 bg-rose-50 px-3 py-2 text-sm text-rose-700"
          }
        >
          {message}
        </div>
      ) : null}
    </div>
  );
}
