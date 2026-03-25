"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowRight,
  Building2,
  ExternalLink,
  Filter,
  Gauge,
  LayoutGrid,
  ListOrdered,
  Loader2,
  MapPin,
  Rows3,
  Search,
  ShieldAlert,
  SlidersHorizontal,
  Star,
  Zap
} from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BrazilState } from "@/lib/brazil-geo";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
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
  closingAt: string | null;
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

type RadarPreferences = {
  keywords: string;
  ufs: string[];
  modalities: string[];
  city: string;
  daysBack: number;
};

type FilterMode =
  | "estado"
  | "cidade"
  | "modalidade"
  | "top50"
  | "favoritos"
  | "preferencias";

type RadarSortOption =
  | "recent"
  | "oldest"
  | "opening_soon"
  | "opening_late"
  | "highest_value"
  | "lowest_value"
  | "agency_az";

type RadarViewMode = "grid" | "list";

type RadarSearchSnapshot = {
  query: string;
  uf: string;
  city: string;
  modality: string;
  daysBack: string;
  codigoModoDisputa: string;
  cnpj: string;
  codigoUnidadeAdministrativa: string;
  idUsuario: string;
  somenteAbertas: boolean;
  ufs: string[];
  modalities: string[];
};

const defaultState: RadarSearchResponse = {
  items: [],
  total: 0,
  page: 1,
  pageSize: 12
};

const defaultPreferences: RadarPreferences = {
  keywords: "",
  ufs: [],
  modalities: [],
  city: "",
  daysBack: 365
};

const FAVORITES_STORAGE_KEY = "licitacheck-radar-favorites";
const PREFERENCES_STORAGE_KEY = "licitacheck-radar-preferences";
const VIEW_MODE_STORAGE_KEY = "licitacheck-radar-view-mode";
const radarModalityOptions = [
  "Pregao Eletronico",
  "Pregao Presencial",
  "Concorrencia",
  "Dispensa",
  "Inexigibilidade",
  "Credenciamento",
  "Manifestacao de Interesse",
  "Pre-qualificacao",
  "Leilao Eletronico",
  "Leilao Presencial",
  "Leilao",
  "Concurso",
  "Dialogo Competitivo"
];

const filterMenu: Array<{
  key: FilterMode;
  label: string;
  icon: typeof Filter;
}> = [
  { key: "estado", label: "Por Estado", icon: Search },
  { key: "cidade", label: "Por Cidade", icon: MapPin },
  { key: "modalidade", label: "Por Modalidade", icon: Building2 },
  { key: "top50", label: "Top 50", icon: ListOrdered },
  { key: "favoritos", label: "Favoritos", icon: Star },
  { key: "preferencias", label: "Minhas preferencias", icon: SlidersHorizontal }
];

