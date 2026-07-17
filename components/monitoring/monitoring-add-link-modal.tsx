"use client";

import { useState } from "react";
import { AlertTriangle, Link2, X } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// ─── Types ────────────────────────────────────────────────────────────────────

interface Props {
  open: boolean;
  onClose: () => void;
  onSuccess: () => void;
}

// ─── Component ────────────────────────────────────────────────────────────────

export function AddMonitoredLinkModal({ open, onClose, onSuccess }: Props) {
  const [portal, setPortal] = useState<"bll" | "bnc">("bll");
  const [url, setUrl] = useState("");
  const [label, setLabel] = useState("");
  const [cnpj, setCnpj] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!open) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    // Client-side validation
    if (!url.trim()) {
      setError("Informe a URL do link.");
      return;
    }

    try {
      const parsed = new URL(url.trim());
      if (!["http:", "https:"].includes(parsed.protocol)) {
        setError("Apenas URLs http ou https sao permitidas.");
        return;
      }
      const host = parsed.hostname.toLowerCase();
      if (host === "localhost" || host === "127.0.0.1" || host.startsWith("192.168.") || host.startsWith("10.")) {
        setError("URLs locais não são permitidas.");
        return;
      }
    } catch {
      setError("URL invalida. Verifique o formato.");
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/monitoring/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          portal,
          url: url.trim(),
          label: label.trim() || undefined,
          companyCnpj: cnpj.trim() || undefined,
        }),
      });
      const data = await res.json();

      if (data.ok || res.ok) {
        // Reset form
        setUrl("");
        setLabel("");
        setCnpj("");
        setPortal("bll");
        onSuccess();
      } else {
        setError(data.error || "Erro ao salvar link. Tente novamente.");
      }
    } catch {
      setError("Erro de conexao. Tente novamente.");
    } finally {
      setSaving(false);
    }
  };

  const handleClose = () => {
    setError(null);
    setUrl("");
    setLabel("");
    setCnpj("");
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center">
      {/* Backdrop */}
      <div className="absolute inset-0 bg-black/50" onClick={handleClose} />

      {/* Modal */}
      <div className="relative w-full max-w-md rounded-xl border border-neutral-200 bg-white p-6 shadow-xl">
        {/* Close button */}
        <button
          onClick={handleClose}
          className="absolute right-4 top-4 rounded-md p-1 text-neutral-500 hover:bg-neutral-100 hover:text-neutral-900"
        >
          <X className="h-4 w-4" />
        </button>

        {/* Header */}
        <div className="flex items-center gap-3">
          <div className="flex h-10 w-10 items-center justify-center rounded-lg bg-primary/10">
            <Link2 className="h-5 w-5 text-primary" />
          </div>
          <div>
            <h2 className="text-lg font-semibold text-neutral-900">Adicionar link</h2>
            <p className="text-xs text-neutral-500">
              Cadastre um link de sessao BLL ou BNC para monitoramento.
            </p>
          </div>
        </div>

        {/* Form */}
        <form onSubmit={handleSubmit} className="mt-6 space-y-4">
          {/* Portal selector */}
          <div>
            <Label className="text-xs font-medium">Portal</Label>
            <div className="mt-1.5 flex gap-2">
              <button
                type="button"
                onClick={() => setPortal("bll")}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  portal === "bll"
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-neutral-200 text-neutral-500 hover:bg-neutral-100"
                }`}
              >
                BLL Compras
              </button>
              <button
                type="button"
                onClick={() => setPortal("bnc")}
                className={`flex-1 rounded-lg border px-3 py-2 text-sm font-medium transition-colors ${
                  portal === "bnc"
                    ? "border-primary bg-primary/5 text-primary"
                    : "border-neutral-200 text-neutral-500 hover:bg-neutral-100"
                }`}
              >
                BNC Compras
              </button>
            </div>
          </div>

          {/* URL */}
          <div>
            <Label htmlFor="link-url" className="text-xs font-medium">
              Link da sessao *
            </Label>
            <Input
              id="link-url"
              type="url"
              placeholder="https://licitacoes.bll.org.br/..."
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              className="mt-1.5"
              required
            />
            <p className="mt-1 text-xs text-neutral-500">
              Cole a URL completa da pagina de mensagens da licitacao.
            </p>
          </div>

          {/* Label */}
          <div>
            <Label htmlFor="link-label" className="text-xs font-medium">
              Nome/apelido
            </Label>
            <Input
              id="link-label"
              type="text"
              placeholder="Ex: Pregao 001/2026 - Prefeitura X"
              value={label}
              onChange={(e) => setLabel(e.target.value)}
              className="mt-1.5"
            />
          </div>

          {/* CNPJ */}
          <div>
            <Label htmlFor="link-cnpj" className="text-xs font-medium">
              CNPJ vinculado (opcional)
            </Label>
            <Input
              id="link-cnpj"
              type="text"
              placeholder="00.000.000/0000-00"
              value={cnpj}
              onChange={(e) => setCnpj(e.target.value)}
              className="mt-1.5"
            />
          </div>

          {/* Error */}
          {error && (
            <div className="flex items-start gap-2 rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2">
              <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-destructive" />
              <p className="text-xs text-destructive">{error}</p>
            </div>
          )}

          {/* Info */}
          <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-3 py-2">
            <p className="text-xs text-neutral-500">
              Apos salvar, o link sera enviado ao monitor local na proxima sincronizacao.
              O status mudara para &ldquo;Monitorando&rdquo; quando o monitor confirmar o recebimento.
            </p>
          </div>

          {/* Actions */}
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={handleClose}>
              Cancelar
            </Button>
            <Button type="submit" size="sm" disabled={saving}>
              {saving ? "Salvando..." : "Salvar link"}
            </Button>
          </div>
        </form>
      </div>
    </div>
  );
}
