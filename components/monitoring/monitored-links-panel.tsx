"use client";

import { useCallback, useEffect, useState } from "react";
import { ExternalLink, Loader2, Pause, Play, Plus, Trash2, X } from "lucide-react";

import { Button } from "@/components/ui/button";

// ─── Types ────────────────────────────────────────────────────────────────────

interface MonitoredLink {
  id: string;
  portal: string;
  url: string;
  label: string;
  status: "active" | "paused" | "error" | "waiting_agent" | "monitoring";
  lastCheckedAt: string | null;
  lastMessageAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function MonitoredLinksPanel() {
  const [links, setLinks] = useState<MonitoredLink[]>([]);
  const [loading, setLoading] = useState(true);
  const [showAddModal, setShowAddModal] = useState(false);
  const [actionLoading, setActionLoading] = useState<string | null>(null);

  const fetchLinks = useCallback(async () => {
    try {
      const res = await fetch("/api/monitoring/links");
      if (res.ok) {
        const data = await res.json();
        setLinks(data.links || []);
      }
    } catch {
      // silent
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    fetchLinks();
  }, [fetchLinks]);

  const handlePause = async (id: string) => {
    setActionLoading(id);
    try {
      await fetch("/api/monitoring/links", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: "paused" }),
      });
      await fetchLinks();
    } finally {
      setActionLoading(null);
    }
  };

  const handleReactivate = async (id: string) => {
    setActionLoading(id);
    try {
      await fetch("/api/monitoring/links", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, status: "active" }),
      });
      await fetchLinks();
    } finally {
      setActionLoading(null);
    }
  };

  const handleDelete = async (id: string) => {
    if (!confirm("Excluir este link? O monitor local deixará de acompanhá-lo.")) return;
    setActionLoading(id);
    try {
      await fetch("/api/monitoring/links", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id }),
      });
      await fetchLinks();
    } finally {
      setActionLoading(null);
    }
  };

  const getStatusBadge = (status: string) => {
    const map: Record<string, { label: string; className: string }> = {
      active: { label: "Ativo", className: "border-success/30 bg-success/10 text-success" },
      paused: { label: "Pausado", className: "border-primary/20 bg-primary/5 text-primary" },
      error: { label: "Erro", className: "border-destructive/30 bg-destructive/10 text-destructive" },
      waiting_agent: { label: "Aguardando monitor", className: "border-warning/30 bg-warning/10 text-warning-foreground" },
      monitoring: { label: "Monitorando", className: "border-success/30 bg-success/10 text-success" },
    };
    const badge = map[status] || map.active;
    return (
      <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${badge.className}`}>
        {badge.label}
      </span>
    );
  };

  const formatUrl = (url: string) => {
    try {
      const parsed = new URL(url);
      const path = parsed.pathname.length > 40 ? parsed.pathname.slice(0, 40) + "..." : parsed.pathname;
      return `${parsed.hostname}${path}`;
    } catch {
      return url.slice(0, 60);
    }
  };

  const formatDate = (dateStr: string | null) => {
    if (!dateStr) return "—";
    try {
      return new Date(dateStr).toLocaleString("pt-BR", {
        day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit",
      });
    } catch {
      return "—";
    }
  };

  return (
    <div className="space-y-4">
      {/* Header */}
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-neutral-900">Links monitorados</h3>
          <p className="text-xs text-neutral-500">
            Cadastre links de sessão BLL/BNC. O monitor local receberá e acompanhará automaticamente.
          </p>
        </div>
        <Button size="sm" onClick={() => setShowAddModal(true)} className="gap-1.5">
          <Plus className="h-3.5 w-3.5" />
          Adicionar link
        </Button>
      </div>

      {/* Links list */}
      {loading ? (
        <div className="flex items-center justify-center py-8">
          <Loader2 className="h-5 w-5 animate-spin text-neutral-500" />
        </div>
      ) : links.length === 0 ? (
        <div className="rounded-xl border border-dashed border-neutral-200 bg-white px-6 py-8 text-center">
          <p className="text-sm font-medium text-neutral-900">Nenhum link cadastrado</p>
          <p className="mt-1 text-xs text-neutral-500">
            Cadastre links de sessão BLL ou BNC para o monitor local acompanhar automaticamente.
          </p>
          <Button size="sm" variant="outline" onClick={() => setShowAddModal(true)} className="mt-3 gap-1.5">
            <Plus className="h-3.5 w-3.5" />
            Adicionar link
          </Button>
        </div>
      ) : (
        <div className="divide-y divide-border rounded-xl border border-neutral-200 bg-white">
          {links.map((link) => (
            <div key={link.id} className="flex items-center gap-3 px-4 py-3">
              {/* Portal badge */}
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-neutral-100 text-xs font-bold uppercase text-neutral-500">
                {link.portal}
              </span>

              {/* Info */}
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-2">
                  <span className="truncate text-sm font-medium text-neutral-900">
                    {link.label || formatUrl(link.url)}
                  </span>
                  {getStatusBadge(link.status)}
                </div>
                <div className="mt-0.5 flex items-center gap-3 text-xs text-neutral-500">
                  <span className="truncate">{formatUrl(link.url)}</span>
                  {link.lastCheckedAt && (
                    <span>Verificado: {formatDate(link.lastCheckedAt)}</span>
                  )}
                  {link.lastMessageAt && (
                    <span>Msg: {formatDate(link.lastMessageAt)}</span>
                  )}
                </div>
              </div>

              {/* Actions */}
              <div className="flex shrink-0 items-center gap-1">
                <button
                  onClick={() => window.open(link.url, "_blank")}
                  className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
                  title="Abrir sessão"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                {link.status === "active" || link.status === "monitoring" ? (
                  <button
                    onClick={() => handlePause(link.id)}
                    disabled={actionLoading === link.id}
                    className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50"
                    title="Pausar"
                  >
                    <Pause className="h-3.5 w-3.5" />
                  </button>
                ) : link.status === "paused" ? (
                  <button
                    onClick={() => handleReactivate(link.id)}
                    disabled={actionLoading === link.id}
                    className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900 disabled:opacity-50"
                    title="Reativar"
                  >
                    <Play className="h-3.5 w-3.5" />
                  </button>
                ) : null}
                <button
                  onClick={() => handleDelete(link.id)}
                  disabled={actionLoading === link.id}
                  className="rounded-md p-1.5 text-neutral-500 hover:bg-neutral-100 hover:text-destructive disabled:opacity-50"
                  title="Excluir"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Add Modal */}
      {showAddModal && (
        <AddLinkModal
          onClose={() => setShowAddModal(false)}
          onSaved={() => {
            setShowAddModal(false);
            fetchLinks();
          }}
        />
      )}
    </div>
  );
}

// ─── Add Link Modal ───────────────────────────────────────────────────────────

function AddLinkModal({ onClose, onSaved }: { onClose: () => void; onSaved: () => void }) {
  const [portal, setPortal] = useState<"bll" | "bnc">("bll");
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [companyCnpj, setCompanyCnpj] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");

  const handleSave = async () => {
    if (!url.trim()) {
      setError("URL é obrigatória.");
      return;
    }

    // Basic URL validation
    try {
      const parsed = new URL(url.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) {
        setError("URL deve usar http ou https.");
        return;
      }
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host === "0.0.0.0") {
        setError("URL inválida.");
        return;
      }
    } catch {
      setError("URL inválida. Verifique o formato.");
      return;
    }

    setSaving(true);
    setError("");

    try {
      const res = await fetch("/api/monitoring/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal,
          url: url.trim(),
          label: label.trim() || undefined,
          companyCnpj: companyCnpj.trim() || undefined,
        }),
      });

      const data = await res.json();
      if (data.ok) {
        onSaved();
      } else {
        setError(data.error || "Erro ao salvar link.");
      }
    } catch {
      setError("Erro de conexão. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div className="w-full max-w-md rounded-2xl border border-neutral-200 bg-white p-6 shadow-xl">
        {/* Header */}
        <div className="mb-5 flex items-center justify-between">
          <h3 className="text-base font-semibold text-neutral-900">Adicionar link BLL/BNC</h3>
          <button onClick={onClose} className="rounded-md p-1 text-neutral-500 hover:text-neutral-900">
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Form */}
        <div className="space-y-4">
          {/* Portal */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-900">Portal</label>
            <div className="flex gap-2">
              <button
                onClick={() => setPortal("bll")}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  portal === "bll"
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-neutral-200 text-neutral-500 hover:border-primary/40"
                }`}
              >
                BLL Compras
              </button>
              <button
                onClick={() => setPortal("bnc")}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  portal === "bnc"
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-neutral-200 text-neutral-500 hover:border-primary/40"
                }`}
              >
                BNC Compras
              </button>
            </div>
          </div>

          {/* URL */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-900">Link da sessão</label>
            <input
              type="url"
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
              autoFocus
            />
          </div>

          {/* Label */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-900">
              Nome/apelido <span className="text-neutral-500">(opcional)</span>
            </label>
            <input
              type="text"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              placeholder="Ex: Pregão 123/2024 - Material de escritório"
              className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>

          {/* CNPJ */}
          <div>
            <label className="mb-1.5 block text-xs font-medium text-neutral-900">
              CNPJ vinculado <span className="text-neutral-500">(opcional)</span>
            </label>
            <input
              type="text"
              value={companyCnpj}
              onChange={(e) => setCompanyCnpj(e.target.value)}
              placeholder="00.000.000/0000-00"
              className="w-full rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2 text-sm outline-none focus:border-primary focus:ring-1 focus:ring-primary/20"
            />
          </div>

          {/* Error */}
          {error && (
            <p className="text-xs font-medium text-destructive">{error}</p>
          )}

          {/* Actions */}
          <div className="flex items-center justify-end gap-2 pt-2">
            <Button variant="outline" size="sm" onClick={onClose} disabled={saving}>
              Cancelar
            </Button>
            <Button size="sm" onClick={handleSave} disabled={saving}>
              {saving ? (
                <>
                  <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />
                  Salvando...
                </>
              ) : (
                "Salvar link"
              )}
            </Button>
          </div>

          <p className="text-xs text-neutral-500">
            O monitor local receberá este link automaticamente e iniciará o acompanhamento.
          </p>
        </div>
      </div>
    </div>
  );
}