const radarSortOptions: Array<{ value: RadarSortOption; label: string }> = [
  { value: "recent", label: "Mais recente primeiro" },
  { value: "oldest", label: "Mais antiga primeiro" },
  { value: "opening_soon", label: "Abertura mais proxima" },
  { value: "opening_late", label: "Abertura mais distante" },
  { value: "highest_value", label: "Maior valor" },
  { value: "lowest_value", label: "Menor valor" },
  { value: "agency_az", label: "Orgao (A-Z)" }
];

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isImporting, startImportTransition] = useTransition();
  const [isSavingPreferences, startSavingPreferences] = useTransition();
  const [states, setStates] = useState<BrazilState[]>([]);
  const [citySuggestions, setCitySuggestions] = useState<string[]>([]);
  const [isLoadingCities, setIsLoadingCities] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [modality, setModality] = useState("");
  const codigoModoDisputa = "";
  const cnpj = "";
  const codigoUnidadeAdministrativa = "";
  const idUsuario = "";
  const somenteAbertas = true;
  const daysBack = "365";
  const [page, setPage] = useState(1);
  const [filterMode, setFilterMode] = useState<FilterMode>("estado");
  const [sortBy, setSortBy] = useState<RadarSortOption>("recent");
  const [viewMode, setViewMode] = useState<RadarViewMode>("grid");
  const [response, setResponse] = useState<RadarSearchResponse>(defaultState);
  const [favorites, setFavorites] = useState<Record<string, RadarOpportunity>>({});
  const [preferences, setPreferences] = useState<RadarPreferences>(defaultPreferences);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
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

  const isTop50Mode = filterMode === "top50";
  const visibleItems =
    filterMode === "favoritos"
      ? favoriteItems
      : isTop50Mode
        ? response.items.slice(0, 50)
        : response.items;
  const visibleTotal =
    filterMode === "favoritos"
      ? favoriteItems.length
      : isTop50Mode
        ? visibleItems.length
        : response.total;
  const pageSize = isTop50Mode ? 50 : response.pageSize;
  const sortedVisibleItems = useMemo(
    () => sortRadarItems(visibleItems, sortBy),
    [sortBy, visibleItems]
  );

  const totalPages = useMemo(() => {
    if (pageSize <= 0) {
      return 1;
    }

    return Math.max(1, Math.ceil(visibleTotal / pageSize));
  }, [pageSize, visibleTotal]);
  const availablePages = useMemo(
    () => Array.from({ length: totalPages }, (_, index) => index + 1),
    [totalPages]
  );

  const filteredCitySuggestions = useMemo(() => {
    const normalizedCity = normalizeCityText(city);
    const source = citySuggestions;

    if (!normalizedCity) {
      return source.slice(0, 40);
    }

    return source
      .filter((cityName) => normalizeCityText(cityName).includes(normalizedCity))
      .slice(0, 80);
  }, [city, citySuggestions]);

  useEffect(() => {
    void loadStates();

    try {
      const rawPreferences = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (rawPreferences) {
        const parsed = JSON.parse(rawPreferences) as Partial<RadarPreferences>;
        setPreferences(normalizeRadarPreferences(parsed));
      }

      const rawFavorites = window.localStorage.getItem(FAVORITES_STORAGE_KEY);
      if (rawFavorites) {
        setFavorites(JSON.parse(rawFavorites) as Record<string, RadarOpportunity>);
      }

      const rawViewMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (rawViewMode === "grid" || rawViewMode === "list") {
        setViewMode(rawViewMode);
      }
    } catch {
      // ignore local storage errors
    }

    void loadUserPreferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (filterMode === "favoritos") {
      return;
    }

    if (filterMode === "preferencias" && !preferencesLoaded) {
      return;
    }

    fetchRadarData();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, filterMode, preferencesLoaded]);

  useEffect(() => {
    const shouldSearchCities = filterMode === "cidade" && /^[A-Z]{2}$/.test(uf.trim().toUpperCase());

    if (!shouldSearchCities) {
      setCitySuggestions([]);
      return;
    }

    void loadCities(uf);
  }, [filterMode, uf]);

  async function loadStates() {
    try {
      const result = await fetch("/api/locations/states", {
        method: "GET",
        cache: "no-store"
      });

      if (!result.ok) {
        return;
      }

      const payload = (await result.json()) as { states?: BrazilState[] };
      setStates(payload.states ?? []);
    } catch {
      // keep state list empty on network failure
    }
  }

  async function loadCities(currentUf: string) {
    if (!/^[A-Z]{2}$/.test(currentUf.trim().toUpperCase())) {
      setCitySuggestions([]);
      return;
    }

    setIsLoadingCities(true);
    try {
      const params = new URLSearchParams({
        uf: currentUf.trim().toUpperCase()
      });
      const result = await fetch(`/api/locations/cities?${params.toString()}`, {
        method: "GET",
        cache: "no-store"
      });

      if (!result.ok) {
        setCitySuggestions([]);
        return;
      }

      const payload = (await result.json()) as { cities?: string[] };
      setCitySuggestions(payload.cities ?? []);
    } catch {
      setCitySuggestions([]);
    } finally {
      setIsLoadingCities(false);
    }
  }

  async function loadUserPreferences() {
    try {
      const result = await fetch("/api/radar/preferences", {
        method: "GET",
        cache: "no-store"
      });

      if (!result.ok) {
        setPreferencesLoaded(true);
        return;
      }

      const payload = (await result.json()) as { preferences?: Partial<RadarPreferences> };
      const data = payload.preferences;
      const normalized = normalizeRadarPreferences(data);
      setPreferences(normalized);
      persistPreferencesLocally(normalized);
    } catch {
      // keep defaults
    } finally {
      setPreferencesLoaded(true);
    }
  }

  function persistPreferencesLocally(next: RadarPreferences) {
    try {
      window.localStorage.setItem(PREFERENCES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  }

  function handleChangeViewMode(nextMode: RadarViewMode) {
    setViewMode(nextMode);

    try {
      window.localStorage.setItem(VIEW_MODE_STORAGE_KEY, nextMode);
    } catch {
      // ignore storage failures
    }
  }

  function buildCurrentSnapshot(
    mode: FilterMode,
    overrides?: Partial<RadarSearchSnapshot>
  ): RadarSearchSnapshot {
    const snapshot: RadarSearchSnapshot = {
      query: query.trim(),
      uf: uf.trim().toUpperCase(),
      city: city.trim(),
      modality: modality.trim(),
      daysBack: daysBack.trim() || "365",
      codigoModoDisputa: codigoModoDisputa.trim(),
      cnpj: cnpj.trim(),
      codigoUnidadeAdministrativa: codigoUnidadeAdministrativa.trim(),
      idUsuario: idUsuario.trim(),
      somenteAbertas,
      ufs: [],
      modalities: []
    };

    if (mode === "preferencias") {
      snapshot.query = preferences.keywords.trim();
      snapshot.city = preferences.city.trim();
      snapshot.daysBack = String(preferences.daysBack || 365);
      snapshot.ufs = preferences.ufs.map((value) => value.trim().toUpperCase()).filter(Boolean);
      snapshot.modalities = preferences.modalities.map((value) => value.trim()).filter(Boolean);
      snapshot.uf = "";
      snapshot.modality = "";
    }

    return {
      ...snapshot,
      ...overrides,
      ufs: overrides?.ufs ?? snapshot.ufs,
      modalities: overrides?.modalities ?? snapshot.modalities
    };
  }

  function fetchRadarData(
    customPage?: number,
    overrides?: Partial<RadarSearchSnapshot> & { filterMode?: FilterMode }
  ) {
    setError(null);
    setNotice(null);

    const selectedPage = customPage ?? page;
    const mode = overrides?.filterMode ?? filterMode;
    const snapshot = buildCurrentSnapshot(mode, overrides);
    const params = new URLSearchParams();

    if (snapshot.query) {
      params.set("query", snapshot.query);
    }

    if (snapshot.ufs.length > 0) {
      for (const selectedUf of snapshot.ufs) {
        params.append("uf", selectedUf);
      }
    } else {
      const includeUfFilter = mode === "estado" || mode === "cidade";
      if (includeUfFilter && snapshot.uf) {
        params.set("uf", snapshot.uf);
      }
    }

    const includeCityFilter = mode === "cidade" || mode === "preferencias";
    if (includeCityFilter && snapshot.city) {
      params.set("city", snapshot.city);
    }

    if (snapshot.modalities.length > 0) {
      for (const selectedModality of snapshot.modalities) {
        params.append("modality", selectedModality);
      }
    } else {
      const includeModalityFilter = mode === "modalidade";
      if (includeModalityFilter && snapshot.modality) {
        params.set("modality", snapshot.modality);
      }
    }

    if (snapshot.codigoModoDisputa) {
      params.set("codigoModoDisputa", snapshot.codigoModoDisputa);
    }

    if (snapshot.cnpj) {
      params.set("cnpj", snapshot.cnpj);
    }

    if (snapshot.codigoUnidadeAdministrativa) {
      params.set("codigoUnidadeAdministrativa", snapshot.codigoUnidadeAdministrativa);
    }

    if (snapshot.idUsuario) {
      params.set("idUsuario", snapshot.idUsuario);
    }

    params.set("somenteAbertas", snapshot.somenteAbertas ? "1" : "0");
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
          const payload = (await result.json().catch(() => null)) as { error?: string } | null;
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

    if (filterMode === "preferencias") {
      applyPreferencesSearch();
      return;
    }

    setPage(1);
    fetchRadarData(1);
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

  function handleSelectMode(mode: FilterMode) {
    setImportError(null);
    setError(null);
    setNotice(null);
    setFilterMode(mode);
    setPage(1);

    if (mode === "preferencias") {
      if (preferencesLoaded) {
        applyPreferencesSearch();
      } else {
        void loadUserPreferences().then(() => {
          applyPreferencesSearch();
        });
      }
    }
  }

  function togglePreferenceUf(selectedUf: string) {
    setPreferences((current) => {
      const exists = current.ufs.includes(selectedUf);
      return {
        ...current,
        ufs: exists
          ? current.ufs.filter((value) => value !== selectedUf)
          : [...current.ufs, selectedUf]
      };
    });
  }

  function togglePreferenceModality(selectedModality: string) {
    setPreferences((current) => {
      const exists = current.modalities.includes(selectedModality);
      return {
        ...current,
        modalities: exists
          ? current.modalities.filter((value) => value !== selectedModality)
          : [...current.modalities, selectedModality]
      };
    });
  }

  function applyPreferencesSearch() {
    if (!preferencesLoaded) {
      setNotice("Carregando preferencias salvas...");
      return;
    }

    setPage(1);
    fetchRadarData(1, { filterMode: "preferencias" });
  }

  function savePreferences() {
    startSavingPreferences(async () => {
      try {
        const result = await fetch("/api/radar/preferences", {
          method: "PUT",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            keywords: preferences.keywords,
            ufs: preferences.ufs,
            modalities: preferences.modalities,
            city: preferences.city,
            daysBack: Number(preferences.daysBack)
          })
        });

        const payload = (await result.json().catch(() => null)) as
          | { error?: string; preferences?: Partial<RadarPreferences> }
          | null;

        if (!result.ok) {
          setError(payload?.error ?? "Falha ao salvar preferencias.");
          return;
        }

        const normalized = normalizeRadarPreferences(payload?.preferences ?? preferences);
        setPreferences(normalized);
        persistPreferencesLocally(normalized);
        setNotice("Preferencias salvas para este usuario.");
      } catch {
        const normalized = normalizeRadarPreferences(preferences);
        setPreferences(normalized);
        persistPreferencesLocally(normalized);
        setNotice("Preferencias salvas neste navegador. Sincronizacao com servidor indisponivel.");
      }
    });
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
          const payload = (await result.json().catch(() => null)) as { error?: string } | null;
          setImportError(payload?.error ?? "Falha ao importar oportunidade.");
          return;
        }

        const payload = (await result.json()) as { analysisId: string };
        router.push(`/analyses/${payload.analysisId}`);
        router.refresh();
      } catch {
        setImportError("Falha de comunicacao ao importar oportunidade.");
      } finally {
        setImportingControl(null);
      }
    });
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[260px_minmax(0,1fr)]">
      <Card className="surface-strong xl:sticky xl:top-20 xl:h-fit">
        <CardContent className="space-y-3 pt-4">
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
            {filterMode !== "favoritos" && filterMode !== "preferencias" ? (
              <>
                <Label htmlFor="radar-query" className="text-xs">
                  Palavra-chave
                </Label>
                <Input
                  id="radar-query"
                  placeholder="Ex.: software, manutencao, material escolar"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </>
            ) : null}

            {filterMode === "estado" ? (
              <>
                <Label htmlFor="radar-uf-estado" className="text-xs">
                  Estado
                </Label>
                <select
                  id="radar-uf-estado"
                  className="h-12 w-full rounded-[20px] border border-input/90 bg-white/90 px-4 text-sm outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-ring/25"
                  value={uf}
                  onChange={(event) => setUf(event.target.value)}
                >
                  <option value="">Todos os estados</option>
                  {states.map((state) => (
                    <option key={state.uf} value={state.uf}>
                      {state.uf} - {state.name}
                    </option>
                  ))}
                </select>
              </>
            ) : null}

            {filterMode === "cidade" ? (
              <>
                <Label htmlFor="radar-uf-cidade" className="text-xs">
                  Estado
                </Label>
                <select
                  id="radar-uf-cidade"
                  className="h-12 w-full rounded-[20px] border border-input/90 bg-white/90 px-4 text-sm outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-ring/25"
                  value={uf}
                  onChange={(event) => {
                    setUf(event.target.value);
                    setCity("");
                  }}
                >
                  <option value="">Selecione o estado</option>
                  {states.map((state) => (
                    <option key={state.uf} value={state.uf}>
                      {state.uf} - {state.name}
                    </option>
                  ))}
                </select>

                <Label htmlFor="radar-city" className="text-xs">
                  Cidade
                </Label>
                <Input
                  id="radar-city"
                  placeholder={uf ? "Digite para filtrar cidades" : "Primeiro escolha o estado"}
                  value={city}
                  onChange={(event) => setCity(event.target.value)}
                  onFocus={() => setShowCitySuggestions(true)}
                  onBlur={() => {
                    window.setTimeout(() => {
                      setShowCitySuggestions(false);
                    }, 120);
                  }}
                  disabled={!uf}
                />
                {showCitySuggestions && uf ? (
                  <div className="max-h-56 overflow-y-auto rounded-2xl border border-border/70 bg-white/95 p-1.5 shadow-soft">
                    {filteredCitySuggestions.length > 0 ? (
                      filteredCitySuggestions.map((cityName) => (
                        <button
                          key={cityName}
                          type="button"
                          className="w-full rounded-xl px-3 py-2 text-left text-sm text-slate-700 hover:bg-secondary/50"
                          onMouseDown={() => {
                            setCity(cityName);
                            setShowCitySuggestions(false);
                          }}
                        >
                          {cityName}
                        </button>
                      ))
                    ) : (
                      <p className="px-3 py-2 text-xs text-muted-foreground">
                        Nenhuma cidade encontrada para o texto digitado.
                      </p>
                    )}
                  </div>
                ) : null}
                {isLoadingCities ? (
                  <p className="text-xs text-muted-foreground">Carregando cidades...</p>
                ) : null}
              </>
            ) : null}

            {filterMode === "modalidade" ? (
              <>
                <Label htmlFor="radar-modalidade" className="text-xs">
                  Modalidade
                </Label>
                <select
                  id="radar-modalidade"
                  className="h-12 w-full rounded-[20px] border border-input/90 bg-white/90 px-4 text-sm outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-ring/25"
                  value={modality}
                  onChange={(event) => setModality(event.target.value)}
                >
                  <option value="">Todas as modalidades</option>
                  {radarModalityOptions.map((option) => (
                    <option key={option} value={option}>
                      {option}
                    </option>
                  ))}
                </select>
              </>
            ) : null}

            {filterMode === "favoritos" ? (
              <p className="text-xs text-muted-foreground">
                Exibindo oportunidades que voce marcou como favoritas.
              </p>
            ) : null}

            {filterMode === "preferencias" ? (
              <div className="space-y-2 rounded-xl border border-border/60 bg-secondary/25 p-2.5">
                <Label htmlFor="pref-keywords" className="text-xs">
                  Palavras-chave
                </Label>
                <Input
                  id="pref-keywords"
                  placeholder="Ex.: notebook, software, terceirizacao"
                  value={preferences.keywords}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      keywords: event.target.value
                    }))
                  }
                />

                <Label className="text-xs">UFs de interesse</Label>
                <div className="max-h-36 overflow-y-auto rounded-xl border border-border/70 bg-white/80 p-2">
                  <div className="grid grid-cols-3 gap-1.5">
                    {states.map((state) => {
                      const selected = preferences.ufs.includes(state.uf);
                      return (
                        <button
                          key={state.uf}
                          type="button"
                          className={cn(
                            "rounded-lg border px-2 py-1 text-xs transition",
                            selected
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border/70 bg-white text-slate-700 hover:bg-secondary/40"
                          )}
                          onClick={() => togglePreferenceUf(state.uf)}
                        >
                          {state.uf}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Label className="text-xs">Modalidades de interesse</Label>
                <div className="rounded-xl border border-border/70 bg-white/80 p-2">
                  <div className="grid grid-cols-2 gap-1.5">
                    {radarModalityOptions.map((option) => {
                      const selected = preferences.modalities.includes(option);
                      return (
                        <button
                          key={option}
                          type="button"
                          className={cn(
                            "rounded-lg border px-2 py-1 text-xs transition",
                            selected
                              ? "border-primary/50 bg-primary/10 text-primary"
                              : "border-border/70 bg-white text-slate-700 hover:bg-secondary/40"
                          )}
                          onClick={() => togglePreferenceModality(option)}
                        >
                          {option}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <Label htmlFor="pref-city" className="text-xs">
                  Cidade preferencial (opcional)
                </Label>
                <Input
                  id="pref-city"
                  placeholder="Ex.: Sao Paulo"
                  value={preferences.city}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      city: event.target.value
                    }))
                  }
                />

                <Label htmlFor="pref-days" className="text-xs">
                  Janela (dias)
                </Label>
                <Input
                  id="pref-days"
                  type="number"
                  min={1}
                  max={365}
                  value={String(preferences.daysBack)}
                  onChange={(event) =>
                    setPreferences((current) => ({
                      ...current,
                      daysBack: Number(event.target.value) || 365
                    }))
                  }
                />

                <div className="grid grid-cols-1 gap-2 pt-1">
                  <Button
                    type="button"
                    variant="outline"
                    className="w-full"
                    disabled={isSavingPreferences}
                    onClick={savePreferences}
                  >
                    {isSavingPreferences ? (
                      <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    ) : null}
                    Salvar preferencias do usuario
                  </Button>
                  <Button type="button" className="w-full" onClick={applyPreferencesSearch}>
                    Aplicar preferencias
                  </Button>
                </div>
              </div>
            ) : null}

            {filterMode !== "favoritos" ? (
              <Button type="submit" className="w-full gap-2" disabled={isPending}>
                {isPending ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Search className="h-4 w-4" />
                )}
                {filterMode === "preferencias" ? "Buscar conforme preferencias" : "Buscar"}
              </Button>
            ) : null}
          </form>

          {notice ? (
            <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-3 py-2 text-sm text-emerald-700">
              {notice}
            </div>
          ) : null}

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
        <CardHeader className="flex flex-wrap items-center justify-between gap-2 pb-3">
          <div className="min-w-0">
            <p className="panel-label">Resultado</p>
            <CardTitle className="mt-1 truncate text-2xl">Oportunidades</CardTitle>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <p className="text-sm text-muted-foreground">{visibleTotal} itens</p>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="gap-1.5"
              onClick={() => handleChangeViewMode(viewMode === "grid" ? "list" : "grid")}
            >
              {viewMode === "grid" ? (
                <Rows3 className="h-4 w-4" />
              ) : (
                <LayoutGrid className="h-4 w-4" />
              )}
              {viewMode === "grid" ? "Lista" : "Cards"}
            </Button>
            <div className="inline-flex items-center gap-2 rounded-full border border-border/70 bg-white px-3 py-1.5">
              <Filter className="h-4 w-4 text-muted-foreground" />
              <select
                aria-label="Ordenar oportunidades"
                className="bg-transparent text-sm text-slate-700 outline-none"
                value={sortBy}
                onChange={(event) => setSortBy(event.target.value as RadarSortOption)}
              >
                {radarSortOptions.map((option) => (
                  <option key={option.value} value={option.value}>
                    {option.label}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </CardHeader>

        <CardContent className="space-y-3">
          {isPending ? (
            <div className="workspace-note flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Buscando na base oficial...
            </div>
          ) : null}

          <div className="grid gap-2 rounded-[16px] border border-border/70 bg-secondary/20 p-3 md:grid-cols-2 xl:grid-cols-4">
            <Button asChild variant="outline" size="sm" className="justify-start gap-2">
              <Link href="/opportunities/new">
                <Zap className="h-3.5 w-3.5" />
                Enviar edital rapido
              </Link>
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="justify-start gap-2"
              onClick={() => handleSelectMode("preferencias")}
            >
              <SlidersHorizontal className="h-3.5 w-3.5" />
              Aplicar preferencias
            </Button>
            <Button asChild variant="outline" size="sm" className="justify-start gap-2">
              <Link href="/opportunities">
                <Gauge className="h-3.5 w-3.5" />
                Pipeline de oportunidades
              </Link>
            </Button>
            <Button asChild variant="outline" size="sm" className="justify-start gap-2">
              <Link href="/dashboard">
                <ArrowRight className="h-3.5 w-3.5" />
                Voltar ao dashboard
              </Link>
            </Button>
          </div>

          {sortedVisibleItems.length === 0 && !isPending ? (
            <EmptyState
              icon={Filter}
              title="Nenhuma oportunidade encontrada"
              description={
                filterMode === "favoritos"
                  ? "Voce ainda nao marcou oportunidades favoritas."
                  : "Ajuste filtros para ampliar a busca."
              }
            />
          ) : null}

          <div
            className={cn(
              "gap-3",
              viewMode === "grid" ? "grid lg:grid-cols-2 2xl:grid-cols-3" : "flex flex-col"
            )}
          >
            {sortedVisibleItems.map((item) => {
              const safePncpUrl = normalizeSafeExternalUrl(item.pncpUrl);
              const safeProcessUrl = normalizeSafeExternalUrl(item.processUrl);
              const detailHref = `/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`;
              const priorityScore = computeOpportunityPriorityScore(item);
              const riskSignal = computeOpportunityRiskSignal(item);

              if (!safePncpUrl) {
                return null;
              }

              return (
                <article
                  key={item.numeroControlePncp}
                  className="rounded-[18px] border border-border/70 bg-white/85 p-4"
                >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-[10px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      {item.modality ?? "Modalidade nao informada"}
                    </p>
                    <a
                      href={detailHref}
                      className="mt-1 line-clamp-2 block text-lg font-semibold text-slate-900 transition hover:text-primary"
                    >
                      {formatRadarEditalTitle(item)}
                    </a>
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

                <p
                  className={cn(
                    "mt-2 text-sm leading-6 text-slate-700",
                    viewMode === "grid" ? "line-clamp-2" : "line-clamp-3"
                  )}
                >
                  {item.objectSummary || item.caseName || "Objeto nao informado no retorno publico."}
                </p>

                <div className="mt-3 flex flex-wrap gap-2">
                  <SignalBadge
                    label={`Score ${priorityScore}/100`}
                    tone={priorityScore >= 80 ? "success" : priorityScore >= 60 ? "warning" : "danger"}
                  />
                  <SignalBadge
                    label={`Risco ${riskSignal.level}`}
                    tone={
                      riskSignal.level === "ALTO"
                        ? "danger"
                        : riskSignal.level === "MEDIO"
                          ? "warning"
                          : "success"
                    }
                    icon={ShieldAlert}
                  />
                  <SignalBadge label={riskSignal.reason} tone="neutral" />
                </div>

                <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                  <MiniMeta label="Local" value={formatLocation(item.city, item.uf)} />
                  <MiniMeta label="Abertura" value={formatCompactDate(item.openingAt)} />
                  <MiniMeta label="Valor" value={formatCurrency(item.estimatedValue)} />
                  <MiniMeta label="Controle" value={item.numeroControlePncp} />
                </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    <Button asChild variant="outline" size="sm">
                      <a href={detailHref}>Detalhes</a>
                    </Button>

                    <Button asChild variant="outline" size="sm">
                      <a href={safePncpUrl} target="_blank" rel="noreferrer" className="gap-1.5">
                        Portal oficial
                        <ExternalLink className="h-3.5 w-3.5" />
                      </a>
                    </Button>

                    {safeProcessUrl ? (
                      <Button asChild variant="outline" size="sm">
                        <a href={safeProcessUrl} target="_blank" rel="noreferrer" className="gap-1.5">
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
              );
            })}
          </div>

          {filterMode !== "favoritos" && !isTop50Mode && visibleTotal > pageSize ? (
            <div className="space-y-2 border-t border-border/70 pt-3">
              <p className="text-sm text-muted-foreground">
                Pagina {response.page} de {totalPages}
              </p>
              <div className="flex flex-wrap items-center gap-2">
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
                  Proxima
                </Button>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {availablePages.map((pageNumber) => (
                  <Button
                    key={pageNumber}
                    variant={response.page === pageNumber ? "default" : "outline"}
                    size="sm"
                    className="min-w-10"
                    disabled={isPending}
                    onClick={() => setPage(pageNumber)}
                  >
                    {pageNumber}
                  </Button>
                ))}
              </div>
            </div>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

function sortRadarItems(items: RadarOpportunity[], sortBy: RadarSortOption) {
  const sorted = [...items];

  sorted.sort((left, right) => {
    const leftReference = getReferenceTimestamp(left);
    const rightReference = getReferenceTimestamp(right);

    if (sortBy === "recent") {
      return rightReference - leftReference;
    }

    if (sortBy === "oldest") {
      return leftReference - rightReference;
    }

    if (sortBy === "opening_soon") {
      const leftOpening = getOptionalTimestamp(left.openingAt);
      const rightOpening = getOptionalTimestamp(right.openingAt);
      return compareUpcomingOpeningsAsc(leftOpening, rightOpening, Date.now());
    }

    if (sortBy === "opening_late") {
      const leftOpening = getOptionalTimestamp(left.openingAt);
      const rightOpening = getOptionalTimestamp(right.openingAt);
      return compareNullableNumbersDesc(leftOpening, rightOpening);
    }

    if (sortBy === "highest_value") {
      return compareNullableNumbersDesc(left.estimatedValue, right.estimatedValue);
    }

    if (sortBy === "lowest_value") {
      return compareNullableNumbersAsc(left.estimatedValue, right.estimatedValue);
    }

    const byAgency = left.agency.localeCompare(right.agency, "pt-BR");
    if (byAgency !== 0) {
      return byAgency;
    }

    return rightReference - leftReference;
  });

  return sorted;
}

function getReferenceTimestamp(item: RadarOpportunity) {
  return (
    getOptionalTimestamp(item.publishedAt) ??
    getOptionalTimestamp(item.openingAt) ??
    Number.MIN_SAFE_INTEGER
  );
}

function getOptionalTimestamp(value: string | null) {
  if (!value) {
    return null;
  }

  const timestamp = new Date(value).getTime();
  return Number.isNaN(timestamp) ? null : timestamp;
}

function compareNullableNumbersAsc(left: number | null, right: number | null) {
  if (left == null && right == null) {
    return 0;
  }

  if (left == null) {
    return 1;
  }

  if (right == null) {
    return -1;
  }

  return left - right;
}

function compareUpcomingOpeningsAsc(
  left: number | null,
  right: number | null,
  referenceTimestamp: number
) {
  const leftBucket = classifyOpeningBucket(left, referenceTimestamp);
  const rightBucket = classifyOpeningBucket(right, referenceTimestamp);

  if (leftBucket !== rightBucket) {
    return leftBucket - rightBucket;
  }

  if (leftBucket === 0 && left != null && right != null) {
    return left - right;
  }

  if (leftBucket === 1 && left != null && right != null) {
    return right - left;
  }

  return 0;
}

function classifyOpeningBucket(value: number | null, referenceTimestamp: number) {
  if (value == null) {
    return 2;
  }

  if (value >= referenceTimestamp) {
    return 0;
  }

  return 1;
}

function compareNullableNumbersDesc(left: number | null, right: number | null) {
  if (left == null && right == null) {
    return 0;
  }

  if (left == null) {
    return 1;
  }

  if (right == null) {
    return -1;
  }

  return right - left;
}

type OpportunityRiskLevel = "BAIXO" | "MEDIO" | "ALTO";

function computeOpportunityPriorityScore(item: RadarOpportunity) {
  let score = 35;

  if (item.modality) {
    score += 10;
  }

  if (item.city || item.uf) {
    score += 10;
  }

  if (typeof item.estimatedValue === "number" && item.estimatedValue > 0) {
    score += item.estimatedValue >= 1_000_000 ? 20 : 15;
  }

  if ((item.objectSummary || item.caseName).trim().length >= 80) {
    score += 5;
  }

  const now = Date.now();
  const openingTimestamp = getOptionalTimestamp(item.openingAt);
  const closingTimestamp = getOptionalTimestamp(item.closingAt);
  const activeWindowTimestamp = closingTimestamp ?? openingTimestamp;

  if (activeWindowTimestamp != null) {
    if (activeWindowTimestamp >= now) {
      score += 20;
    } else {
      score -= 15;
    }
  }

  return Math.max(0, Math.min(100, Math.round(score)));
}

function computeOpportunityRiskSignal(item: RadarOpportunity): {
  level: OpportunityRiskLevel;
  reason: string;
} {
  const now = Date.now();
  const openingTimestamp = getOptionalTimestamp(item.openingAt);
  const closingTimestamp = getOptionalTimestamp(item.closingAt);
  const activeWindowTimestamp = closingTimestamp ?? openingTimestamp;

  if (activeWindowTimestamp == null) {
    return {
      level: "MEDIO",
      reason: "Prazo sem data consolidada"
    };
  }

  const diffInDays = (activeWindowTimestamp - now) / (1000 * 60 * 60 * 24);

  if (diffInDays < 0) {
    return {
      level: "ALTO",
      reason: "Janela possivelmente encerrada"
    };
  }

  if (diffInDays <= 2) {
    return {
      level: "ALTO",
      reason: "Janela critica (ate 2 dias)"
    };
  }

  if (diffInDays <= 7) {
    return {
      level: "MEDIO",
      reason: "Janela curta (ate 7 dias)"
    };
  }

  return {
    level: "BAIXO",
    reason: "Janela operacional saudavel"
  };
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

function SignalBadge({
  label,
  tone,
  icon: Icon
}: {
  label: string;
  tone: "neutral" | "success" | "warning" | "danger";
  icon?: typeof ShieldAlert;
}) {
  const toneClass =
    tone === "success"
      ? "border-emerald-300/70 bg-emerald-50 text-emerald-700"
      : tone === "warning"
        ? "border-amber-300/70 bg-amber-50 text-amber-700"
        : tone === "danger"
          ? "border-rose-300/70 bg-rose-50 text-rose-700"
          : "border-border/70 bg-white text-slate-700";

  return (
    <span
      className={cn(
        "inline-flex max-w-full items-center gap-1 rounded-full border px-2.5 py-1 text-xs",
        toneClass
      )}
    >
      {Icon ? <Icon className="h-3 w-3 shrink-0" /> : null}
      <span className="truncate">{label}</span>
    </span>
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

function normalizeRadarPreferences(input?: Partial<RadarPreferences> | null): RadarPreferences {
  const rawUfs = Array.isArray(input?.ufs) ? input.ufs : [];
  const rawModalities = Array.isArray(input?.modalities) ? input.modalities : [];
  const normalizedDaysBack = Number(input?.daysBack);

  return {
    keywords: typeof input?.keywords === "string" ? input.keywords : "",
    ufs: rawUfs
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim().toUpperCase())
      .filter((value) => /^[A-Z]{2}$/.test(value))
      .slice(0, 27),
    modalities: rawModalities
      .filter((value): value is string => typeof value === "string")
      .map((value) => value.trim())
      .filter((value) => value.length >= 2 && value.length <= 120)
      .slice(0, 20),
    city: typeof input?.city === "string" ? input.city : "",
    daysBack:
      Number.isFinite(normalizedDaysBack) && normalizedDaysBack >= 1 && normalizedDaysBack <= 365
        ? Math.trunc(normalizedDaysBack)
        : 365
  };
}

function normalizeCityText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

function formatRadarEditalTitle(item: {
  procurementNumber: string | null;
  numeroControlePncp: string;
}) {
  const normalizedNumber = normalizeProcurementNumber(item.procurementNumber);
  const yearFromControl = extractYearFromControl(item.numeroControlePncp);

  if (normalizedNumber?.includes("/")) {
    return `Edital nº ${normalizedNumber}`;
  }

  if (normalizedNumber && yearFromControl) {
    return `Edital nº ${normalizedNumber}/${yearFromControl}`;
  }

  if (normalizedNumber) {
    return `Edital nº ${normalizedNumber}`;
  }

  const sequencialFromControl = extractSequencialFromControl(item.numeroControlePncp);
  if (sequencialFromControl && yearFromControl) {
    return `Edital nº ${sequencialFromControl}/${yearFromControl}`;
  }

  return `Controle ${item.numeroControlePncp}`;
}

function normalizeProcurementNumber(value: string | null) {
  if (!value) {
    return null;
  }

  const trimmed = value.trim();
  const withYear = trimmed.match(/(\d{1,8})\s*\/\s*(\d{4})/);

  if (withYear?.[1] && withYear[2]) {
    return `${Number(withYear[1])}/${withYear[2]}`;
  }

  const digits = trimmed.match(/\d+/g)?.join("");
  if (!digits) {
    return null;
  }

  return String(Number(digits));
}

function extractYearFromControl(controlNumber: string) {
  const match = controlNumber.match(/\/(\d{4})$/);
  return match?.[1] ?? null;
}

function extractSequencialFromControl(controlNumber: string) {
  const match = controlNumber.match(/-\d+-(\d+)\/\d{4}$/);

  if (!match?.[1]) {
    return null;
  }

  return String(Number(match[1]));
}
