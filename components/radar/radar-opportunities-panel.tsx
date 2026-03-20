"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { ArrowRight, ExternalLink, Filter, Loader2, Search } from "lucide-react";
import { useRouter } from "next/navigation";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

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
  pageSize: 12
};

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isImporting, startImportTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [daysBack, setDaysBack] = useState("21");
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
    params.set("pageSize", "12");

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
    <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
      <Card className="surface-strong xl:sticky xl:top-20 xl:h-fit">
        <CardHeader className="pb-3">
          <p className="panel-label">Filtros</p>
          <CardTitle className="mt-1 text-xl">PNCP</CardTitle>
        </CardHeader>
        <CardContent>
          <form className="space-y-3" onSubmit={handleSearchSubmit}>
            <div className="space-y-1.5">
              <Label htmlFor="radar-query" className="sr-only">
                Objeto ou órgão
              </Label>
              <Input
                id="radar-query"
                placeholder="Objeto ou órgão"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div className="space-y-1.5">
                <Label htmlFor="radar-uf" className="sr-only">
                  UF
                </Label>
                <Input
                  id="radar-uf"
                  placeholder="UF"
                  value={uf}
                  onChange={(event) => setUf(event.target.value.slice(0, 2))}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="radar-days" className="sr-only">
                  Janela em dias
                </Label>
                <Input
                  id="radar-days"
                  type="number"
                  min={1}
                  max={365}
                  placeholder="Dias"
                  value={daysBack}
                  onChange={(event) => setDaysBack(event.target.value)}
                />
              </div>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="radar-city" className="sr-only">
                Cidade
              </Label>
              <Input
                id="radar-city"
                placeholder="Cidade"
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </div>

            <Button type="submit" className="w-full gap-2" disabled={isPending}>
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Buscar
            </Button>
          </form>

          {error ? (
            <div className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          {importError ? (
            <div className="mt-3 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {importError}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <Card className="surface-strong">
        <CardHeader className="flex flex-row items-center justify-between pb-3">
          <div className="min-w-0">
            <p className="panel-label">Resultado</p>
            <CardTitle className="mt-1 truncate text-2xl">Oportunidades</CardTitle>
          </div>
          <p className="text-sm text-muted-foreground">{response.total} itens</p>
        </CardHeader>

        <CardContent className="space-y-3">
          {isPending ? (
            <div className="workspace-note flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando no PNCP...
            </div>
          ) : null}

          {response.items.length === 0 && !isPending ? (
            <EmptyState
              icon={Filter}
              title="Nenhuma oportunidade encontrada"
              description="Ajuste filtros para ampliar a busca."
            />
          ) : null}

          <div className="grid gap-3 lg:grid-cols-2">
            {response.items.map((item) => (
              <article
                key={item.numeroControlePncp}
                className="rounded-[18px] border border-border/70 bg-white/85 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      {item.modality ?? "Modalidade"}
                    </p>
                    <h3 className="mt-1 line-clamp-2 text-lg font-semibold text-slate-900">
                      {item.caseName}
                    </h3>
                  </div>
                  <span
                    className={cn(
                      "inline-flex shrink-0 items-center rounded-full px-2 py-1 text-[10px] font-semibold uppercase tracking-[0.12em]",
                      item.status
                        ? "bg-secondary text-slate-700"
                        : "bg-emerald-50 text-emerald-700"
                    )}
                  >
                    {item.status ?? "Ativo"}
                  </span>
                </div>

                <p className="mt-2 line-clamp-2 text-sm text-muted-foreground">{item.agency}</p>

                <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-700">
                  {item.objectSummary || "Objeto não informado no retorno público."}
                </p>

                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <MiniMeta label="Local" value={formatLocation(item.city, item.uf)} />
                  <MiniMeta label="Abertura" value={formatCompactDate(item.openingAt)} />
                  <MiniMeta label="Valor" value={formatCurrency(item.estimatedValue)} />
                  <MiniMeta label="Controle" value={item.numeroControlePncp} />
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <Button asChild variant="outline" size="sm">
                    <a href={item.pncpUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                      PNCP
                      <ExternalLink className="h-3.5 w-3.5" />
                    </a>
                  </Button>

                  {item.processUrl ? (
                    <Button asChild variant="outline" size="sm">
                      <a href={item.processUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                        Processo
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>
                  ) : null}

                  <Button
                    size="sm"
                    className="ml-auto gap-1.5"
                    disabled={isImporting}
                    onClick={() => handleImport(item)}
                  >
                    {isImporting && importingControl === item.numeroControlePncp ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <ArrowRight className="h-3.5 w-3.5" />
                    )}
                    Analisar
                  </Button>
                </div>
              </article>
            ))}
          </div>

          {response.total > response.pageSize ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-border/70 pt-3">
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
                  Anterior
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={response.page >= totalPages || isPending}
                  onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
                >
                  Próxima
                </Button>
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function MiniMeta({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[12px] border border-border/70 bg-secondary/25 px-2.5 py-2">
      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 line-clamp-1 break-all text-[13px] text-slate-800">{value}</p>
    </div>
  );
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    maximumFractionDigits: 0
  }).format(value);
}

function formatCompactDate(value: string | null) {
  if (!value) {
    return "Sem data";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Sem data";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function formatLocation(city: string | null, uf: string | null) {
  if (city && uf) {
    return `${city}/${uf}`;
  }

  if (city) {
    return city;
  }

  if (uf) {
    return uf;
  }

  return "Sem local";
}

