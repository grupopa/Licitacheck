"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight, ExternalLink, Filter, Loader2, Search } from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/format";

type RadarOpportunity = {
  numeroControlePncp: string;
  caseName: string;
  agency: string;
  uf: string | null;
  city: string | null;
  modality: string | null;
  objectSummary: string;
  estimatedValue: number | null;
  publishedAt: string | null;
  openingAt: string | null;
  status: string | null;
  pncpUrl: string;
  processUrl: string | null;
};

type RadarSearchResponse = {
  items: RadarOpportunity[];
  total: number;
  page: number;
  pageSize: number;
};

const defaultState: RadarSearchResponse = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 20
};

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isImporting, startImportTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [daysBack, setDaysBack] = useState("45");
  const [page, setPage] = useState(1);
  const [response, setResponse] = useState<RadarSearchResponse>(defaultState);
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importingControl, setImportingControl] = useState<string | null>(null);

  const totalPages = useMemo(() => {
    if (response.pageSize <= 0) {
      return 1;
    }

    return Math.max(1, Math.ceil(response.total / response.pageSize));
  }, [response.pageSize, response.total]);

  useEffect(() => {
    fetchRadarData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page]);

  function fetchRadarData(customPage?: number) {
    setError(null);
    const selectedPage = customPage ?? page;
    const params = new URLSearchParams();

    if (query.trim()) {
      params.set("query", query.trim());
    }

    if (uf.trim()) {
      params.set("uf", uf.trim().toUpperCase());
    }

    if (city.trim()) {
      params.set("city", city.trim());
    }

    params.set("daysBack", daysBack);
    params.set("page", String(selectedPage));
    params.set("pageSize", "20");

    startTransition(async () => {
      try {
        const result = await fetch(`/api/radar/opportunities?${params.toString()}`, {
          method: "GET",
          cache: "no-store"
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as
            | { error?: string }
            | null;
          setError(payload?.error ?? "Falha ao carregar oportunidades do Radar.");
          return;
        }

        const payload = (await result.json()) as RadarSearchResponse;
        setResponse(payload);
      } catch {
        setError("Falha de comunicação ao buscar oportunidades no PNCP.");
      }
    });
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPage(1);
    fetchRadarData(1);
  }

  function handleImport(item: RadarOpportunity) {
    setImportError(null);
    setImportingControl(item.numeroControlePncp);

    startImportTransition(async () => {
      try {
        const result = await fetch("/api/radar/import", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            numeroControlePncp: item.numeroControlePncp
          })
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as
            | { error?: string }
            | null;
          setImportError(payload?.error ?? "Falha ao importar oportunidade.");
          return;
        }

        const payload = (await result.json()) as { analysisId: string };
        router.push(`/analyses/${payload.analysisId}`);
        router.refresh();
      } catch {
        setImportError("Falha de comunicação ao importar oportunidade.");
      } finally {
        setImportingControl(null);
      }
    });
  }

  return (
    <div className="space-y-5">
      <Card className="surface-strong">
        <CardHeader>
          <p className="panel-label">Filtros</p>
          <CardTitle className="mt-2 text-2xl">Buscar no PNCP</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="grid gap-4 xl:grid-cols-[1.8fr_0.5fr_0.9fr_0.6fr_auto]" onSubmit={handleSearchSubmit}>
            <div className="space-y-2">
              <Label htmlFor="radar-query">Objeto ou órgão</Label>
              <Input
                id="radar-query"
                placeholder="Ex.: notebook, software, prefeitura"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-uf">UF</Label>
              <Input
                id="radar-uf"
                placeholder="SP"
                value={uf}
                onChange={(event) => setUf(event.target.value.slice(0, 2))}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-city">Cidade</Label>
              <Input
                id="radar-city"
                placeholder="São Paulo"
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="radar-days">Janela (dias)</Label>
              <Input
                id="radar-days"
                type="number"
                min={1}
                max={365}
                value={daysBack}
                onChange={(event) => setDaysBack(event.target.value)}
              />
            </div>
            <div className="flex items-end">
              <Button type="submit" className="w-full gap-2 xl:w-auto" disabled={isPending}>
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
                Buscar
              </Button>
            </div>
          </form>

          {error ? (
            <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          {importError ? (
            <div className="mt-4 rounded-2xl border border-destructive/30 bg-destructive/5 px-4 py-3 text-sm text-destructive">
              {importError}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="surface-strong">
        <CardHeader className="flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="panel-label">Resultado</p>
            <CardTitle className="mt-2 text-2xl">Oportunidades encontradas</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground">
            {response.total} oportunidade(s) na base consultada
          </p>
        </CardHeader>
        <CardContent className="space-y-4">
          {isPending ? (
            <div className="workspace-note flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Carregando oportunidades...
            </div>
          ) : null}

          {response.items.length === 0 && !isPending ? (
            <EmptyState
              icon={Filter}
              title="Nenhuma oportunidade encontrada"
              description="Ajuste filtros de busca, UF ou janela de datas para ampliar o radar."
            />
          ) : null}

          <div className="grid gap-4 xl:grid-cols-2">
            {response.items.map((item) => (
              <article
                key={item.numeroControlePncp}
                className="rounded-[26px] border border-border/70 bg-white/85 p-5"
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="panel-label">{item.modality ?? "Modalidade não informada"}</p>
                    <h3 className="mt-2 text-xl font-semibold text-slate-900">{item.caseName}</h3>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {item.agency}
                      {item.city ? ` • ${item.city}` : ""}
                      {item.uf ? `/${item.uf}` : ""}
                    </p>
                  </div>
                  <StatusBadge status={item.status ? "MANUAL_REVIEW" : "CLEAR"} />
                </div>

                <p className="mt-4 line-clamp-4 text-sm leading-6 text-slate-700">
                  {item.objectSummary || "Objeto não informado no retorno público."}
                </p>

                <div className="mt-4 grid gap-3 sm:grid-cols-2">
                  <MetaBox label="Publicação" value={item.publishedAt ? formatDateTime(item.publishedAt) : "Não informado"} />
                  <MetaBox label="Abertura" value={item.openingAt ? formatDateTime(item.openingAt) : "Não informado"} />
                  <MetaBox label="Valor estimado" value={formatCurrency(item.estimatedValue)} />
                  <MetaBox label="Controle PNCP" value={item.numeroControlePncp} />
                </div>

                <div className="mt-5 flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <a href={item.pncpUrl} target="_blank" rel="noreferrer" className="gap-2">
                      Abrir no PNCP
                      <ExternalLink className="h-4 w-4" />
                    </a>
                  </Button>
                  {item.processUrl ? (
                    <Button asChild variant="outline" size="sm">
                      <a href={item.processUrl} target="_blank" rel="noreferrer" className="gap-2">
                        Processo eletrônico
                        <ExternalLink className="h-4 w-4" />
                      </a>
                    </Button>
                  ) : null}
                  <Button
                    size="sm"
                    className="gap-2"
                    disabled={isImporting}
                    onClick={() => handleImport(item)}
                  >
                    {isImporting && importingControl === item.numeroControlePncp ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      <ArrowRight className="h-4 w-4" />
                    )}
                    Importar para análise
                  </Button>
                </div>
              </article>
            ))}
          </div>

          {response.total > response.pageSize ? (
            <div className="flex items-center justify-between border-t border-border/70 pt-4">
              <p className="text-sm text-muted-foreground">
                Página {response.page} de {totalPages}
              </p>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={response.page <= 1 || isPending}
                  onClick={() => setPage((current) => Math.max(1, current - 1))}
                >
                  Página anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={response.page >= totalPages || isPending}
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                >
                  Próxima página
                </Button>
              </div>
            </div>
          ) : null}

          <div className="workspace-note">
            Importação automática baixa os arquivos públicos do PNCP, processa PDF/TXT e tenta ler
            compactados (.zip/.rar/.7z) quando o utilitário 7z está disponível no servidor.
          </div>
          <p className="text-xs text-muted-foreground">
            O Radar não substitui validação jurídica. Use como triagem comercial e técnica inicial.
          </p>
          <p className="text-xs text-muted-foreground">
            Consulte também <Link href="/analyses/new" className="text-primary underline-offset-4 hover:underline">Nova análise manual</Link> quando você já tiver edital e dados completos.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function MetaBox({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] border border-border/70 bg-secondary/25 px-3 py-3">
      <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-sm text-slate-800">{value}</p>
    </div>
  );
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Sem estimativa";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  }).format(value);
}
