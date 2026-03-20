"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  ExternalLink,
  Filter,
  Funnel,
  ListOrdered,
  Loader2,
  MapPin,
  Search,
  SlidersHorizontal,
  Star
} from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";

type RadarOpportunity = {
  numeroControlePncp: string;
  procurementNumber: string | null;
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

type FilterMode =
  | "estado"
  | "cidade"
  | "modalidade"
  | "top50"
  | "favoritos"
  | "preferencias";

type RadarPreferenceSnapshot = {
  query: string;
  uf: string;
  city: string;
  modality: string;
  daysBack: string;
};

const defaultState: RadarSearchResponse = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 12
};

const FAVORITES_STORAGE_KEY = "licitacheck-radar-favorites";
const PREFERENCES_STORAGE_KEY = "licitacheck-radar-preferences";

const filterMenu: Array<{
  key: FilterMode;
  label: string;
  icon: typeof Funnel;
}> = [
  { key: "estado", label: "Por Estado", icon: Search },
  { key: "cidade", label: "Por Cidade", icon: MapPin },
  { key: "modalidade", label: "Por Modalidade", icon: Building2 },
  { key: "top50", label: "Top 50", icon: ListOrdered },
  { key: "favoritos", label: "Favoritos", icon: Star },
  { key: "preferencias", label: "Minhas preferências", icon: SlidersHorizontal }
];

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isImporting, startImportTransition] = useTransition();
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [modality, setModality] = useState("");
  const [daysBack, setDaysBack] = useState("21");
  const [page, setPage] = useState(1);
  const [showAdvanced, setShowAdvanced] = useState(false);
  const [filterMode, setFilterMode] = useState<FilterMode>("estado");
  const [response, setResponse] = useState<RadarSearchResponse>(defaultState);
  const [favorites, setFavorites] = useState<Record<string, RadarOpportunity>>({});
  const [error, setError] = useState<string | null>(null);
  const [importError, setImportError] = useState<string | null>(null);
  const [importingControl, setImportingControl] = useState<string | null>(null);

  const favoriteItems = useMemo(
    () =>
      Object.values(favorites).sort((left, right) =>
        left.caseName.localeCompare(right.caseName, "pt-BR")
      ),
    [favorites]
  );

  const visibleItems = filterMode === "favoritos" ? favoriteItems : response.items;
  const visibleTotal = filterMode === "favoritos" ? favoriteItems.length : response.total;
  const pageSize = filterMode === "top50" ? 50 : response.pageSize;

  const totalPages = useMemo(() => {
    if (pageSize <= 0) {
      return 1;
    }

    return Math.max(1, Math.ceil(visibleTotal / pageSize));
  }, [pageSize, visibleTotal]);

  useEffect(() => {
    try {
      const rawFavorites = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (rawFavorites) {
        setFavorites(JSON.parse(rawFavorites) as Record<string, RadarOpportunity>);
      }
    } catch {
      // ignore corrupted local storage payload
    }
  }, []);

  useEffect(() => {
    if (filterMode === "favoritos") {
      return;
    }

    fetchRadarData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, filterMode]);

  function getCurrentSnapshot(): RadarPreferenceSnapshot {
    return {
      query,
      uf,
      city,
      modality,
      daysBack
    };
  }

  function savePreferences() {
    try {
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(getCurrentSnapshot()));
      setError(null);
    } catch {
      setError("Não foi possível salvar preferências no navegador.");
    }
  }

  function applyPreferences() {
    try {
      const raw = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);

      if (!raw) {
        setError("Nenhuma preferência salva ainda.");
        return;
      }

      const parsed = JSON.parse(raw) as Partial<RadarPreferenceSnapshot>;
      const nextSnapshot: RadarPreferenceSnapshot = {
        query: parsed.query ?? "",
        uf: parsed.uf ?? "",
        city: parsed.city ?? "",
        modality: parsed.modality ?? "",
        daysBack: parsed.daysBack ?? "21"
      };

      setQuery(nextSnapshot.query);
      setUf(nextSnapshot.uf);
      setCity(nextSnapshot.city);
      setModality(nextSnapshot.modality);
      setDaysBack(nextSnapshot.daysBack);
      setFilterMode("preferencias");
      setPage(1);
      fetchRadarData(1, {
        ...nextSnapshot,
        filterMode: "preferencias"
      });
    } catch {
      setError("Não foi possível carregar preferências salvas.");
    }
  }

  function updateFavorites(next: Record<string, RadarOpportunity>) {
    setFavorites(next);

    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  }

  function toggleFavorite(item: RadarOpportunity) {
    const next = { ...favorites };

    if (next[item.numeroControlePncp]) {
      delete next[item.numeroControlePncp];
    } else {
      next[item.numeroControlePncp] = item;
    }

    updateFavorites(next);
  }

  function isFavorite(control: string) {
    return Boolean(favorites[control]);
  }

  function fetchRadarData(
    customPage?: number,
    overrides?: Partial<RadarPreferenceSnapshot> & { filterMode?: FilterMode }
  ) {
    setError(null);
    const selectedPage = customPage ?? page;
    const mode = overrides?.filterMode ?? filterMode;
    const params = new URLSearchParams();
    const snapshot = {
      query: overrides?.query ?? query,
      uf: overrides?.uf ?? uf,
      city: overrides?.city ?? city,
      modality: overrides?.modality ?? modality,
      daysBack: overrides?.daysBack ?? daysBack
    };

    if (snapshot.query.trim()) {
      params.set("query", snapshot.query.trim());
    }

    const includeAllFilters = showAdvanced || mode === "top50" || mode === "preferencias";

    if (includeAllFilters || mode === "estado") {
      if (snapshot.uf.trim()) {
        params.set("uf", snapshot.uf.trim().toUpperCase());
      }
    }

    if (includeAllFilters || mode === "cidade") {
      if (snapshot.city.trim()) {
        params.set("city", snapshot.city.trim());
      }
    }

    if (includeAllFilters || mode === "modalidade") {
      if (snapshot.modality.trim()) {
        params.set("modality", snapshot.modality.trim());
      }
    }

    params.set("daysBack", snapshot.daysBack);
    params.set("page", String(selectedPage));
    params.set("pageSize", mode === "top50" ? "50" : "12");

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
        setError("Falha de comunicacao ao buscar oportunidades na base oficial.");
      }
    });
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (filterMode === "favoritos") {
      return;
    }

    setPage(1);
    fetchRadarData(1);
  }

  function handleSelectMode(mode: FilterMode) {
    setImportError(null);
    setError(null);
    setFilterMode(mode);
    setPage(1);

    if (mode === "preferencias") {
      applyPreferences();
      return;
    }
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
          <CardTitle className="text-[34px] leading-none tracking-tight text-primary">
            Buscar licitação
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <button
            type="button"
            className="flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm font-medium text-primary transition hover:bg-secondary/50"
            onClick={() => setShowAdvanced((current) => !current)}
          >
            <Funnel className="h-4 w-4" />
            Filtro avançado
          </button>

          <div className="space-y-1">
            {filterMenu.map((item) => {
              const Icon = item.icon;
              const active = filterMode === item.key;

              return (
                <button
                  key={item.key}
                  type="button"
                  className={cn(
                    "flex w-full items-center gap-2 rounded-xl px-2 py-2 text-left text-sm text-slate-700 transition hover:bg-secondary/50",
                    active && "bg-secondary/60 font-semibold text-slate-900"
                  )}
                  onClick={() => handleSelectMode(item.key)}
                >
                  <Icon className="h-4 w-4" />
                  {item.label}
                </button>
              );
            })}
          </div>

          <form className="space-y-2 border-t border-border/60 pt-3" onSubmit={handleSearchSubmit}>
            {filterMode === "estado" ? (
              <Input
                placeholder="UF (ex.: SP)"
                value={uf}
                onChange={(event) => setUf(event.target.value.slice(0, 2))}
              />
            ) : null}

            {filterMode === "cidade" ? (
              <>
                <Input
                  placeholder="Cidade"
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                />
                <Input
                  placeholder="UF opcional"
                  value={uf}
                  onChange={(event) => setUf(event.target.value.slice(0, 2))}
                />
              </>
            ) : null}

            {filterMode === "modalidade" ? (
              <Input
                placeholder="Modalidade (ex.: Pregão)"
                value={modality}
                onChange={(event) => setModality(event.target.value)}
              />
            ) : null}

            {filterMode === "top50" ? (
              <Input
                placeholder="Objeto ou órgão (opcional)"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            ) : null}

            {filterMode === "favoritos" ? (
              <p className="text-xs text-muted-foreground">
                Exibindo oportunidades que você marcou como favoritas.
              </p>
            ) : null}

            {showAdvanced ? (
              <div className="space-y-2 rounded-xl border border-border/60 bg-secondary/25 p-2.5">
                <Label htmlFor="radar-query" className="text-xs">
                  Texto livre
                </Label>
                <Input
                  id="radar-query"
                  placeholder="Objeto ou órgão"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />

                <div className="grid grid-cols-2 gap-2">
                  <Input
                    placeholder="UF"
                    value={uf}
                    onChange={(event) => setUf(event.target.value.slice(0, 2))}
                  />
                  <Input
                    placeholder="Cidade"
                    value={city}
                    onChange={(event) => setCity(event.target.value)}
                  />
                </div>

                <Input
                  placeholder="Modalidade"
                  value={modality}
                  onChange={(event) => setModality(event.target.value)}
                />

                <Input
                  type="number"
                  min={1}
                  max={365}
                  placeholder="Janela em dias"
                  value={daysBack}
                  onChange={(event) => setDaysBack(event.target.value)}
                />

                <Button type="button" variant="outline" className="w-full" onClick={savePreferences}>
                  Salvar preferências
                </Button>
              </div>
            ) : null}

            {filterMode !== "favoritos" ? (
              <Button type="submit" className="w-full gap-2" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                Buscar
              </Button>
            ) : null}
          </form>

          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}

          {importError ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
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
          <p className="text-sm text-muted-foreground">{visibleTotal} itens</p>
        </CardHeader>

        <CardContent className="space-y-3">
          {isPending ? (
            <div className="workspace-note flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando na base oficial...
            </div>
          ) : null}

          {visibleItems.length === 0 && !isPending ? (
            <EmptyState
              icon={Filter}
              title="Nenhuma oportunidade encontrada"
              description={
                filterMode === "favoritos"
                  ? "Você ainda não marcou oportunidades favoritas."
                  : "Ajuste filtros para ampliar a busca."
              }
            />
          ) : null}

          <div className="grid gap-3 lg:grid-cols-2">
            {visibleItems.map((item) => (
              <article
                key={item.numeroControlePncp}
                className="rounded-[18px] border border-border/70 bg-white/85 p-4"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      {item.modality ?? "Modalidade não informada"}
                    </p>
                    <h3 className="mt-1 line-clamp-2 text-lg font-semibold text-slate-900">
                      {item.procurementNumber
                        ? `Pregão ${item.procurementNumber}`
                        : `Controle ${item.numeroControlePncp}`}
                    </h3>
                  </div>

                  <button
                    type="button"
                    aria-label={
                      isFavorite(item.numeroControlePncp)
                        ? "Remover dos favoritos"
                        : "Adicionar aos favoritos"
                    }
                    className={cn(
                      "inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border transition",
                      isFavorite(item.numeroControlePncp)
                        ? "border-amber-300 bg-amber-50 text-amber-700"
                        : "border-border/70 bg-white text-muted-foreground hover:bg-secondary/40"
                    )}
                    onClick={() => toggleFavorite(item)}
                  >
                    <Star
                      className={cn(
                        "h-4 w-4",
                        isFavorite(item.numeroControlePncp) && "fill-amber-500 text-amber-600"
                      )}
                    />
                  </button>
                </div>

                <p className="mt-2 line-clamp-1 text-sm text-muted-foreground">{item.agency}</p>

                <p className="mt-2 line-clamp-2 text-sm leading-6 text-slate-700">
                  {item.objectSummary || item.caseName || "Objeto não informado no retorno público."}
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
                      Portal oficial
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

          {filterMode !== "favoritos" && visibleTotal > pageSize ? (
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
      <p className="text-[9px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
        {label}
      </p>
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
