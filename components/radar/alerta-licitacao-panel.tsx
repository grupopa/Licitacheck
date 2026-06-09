"use client";

import { useState, useEffect } from "react";
import {
  Search,
  Loader2,
  RefreshCw,
  Satellite,
  Calendar,
  ExternalLink,
  MapPin,
  Building2,
  AlertCircle,
  CheckCircle,
  XCircle,
  ChevronLeft,
  ChevronRight,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface AlertaLicitacaoItem {
  id_licitacao: number;
  uf: string;
  municipio: string;
  orgao: string;
  tipo: string;
  id_tipo: string;
  titulo: string;
  objeto: string;
  abertura_datetime: string;
  processo: string;
  link: string;
  linkExterno: string;
  palavra_chave: string;
}

interface AlertaLicitacaoSearchResult {
  totalLicitacoes: number;
  paginas: number;
  licitacoes: AlertaLicitacaoItem[];
  erros: Array<{ codigo: number; descricao: string }>;
  executionMs: number;
}

interface AlertaLicitacaoSyncResult {
  success: boolean;
  totalLicitacoes: number;
  licitacoesEncontradas: number;
  publicationsSaved: number;
  duplicatesSkipped: number;
  erros: Array<{ codigo: number; descricao: string }>;
  executionMs: number;
}

interface GazetteHealth {
  source: string;
  enabled: boolean;
  apiBaseUrl?: string;
  requiresCredentials?: boolean;
  status?: string;
  note?: string;
  responseMs?: number;
}

const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO",
];

