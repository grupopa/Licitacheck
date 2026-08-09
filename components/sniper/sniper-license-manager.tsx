"use client";

import { useCallback, useEffect, useState } from "react";
import {
  AlertCircle,
  Bot,
  Check,
  Copy,
  Download,
  KeyRound,
  Loader2,
  Plus,
  ShieldCheck,
  Trash2
} from "lucide-react";
import { toast } from "sonner";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SectionCard } from "@/components/workspace/ops-components";
import { cn } from "@/lib/utils";

type ApiKeyRow = {
  id: string;
  name: string;
  scopes: string[];
  createdAt: string;
  lastUsedAt: string | null;
  expiresAt: string | null;
  isActive: boolean;
};

export function SniperLicenseManager({ extensionStoreUrl }: { extensionStoreUrl: string | null }) {
  const [keys, setKeys] = useState<ApiKeyRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [name, setName] = useState("");
  const [creating, setCreating] = useState(false);
  const [newKey, setNewKey] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [revokingId, setRevokingId] = useState<string | null>(null);

  const loadKeys = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch("/api/api-keys", { cache: "no-store" });
      const payload = (await res.json().catch(() => null)) as { ok?: boolean; keys?: ApiKeyRow[] } | null;
      if (!res.ok || !payload?.ok) {
        throw new Error("Não foi possível carregar as chaves.");
      }
      setKeys(payload.keys ?? []);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao carregar chaves.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadKeys();
  }, [loadKeys]);

  async function handleCreate(event: React.FormEvent) {
    event.preventDefault();
    const trimmed = name.trim();
    if (trimmed.length < 3) {
      toast.error("Dê um nome com pelo menos 3 caracteres.");
      return;
    }
    setCreating(true);
    setNewKey(null);
    setCopied(false);
    try {
      const res = await fetch("/api/api-keys", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: trimmed, scopes: ["sniper:read", "sniper:write"] })
      });
      const payload = (await res.json().catch(() => null)) as {
        ok?: boolean;
        key?: string;
        id?: string;
        error?: string;
      } | null;
      if (!res.ok || !payload?.ok || !payload.key) {
        throw new Error(payload?.error ?? "Falha ao gerar chave.");
      }
      setNewKey(payload.key);
      setName("");
      toast.success("Chave gerada. Copie agora — ela não será exibida novamente.");
      void loadKeys();
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao gerar chave.");
    } finally {
      setCreating(false);
    }
  }

  async function handleCopy() {
    if (!newKey) return;
    try {
      await navigator.clipboard.writeText(newKey);
      setCopied(true);
      toast.success("Chave copiada.");
      setTimeout(() => setCopied(false), 2200);
    } catch {
      toast.error("Não foi possível copiar. Selecione manualmente.");
    }
  }

  async function handleRevoke(keyId: string, keyName: string) {
    const confirmed = window.confirm(`Revogar a chave "${keyName}"? A extensão Sniper Comprasnet que usar essa chave passará a operar em modo visual (sniper desarmado).`);
    if (!confirmed) return;
    setRevokingId(keyId);
    try {
      const res = await fetch(`/api/api-keys?id=${encodeURIComponent(keyId)}`, { method: "DELETE" });
      const payload = (await res.json().catch(() => null)) as { ok?: boolean } | null;
      if (!res.ok || !payload?.ok) {
        throw new Error("Falha ao revogar chave.");
      }
      setKeys((prev) => prev.filter((k) => k.id !== keyId));
      toast.success(`Chave "${keyName}" revogada.`);
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Falha ao revogar chave.");
    } finally {
      setRevokingId(null);
    }
  }

  return (
    <div className="space-y-6">
      <InstallExtensionCard storeUrl={extensionStoreUrl} />
      <LicenseExplainer />

      {newKey ? (
        <SectionCard
          title="Chave gerada"
          subtitle="Copie e cole no campo API Key do painel lateral da extensão Sniper Comprasnet. Esta é a única vez que a chave é exibida."
        >
          <div className="space-y-3">
            <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
              <code className="flex-1 break-all rounded-xl border border-amber-200 bg-amber-50 px-3 py-2.5 font-mono text-sm text-amber-900">
                {newKey}
              </code>
              <Button onClick={handleCopy} variant="default" className="shrink-0">
                {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                {copied ? "Copiada" : "Copiar"}
              </Button>
            </div>
            <div className="flex items-start gap-2 rounded-xl border border-amber-200/70 bg-amber-50/60 px-3 py-2.5 text-sm text-amber-800">
              <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" />
              <p>Por segurança, a chave é armazenada apenas como hash. Se você perder esta chave, será preciso revogar e gerar uma nova.</p>
            </div>
            <Button variant="ghost" size="sm" onClick={() => setNewKey(null)}>
              Fechar
            </Button>
          </div>
        </SectionCard>
      ) : null}

      <SectionCard
        title="Gerar nova licença"
        subtitle="Cada chave autoriza a extensão Sniper Comprasnet a baixar presets e enviar relatórios de disputa."
        actions={null}
      >
        <form onSubmit={handleCreate} className="flex flex-col gap-3 sm:flex-row sm:items-end">
          <div className="flex-1 space-y-1.5">
            <label htmlFor="api-key-name" className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
              Identificação da chave
            </label>
            <Input
              id="api-key-name"
              value={name}
              onChange={(event) => setName(event.target.value)}
              placeholder="Ex.: Equipe Compras — Notebook"
              maxLength={80}
              disabled={creating}
            />
          </div>
          <Button type="submit" disabled={creating} className="gap-2">
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            Gerar chave
          </Button>
        </form>
      </SectionCard>

      <SectionCard
        title="Chaves ativas"
        subtitle="Chaves válidas liberam o robô de lances na extensão. Revogar desarma o sniper imediatamente."
        actions={null}
      >
        {loading ? (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" />
            Carregando chaves...
          </div>
        ) : keys.length === 0 ? (
          <EmptyKeys />
        ) : (
          <div className="space-y-3">
            {keys.map((key) => (
              <KeyRow
                key={key.id}
                row={key}
                revoking={revokingId === key.id}
                onRevoke={() => handleRevoke(key.id, key.name)}
              />
            ))}
          </div>
        )}
      </SectionCard>
    </div>
  );
}