function AlertaCard({ item }: { item: AlertaLicitacaoItem }) {
  return (
    <Card className="hover:border-border/60">
      <CardContent className="pt-4">
        <div className="flex items-start justify-between gap-3 mb-2">
          <div className="flex items-center gap-2 min-w-0 flex-wrap">
            <Badge variant="warning" className="text-xs">
              <Satellite className="w-3 h-3 mr-1" />
              Alerta Licitação
            </Badge>
            {item.tipo && (
              <Badge variant="outline" className="text-xs">
                {item.tipo}
              </Badge>
            )}
          </div>
          {item.palavra_chave && (
            <span className="text-xs text-amber-400 border border-amber-500/30 rounded-full px-2 py-0.5 bg-amber-500/10 flex-shrink-0 max-w-40 truncate">
              {item.palavra_chave}
            </span>
          )}
        </div>

        <p className="text-sm font-medium text-foreground mb-2 line-clamp-2">
          {item.titulo}
        </p>
        {item.objeto && item.objeto !== item.titulo && (
          <p className="text-xs text-muted-foreground mb-2 line-clamp-2">{item.objeto}</p>
        )}

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground mb-3">
          <span className="flex items-center gap-1">
            <Building2 className="w-3 h-3" />
            {item.orgao}
          </span>
          <span className="flex items-center gap-1">
            <MapPin className="w-3 h-3" />
            {item.uf} · {item.municipio}
          </span>
          {item.abertura_datetime && (
            <span className="flex items-center gap-1">
              <Calendar className="w-3 h-3" />
              {new Date(item.abertura_datetime).toLocaleDateString("pt-BR")}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2">
          {item.linkExterno && (
            <a
              href={item.linkExterno}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <ExternalLink className="w-3 h-3" />
              Origem
            </a>
          )}
          {item.link && (
            <a
              href={item.link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 text-xs text-primary hover:underline"
            >
              <ExternalLink className="w-3 h-3" />
              Processo
            </a>
          )}
        </div>
      </CardContent>
    </Card>
  );
}

export function AlertaLicitacaoPanel() {
  const [activeTab, setActiveTab] = useState<"busca" | "saude">("busca");
  const [keyword, setKeyword] = useState("");
  const [uf, setUf] = useState("");
  const [modalidade, setModalidade] = useState("");
  const [result, setResult] = useState<AlertaLicitacaoSearchResult | null>(null);
  const [syncResult, setSyncResult] = useState<AlertaLicitacaoSyncResult | null>(null);
  const [page, setPage] = useState(1);
  const [loading, setLoading] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSearch(pageNum?: number) {
    const targetPage = pageNum ?? 1;
    setLoading(true);
    setError(null);
    setSyncResult(null);
    try {
      const params = new URLSearchParams();
      if (keyword.trim()) params.set("palavra_chave", keyword.trim());
      if (uf) params.set("uf", uf);
      if (modalidade.trim()) params.set("modalidade", modalidade.trim());
      params.set("pagina", String(targetPage));
      params.set("licitacoesPorPagina", "10");

      const res = await fetch(`/api/radar/alerta/search?${params.toString()}`);
      if (!res.ok) throw new Error("Falha ao buscar licitacoes.");

      const data = (await res.json()) as AlertaLicitacaoSearchResult;
      setResult(data);
      setPage(targetPage);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  function handleSearchSubmit(e: React.FormEvent) {
    e.preventDefault();
    handleSearch(1);
  }

  async function handleSync() {
    setSyncing(true);
    setError(null);
    try {
      const res = await fetch("/api/radar/alerta/sync", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          uf: uf || undefined,
          palavra_chave: keyword.trim() || undefined,
          modalidade: modalidade.trim() || undefined,
          licitacoesPorPagina: 20,
          maxPages: 3,
        }),
      });

      const data = (await res.json()) as AlertaLicitacaoSyncResult;
      setSyncResult(data);

      if (data.success) {
        toast.success(`${data.publicationsSaved} licitacoes sincronizadas.`);
      } else {
        toast.error("Falha na sincronizacao.");
      }
    } catch (err: any) {
      setError(err.message);
    } finally {
      setSyncing(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="rounded-3xl border border-border/20 bg-card p-5">
        <h2 className="text-lg font-semibold text-foreground mb-4">Alerta Licitação</h2>

        <div className="flex items-center gap-1 mb-6 border-b border-border">
          <button
            onClick={() => setActiveTab("busca")}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors",
              activeTab === "busca"
                ? "text-primary border-primary"
                : "text-muted-foreground border-transparent hover:text-foreground"
            )}
          >
            <Search className="w-4 h-4" />
            Busca
          </button>
          <button
            onClick={() => setActiveTab("saude")}
            className={cn(
              "flex items-center gap-2 px-4 py-2.5 text-sm font-medium border-b-2 transition-colors",
              activeTab === "saude"
                ? "text-primary border-primary"
                : "text-muted-foreground border-transparent hover:text-foreground"
            )}
          >
            <AlertCircle className="w-4 h-4" />
            Saúde
          </button>
        </div>

        {activeTab === "busca" && (
          <>
            <form onSubmit={handleSearchSubmit} className="mb-6">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-4">
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">
                    Palavra-chave
                  </label>
                  <Input
                    value={keyword}
                    onChange={(e) => setKeyword(e.target.value)}
                    placeholder="busca por palavras..."
                    className="text-sm"
                  />
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">UF</label>
                  <select
                    value={uf}
                    onChange={(e) => setUf(e.target.value)}
                    className="flex h-11 w-full rounded-xl border border-border bg-card px-4 py-2 text-sm file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-muted-foreground focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring"
                  >
                    <option value="">Todas</option>
                    {UFS.map((u) => (
                      <option key={u} value={u}>
                        {u}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="text-xs text-muted-foreground mb-1.5 block">
                    Modalidade
                  </label>
                  <Input
                    value={modalidade}
                    onChange={(e) => setModalidade(e.target.value)}
                    placeholder="ex: PREGAO_ELETRONICO"
                    className="text-sm"
                  />
                </div>
              </div>
              <div className="flex gap-3">
                <Button type="submit" disabled={loading} size="sm">
                  {loading ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1" />
                  ) : (
                    <Search className="w-4 h-4 mr-1" />
                  )}
                  Buscar
                </Button>
                <Button
                  type="button"
                  variant="secondary"
                  size="sm"
                  onClick={handleSync}
                  disabled={syncing}
                >
                  {syncing ? (
                    <Loader2 className="w-4 h-4 animate-spin mr-1" />
                  ) : (
                    <RefreshCw className="w-4 h-4 mr-1" />
                  )}
                  Sincronizar
                </Button>
              </div>
            </form>

            {error && (
              <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg px-4 py-3 text-sm mb-6">
                {error}
              </div>
            )}

            {syncResult && (
              <div
                className={cn(
                  "border rounded-lg px-4 py-3 text-sm mb-6",
                  syncResult.success
                    ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                    : "bg-red-500/10 border-red-500/30 text-red-400"
                )}
              >
                {syncResult.success
                  ? `Sincronizado: ${syncResult.publicationsSaved} salvos, ${syncResult.duplicatesSkipped} duplicados. Total API: ${syncResult.totalLicitacoes}`
                  : `Erro: ${syncResult.erros.map((e) => e.descricao).join("; ")}`}
              </div>
            )}

            {result && (
              <>
                <div className="flex flex-wrap items-center gap-3 mb-4">
                  <span className="text-sm text-muted-foreground">
                    Total: {result.totalLicitacoes} licitações · Página {page} de{" "}
                    {result.paginas}
                  </span>
                  {result.erros.length > 0 && (
                    <span className="text-sm text-amber-400">
                      Avisos: {result.erros.map((e) => e.descricao).join("; ")}
                    </span>
                  )}
                </div>

                <div className="space-y-3">
                  {result.licitacoes.map((item) => (
                    <AlertaCard key={item.id_licitacao} item={item} />
                  ))}
                  {result.licitacoes.length === 0 && (
                    <p className="text-sm text-muted-foreground text-center py-8">
                      Nenhuma licitação encontrada.
                    </p>
                  )}
                </div>

                {result.paginas > 1 && (
                  <div className="flex items-center justify-center gap-3 mt-6">
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSearch(page - 1)}
                      disabled={page <= 1}
                    >
                      <ChevronLeft className="w-4 h-4" />
                    </Button>
                    <span className="text-sm text-muted-foreground">
                      Página {page} de {result.paginas}
                    </span>
                    <Button
                      variant="outline"
                      size="sm"
                      onClick={() => handleSearch(page + 1)}
                      disabled={page >= result.paginas}
                    >
                      <ChevronRight className="w-4 h-4" />
                    </Button>
                  </div>
                )}
              </>
            )}
          </>
        )}

        {activeTab === "saude" && <AlertaHealthTab />}
      </div>
    </div>
  );
}

function AlertaHealthTab() {
  const [health, setHealth] = useState<GazetteHealth | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  async function loadHealth() {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/radar/alerta/health");
      if (!res.ok) throw new Error("Falha ao verificar saude.");
      const data = (await res.json()) as GazetteHealth;
      setHealth(data);
    } catch (err: any) {
      setError(err.message);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadHealth();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (loading) {
    return (
      <div className="flex justify-center py-12">
        <Loader2 className="w-6 h-6 text-primary animate-spin" />
      </div>
    );
  }

  if (error) {
    return (
      <div className="bg-red-500/10 border border-red-500/30 text-red-400 rounded-lg px-4 py-3 text-sm">
        {error}
      </div>
    );
  }

  if (!health) return null;

  const statusIcon =
    health.status === "ok" ? (
      <CheckCircle className="w-5 h-5 text-emerald-400" />
    ) : health.status === "degraded" ? (
      <AlertCircle className="w-5 h-5 text-amber-400" />
    ) : health.status === "disabled" ? (
      <AlertCircle className="w-5 h-5 text-muted-foreground" />
    ) : (
      <XCircle className="w-5 h-5 text-red-400" />
    );

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between p-4 border border-border rounded-xl">
        <div className="flex items-center gap-3">
          {statusIcon}
          <div>
            <div className="flex items-center gap-2">
              <Badge variant="warning" className="text-xs">
                <Satellite className="w-3 h-3 mr-1" />
                Alerta Licitação
              </Badge>
              <span
                className={cn(
                  "text-xs",
                  health.enabled ? "text-emerald-400" : "text-muted-foreground"
                )}
              >
                {health.enabled ? "Ativo" : "Inativo"}
              </span>
            </div>
            {health.apiBaseUrl && (
              <p className="text-xs text-muted-foreground mt-1">
                {health.apiBaseUrl}
              </p>
            )}
            {health.note && (
              <p className="text-xs text-muted-foreground mt-0.5">
                {health.note}
              </p>
            )}
          </div>
        </div>
        <div className="text-xs text-muted-foreground">
          {health.responseMs ? `${health.responseMs}ms` : null}
        </div>
      </div>

      <Button variant="outline" size="sm" onClick={loadHealth} disabled={loading}>
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin mr-1" />
        ) : (
          <RefreshCw className="w-4 h-4 mr-1" />
        )}
        Verificar novamente
      </Button>
    </div>
  );
}