function InstallExtensionCard({ storeUrl }: { storeUrl: string | null }) {
  return (
    <div className="rounded-2xl border border-border/80 bg-background p-5 shadow-sm">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-start gap-3">
          <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-blue-50 text-blue-600">
            <Download className="h-5 w-5" />
          </span>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-foreground">
              Instalar a extensão Sniper Comprasnet
            </h2>
            <p className="text-sm leading-6 text-muted-foreground">
              Instale no Chrome pela Chrome Web Store, faça login no Comprasnet, abra a disputa e
              cole a chave de API abaixo no painel lateral da extensão.
            </p>
          </div>
        </div>
        {storeUrl ? (
          <Button asChild size="lg" className="shrink-0 gap-2 bg-primary text-primary-foreground hover:bg-primary/95">
            <a href={storeUrl} target="_blank" rel="noopener noreferrer">
              <Download className="h-4 w-4" />
              Adicionar ao Chrome
            </a>
          </Button>
        ) : null}
      </div>
    </div>
  );
}

function LicenseExplainer() {
  return (
    <div className="rounded-2xl border border-border/80 bg-background p-5 shadow-sm">
      <div className="flex items-start gap-3">
        <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-muted text-foreground">
          <Bot className="h-5 w-5" />
        </span>
        <div className="space-y-1">
          <h2 className="text-base font-semibold text-foreground">
            Como funciona a licença
          </h2>
          <p className="text-sm leading-7 text-muted-foreground">
            A extensão Sniper Comprasnet dispara lances milissegundo a milissegundo nas disputas do Comprasnet.
            A chave de API é a sua licença: sem uma chave ativa, a extensão opera em modo visual
            (sniper desarmado, sem disparar lances). Com uma chave válida, o robô aplica o preset
            de estrátegia configurado nesta plataforma e executa lances automáticos.
          </p>
        </div>
      </div>
    </div>
  );
}

function EmptyKeys() {
  return (
    <div className="flex flex-col items-center gap-2 rounded-xl border border-dashed border-border bg-muted px-5 py-8 text-center">
      <KeyRound className="h-6 w-6 text-muted-foreground" />
      <p className="text-sm font-medium text-foreground">Nenhuma chave ativa</p>
      <p className="text-sm text-muted-foreground">Gere uma licença acima para liberar a extensão.</p>
    </div>
  );
}

function KeyRow({
  row,
  revoking,
  onRevoke
}: {
  row: ApiKeyRow;
  revoking: boolean;
  onRevoke: () => void;
}) {
  const created = formatDate(row.createdAt);
  const lastUsed = row.lastUsedAt ? formatDate(row.lastUsedAt) : "Nunca";

  return (
    <div className="flex flex-col gap-3 rounded-xl border border-border/70 bg-background px-4 py-3.5 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0 space-y-1.5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="truncate text-sm font-semibold text-foreground">{row.name}</span>
          <Badge variant={row.isActive ? "success" : "neutral"}>
            <ShieldCheck className="h-3 w-3" />
            {row.isActive ? "Ativa" : "Revogada"}
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span>Criada em {created}</span>
          <span>Último uso: {lastUsed}</span>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {row.scopes.map((scope) => (
            <span
              key={scope}
              className="inline-flex items-center rounded-md bg-muted px-2 py-0.5 font-mono text-[11px] text-muted-foreground"
            >
              {scope}
            </span>
          ))}
        </div>
      </div>
      <Button
        variant="outline"
        size="sm"
        onClick={onRevoke}
        disabled={revoking}
        className={cn("shrink-0 gap-1.5 border-border text-muted-foreground hover:text-destructive", revoking && "opacity-60")}
      >
        {revoking ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
        Revogar
      </Button>
    </div>
  );
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat("pt-BR", {
      day: "2-digit",
      month: "2-digit",
      year: "numeric",
      hour: "2-digit",
      minute: "2-digit"
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}