"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Building2,
  Loader2,
  MapPin,
  Search,
  Target
} from "lucide-react";

import { EmptyState } from "@/components/shared/empty-state";
import {
  MetricCard
} from "@/components/workspace/ops-components";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BrazilState } from "@/lib/brazil-geo";
import { BRAZIL_STATE_CENTERS, haversineDistanceKm } from "@/lib/brazil-state-centers";
import { cn } from "@/lib/utils";
import type { RadarLeafletCityPoint } from "@/components/map/radar-leaflet-map";

type MapSummary = {
  totalOpportunities: number;
  sampledOpportunities: number;
  totalCities: number;
  totalStates: number;
  openSoon48h: number;
  totalEstimatedValue: number;
  radiusKm: number;
  referenceUf: string | null;
  referencePoint: {
    lat: number;
    lng: number;
    uf: string | null;
    city: string | null;
  } | null;
};

type MapStatePoint = {
  uf: string;
  name: string;
  count: number;
  totalEstimatedValue: number;
  openSoon48h: number;
  lat: number | null;
  lng: number | null;
  x: number;
  y: number;
  distanceToReferenceKm: number | null;
};

type MapCityPoint = {
  key: string;
  uf: string;
  city: string;
  count: number;
  totalEstimatedValue: number;
  openSoon48h: number;
  highValueCount: number;
  topAgency: string | null;
  nextDeadline: string | null;
  sampleControl: string;
  sampleObject: string | null;
  sampleAgency: string | null;
  opportunities: MapCityOpportunity[];
  lat: number;
  lng: number;
  x: number;
  y: number;
  distanceToReferenceKm: number | null;
};

type MapCityOpportunity = {
  control: string;
  object: string | null;
  agency: string | null;
  openingDate: string | null;
  closingDate: string | null;
  estimatedValue: number | null;
};

type RadarMapResponse = {
  generatedAt: string;
  summary: MapSummary;
  states: MapStatePoint[];
  cities: MapCityPoint[];
  topCities: MapCityPoint[];
};

type IpLocationResponse = {
  uf?: string | null;
  city?: string | null;
  source?: "header" | "ip" | "none";
};

type MapCityDetailResponse = {
  total: number;
  opportunities: MapCityOpportunity[];
};

const radiusOptions = [150, 300, 600, 1200];
const daysBackOptions = [30, 90, 180, 365];
const RadarLeafletMap = dynamic(
  () => import("./radar-leaflet-map").then((module) => module.RadarLeafletMap),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[560px] items-center justify-center rounded-xl border border-border bg-background text-sm text-muted-foreground">
        Carregando mapa...
      </div>
    )
  }
);

const defaultResponse: RadarMapResponse = {
  generatedAt: new Date(0).toISOString(),
  summary: {
    totalOpportunities: 0,
    sampledOpportunities: 0,
    totalCities: 0,
    totalStates: 0,
    openSoon48h: 0,
    totalEstimatedValue: 0,
    radiusKm: 600,
    referenceUf: null,
    referencePoint: null
  },
  states: [],
  cities: [],
  topCities: []
};

const radarPreferenceStorageKey = "licitacheck-radar-preferences";
const radarMapResponseStorageKey = "licitacheck-radar-map-response";
const RADAR_MAP_CACHE_TTL_MS = 1000 * 60 * 5;

type PersistedRadarMapResponse = {
  searchKey: string;
  savedAt: string;
  response: RadarMapResponse;
};

function createRadarMapCacheKey(input: {
  query: string;
  uf: string;
  city: string;
  radiusKm: number;
  daysBack: number;
  somenteAbertas: boolean;
}) {
  return JSON.stringify(input);
}

function normalizeStoredRadarMapResponse(value: unknown): PersistedRadarMapResponse | null {
  if (!value || typeof value !== "object") {
    return null;
  }

  const data = value as Record<string, unknown>;
  const response = data.response as RadarMapResponse | undefined;

  if (
    typeof data.searchKey !== "string" ||
    typeof data.savedAt !== "string" ||
    !response ||
    !Array.isArray(response.cities) ||
    !Array.isArray(response.states)
  ) {
    return null;
  }

  return {
    searchKey: data.searchKey,
    savedAt: data.savedAt,
    response
  };
}

function isFreshRadarMapCache(cache: PersistedRadarMapResponse, now = Date.now()) {
  const savedAt = new Date(cache.savedAt).getTime();
  return Number.isFinite(savedAt) && now - savedAt <= RADAR_MAP_CACHE_TTL_MS;
}

export function RadarMapPanel() {
  const [isPending, startTransition] = useTransition();
  const [isLocating, setIsLocating] = useState(false);
  const [states, setStates] = useState<BrazilState[]>([]);
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [radiusKm, setRadiusKm] = useState(600);
  const [daysBack, setDaysBack] = useState(365);
  const [somenteAbertas, setSomenteAbertas] = useState(true);
  const [payload, setPayload] = useState<RadarMapResponse>(defaultResponse);
  const [error, setError] = useState<string | null>(null);
  const [selectedCityKey, setSelectedCityKey] = useState<string | null>(null);
  const [cityDetailsByKey, setCityDetailsByKey] = useState<Record<string, MapCityDetailResponse>>({});
  const [loadingCityDetailsKey, setLoadingCityDetailsKey] = useState<string | null>(null);
  const [locationNotice, setLocationNotice] = useState<string | null>(null);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [userLocation, setUserLocation] = useState<{ lat: number; lng: number } | null>(null);

  const visibleCities = useMemo(() => payload.cities.slice(0, 450), [payload.cities]);
  const selectedCity = useMemo(
    () => payload.cities.find((item) => item.key === selectedCityKey) ?? null,
    [payload.cities, selectedCityKey]
  );
  const selectedCityOpportunities = useMemo(
    () =>
      selectedCity
        ? cityDetailsByKey[selectedCity.key]?.opportunities ?? resolveCityOpportunities(selectedCity)
        : [],
    [cityDetailsByKey, selectedCity]
  );
  const selectedCityTotal = selectedCity
    ? cityDetailsByKey[selectedCity.key]?.total ?? selectedCity.count
    : 0;

  useEffect(() => {
    void bootstrapInitialMap();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!selectedCity || cityDetailsByKey[selectedCity.key]) {
      return;
    }

    const controller = new AbortController();
    const params = new URLSearchParams({
      uf: selectedCity.uf,
      city: selectedCity.city,
      daysBack: String(daysBack),
      somenteAbertas: somenteAbertas ? "1" : "0",
      limit: "30"
    });

    setLoadingCityDetailsKey(selectedCity.key);
    fetch(`/api/radar/map/city?${params.toString()}`, {
      method: "GET",
      signal: controller.signal
    })
      .then(async (response) => {
        if (!response.ok) {
          return null;
        }

        return (await response.json().catch(() => null)) as MapCityDetailResponse | null;
      })
      .then((data) => {
        if (!data || !Array.isArray(data.opportunities)) {
          return;
        }

        setCityDetailsByKey((current) => ({
          ...current,
          [selectedCity.key]: data
        }));
      })
      .catch(() => undefined)
      .finally(() => {
        setLoadingCityDetailsKey((current) =>
          current === selectedCity.key ? null : current
        );
      });

    return () => controller.abort();
  }, [cityDetailsByKey, daysBack, selectedCity, somenteAbertas]);

  async function loadStates() {
    try {
      const response = await fetch("/api/locations/states", {
        method: "GET"
      });

      if (!response.ok) {
        return;
      }

      const data = (await response.json()) as {
        states?: BrazilState[];
      };
      setStates(data.states ?? []);
    } catch {
      // ignore
    }
  }

  function hydrateRadarPreferences() {
    let nextCity = "";
    let nextUf = "";

    try {
      const raw = window.localStorage.getItem(radarPreferenceStorageKey);
      if (!raw) {
        return {
          city: nextCity,
          uf: nextUf
        };
      }

      const parsed = JSON.parse(raw) as {
        city?: string;
        ufs?: string[];
      };

      if (typeof parsed.city === "string" && parsed.city.trim().length > 0) {
        nextCity = parsed.city.trim();
        if (!city) {
          setCity(nextCity);
        }
      }

      const firstUf =
        Array.isArray(parsed.ufs) && parsed.ufs.length > 0 ? String(parsed.ufs[0]).toUpperCase() : "";
      if (/^[A-Z]{2}$/.test(firstUf)) {
        nextUf = firstUf;
        if (!uf) {
          setUf(nextUf);
        }
      }
    } catch {
      // ignore
    }

    return {
      city: nextCity,
      uf: nextUf
    };
  }

  async function resolveIpLocation() {
    try {
      const response = await fetch("/api/locations/ip", {
        method: "GET",
        cache: "no-store"
      });

      if (!response.ok) {
        return null;
      }

      const data = (await response.json().catch(() => null)) as IpLocationResponse | null;
      if (!data) {
        return null;
      }

      const nextUf = typeof data.uf === "string" && /^[A-Z]{2}$/.test(data.uf) ? data.uf : "";
      const nextCity = typeof data.city === "string" ? data.city.trim().slice(0, 120) : "";

      if (!nextUf && !nextCity) {
        return null;
      }

      return {
        uf: nextUf,
        city: nextCity
      };
    } catch {
      return null;
    }
  }

  async function bootstrapInitialMap() {
    await loadStates();

    const fromPreferences = hydrateRadarPreferences();
    let nextUf = fromPreferences.uf;
    let nextCity = fromPreferences.city;

    if (!nextUf && !nextCity) {
      const fromIp = await resolveIpLocation();
      if (fromIp) {
        nextUf = fromIp.uf;
        nextCity = fromIp.city;
      }
    }

    if (nextUf) {
      setUf(nextUf);
    }

    if (nextCity) {
      setCity(nextCity);
    }

    fetchMap({
      uf: nextUf,
      city: nextCity
    });
  }

  function fetchMap(next?: {
    query?: string;
    uf?: string;
    city?: string;
    radiusKm?: number;
    daysBack?: number;
    somenteAbertas?: boolean;
    focusPoint?: { lat: number; lng: number } | null;
  }) {
    setError(null);

    const effective = {
      query: (next?.query ?? query).trim(),
      uf: (next?.uf ?? uf).trim().toUpperCase(),
      city: (next?.city ?? city).trim(),
      radiusKm: next?.radiusKm ?? radiusKm,
      daysBack: next?.daysBack ?? daysBack,
      somenteAbertas: next?.somenteAbertas ?? somenteAbertas
    };

    const params = new URLSearchParams({
      radiusKm: String(effective.radiusKm),
      daysBack: String(effective.daysBack),
      somenteAbertas: effective.somenteAbertas ? "1" : "0",
      limit: "5000"
    });

    if (effective.query) {
      params.set("query", effective.query);
    }

    if (effective.uf) {
      params.set("uf", effective.uf);
    }

    if (effective.city) {
      params.set("city", effective.city);
    }

    const cacheKey = createRadarMapCacheKey(effective);
    const cachedResponse = readCachedRadarMapResponse(cacheKey);
    if (cachedResponse && isFreshRadarMapCache(cachedResponse)) {
      setPayload(cachedResponse.response);
    }

    startTransition(async () => {
      try {
        const response = await fetch(`/api/radar/map?${params.toString()}`, {
          method: "GET"
        });

        const data = (await response.json().catch(() => null)) as
          | (RadarMapResponse & { error?: string })
          | null;

        if (!response.ok) {
          setError(data?.error ?? "Falha ao carregar mapa de licitações.");
          return;
        }

        const mapResponse = data as RadarMapResponse;
        setPayload(mapResponse);
        setCityDetailsByKey({});
        persistRadarMapResponse(cacheKey, mapResponse);
        setSelectedCityKey((current) => {
          const nearestKey = findNearestCityKey(
            mapResponse.cities,
            next?.focusPoint ?? userLocation
          );
          if (nearestKey) {
            return nearestKey;
          }

          if (current && mapResponse.cities.some((item) => item.key === current)) {
            return current;
          }

          return mapResponse.topCities[0]?.key ?? null;
        });
      } catch {
        if (cachedResponse) {
          setPayload(cachedResponse.response);
          setError(null);
          return;
        }

        setError("Falha de comunicação ao carregar mapa de licitações.");
      }
    });
  }

  function readCachedRadarMapResponse(searchKey: string) {
    try {
      const raw = window.localStorage.getItem(radarMapResponseStorageKey);
      const cachedResponse = raw ? normalizeStoredRadarMapResponse(JSON.parse(raw)) : null;

      if (cachedResponse?.searchKey !== searchKey) {
        return null;
      }

      return cachedResponse;
    } catch {
      return null;
    }
  }

  function persistRadarMapResponse(searchKey: string, response: RadarMapResponse) {
    try {
      window.localStorage.setItem(
        radarMapResponseStorageKey,
        JSON.stringify({
          searchKey,
          savedAt: new Date().toISOString(),
          response
        })
      );
    } catch {
      // ignore storage errors
    }
  }

  function handleUseCurrentLocation() {
    setLocationError(null);
    setLocationNotice(null);

    if (typeof window === "undefined" || !("geolocation" in navigator)) {
      setLocationError("Seu navegador não suporta geolocalização.");
      return;
    }

    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      (position) => {
        const point = {
          lat: Number(position.coords.latitude.toFixed(6)),
          lng: Number(position.coords.longitude.toFixed(6))
        };
        const nearestUf = resolveNearestUfForCoordinates(point);

        setUserLocation(point);
        setUf(nearestUf);
        setCity("");
        setLocationNotice(
          `Localizacao aplicada. Radar focado em ${nearestUf} (ajuste manualmente se desejar).`
        );
        setIsLocating(false);

        fetchMap({
          uf: nearestUf,
          city: "",
          focusPoint: point
        });
      },
      (reason) => {
        setIsLocating(false);
        setLocationError(resolveGeolocationErrorMessage(reason));
      },
      {
        enableHighAccuracy: false,
        timeout: 15000,
        maximumAge: 300000
      }
    );
  }

  function handleSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    fetchMap();
  }

  function handleFocusUf(selectedUf: string) {
    setUf(selectedUf);
    fetchMap({
      uf: selectedUf
    });
  }

  return (
    <div className="grid gap-4 xl:grid-cols-[320px_minmax(0,1fr)] xl:items-start">
      <Card className="surface-strong self-start xl:sticky xl:top-4 xl:h-fit">
        <CardContent className="space-y-3 pt-4">
          <form className="space-y-3" onSubmit={handleSubmit}>
            <div className="space-y-1.5">
              <Label htmlFor="map-query" className="text-xs">
                Palavra-chave
              </Label>
              <Input
                id="map-query"
                placeholder="Ex.: software, computador, vigilancia"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="map-uf" className="text-xs">
                UF de referencia
              </Label>
              <select
                id="map-uf"
                className="h-12 w-full rounded-xl border border-input/90 bg-card px-4 text-sm outline-none transition focus:border-primary/40 focus:ring-2 focus:ring-ring/25"
                value={uf}
                onChange={(event) => setUf(event.target.value)}
              >
                <option value="">Brasil inteiro</option>
                {states.map((state) => (
                  <option key={state.uf} value={state.uf}>
                    {state.uf} - {state.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="map-city" className="text-xs">
                Cidade preferencial (opcional)
              </Label>
              <Input
                id="map-city"
                placeholder="Ex.: Sao Paulo"
                value={city}
                onChange={(event) => setCity(event.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <Button
                type="button"
                variant="outline"
                className="w-full gap-2"
                onClick={handleUseCurrentLocation}
                disabled={isPending || isLocating}
              >
                {isLocating ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <MapPin className="h-4 w-4" />
                )}
                {isLocating ? "Solicitando localização..." : "Usar minha localização"}
              </Button>
              {locationNotice ? (
                <p className="text-xs text-emerald-700">{locationNotice}</p>
              ) : null}
              {locationError ? <p className="text-xs text-destructive">{locationError}</p> : null}
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Raio tatico (aprox.)</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {radiusOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={cn(
                      "rounded-lg border px-2 py-1.5 text-xs transition",
                      radiusKm === option
                        ? "border-primary/50 bg-primary/10 text-primary"
                        : "border-border/70 bg-white text-muted-foreground hover:bg-secondary/30"
                    )}
                    onClick={() => {
                      setRadiusKm(option);
                      fetchMap({
                        radiusKm: option
                      });
                    }}
                  >
                    {option} km
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <Label className="text-xs">Janela de publicacao</Label>
              <div className="grid grid-cols-2 gap-1.5">
                {daysBackOptions.map((option) => (
                  <button
                    key={option}
                    type="button"
                    className={cn(
                      "rounded-lg border px-2 py-1.5 text-xs transition",
                      daysBack === option
                        ? "border-primary/50 bg-primary/10 text-primary"
                        : "border-border/70 bg-white text-muted-foreground hover:bg-secondary/30"
                    )}
                    onClick={() => {
                      setDaysBack(option);
                      fetchMap({
                        daysBack: option
                      });
                    }}
                  >
                    Ult. {option} dias
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-start gap-2 rounded-xl border border-border/70 bg-secondary/20 px-3 py-2">
              <input
                type="checkbox"
                className="mt-1 h-4 w-4 rounded border-border"
                checked={somenteAbertas}
                onChange={(event) => setSomenteAbertas(event.target.checked)}
              />
              <span className="text-sm text-muted-foreground">
                Apenas licitacoes em janela aberta.
              </span>
            </label>

            <Button type="submit" className="w-full gap-2" disabled={isPending}>
              {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              Atualizar mapa
            </Button>
          </form>

          {error ? (
            <div className="rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive">
              {error}
            </div>
          ) : null}
        </CardContent>
      </Card>

      <div className="space-y-4">
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-5">
          <MetricCard
            label="Licitações"
            value={String(payload.summary.totalOpportunities)}
            hint={
              payload.summary.sampledOpportunities < payload.summary.totalOpportunities
                ? `${payload.summary.sampledOpportunities} carregadas no mapa`
                : "Base filtrada para o mapa"
            }
            tone="info"
          />
          <MetricCard
            label="Cidades"
            value={String(payload.summary.totalCities)}
            hint="Municípios com licitações"
            tone="neutral"
          />
          <MetricCard
            label="UFs"
            value={String(payload.summary.totalStates)}
            hint="Cobertura geografica atual"
            tone="neutral"
          />
          <MetricCard
            label="Ate 48h"
            value={String(payload.summary.openSoon48h)}
            hint="Itens com janela critica"
            tone={payload.summary.openSoon48h > 0 ? "warning" : "success"}
          />
          <MetricCard
            label="Valor estimado"
            value={formatCurrencyAbbreviated(payload.summary.totalEstimatedValue)}
            hint={`Raio ${payload.summary.radiusKm} km`}
            tone="success"
          />
        </div>

        <section className="rounded-xl border border-border bg-white dark:border-[#1E2A44] dark:bg-[#0F172A]">
          <div className="px-5 py-5">
          {isPending ? (
            <div className="workspace-note flex items-center gap-2">
              <Loader2 className="h-4 w-4 animate-spin" />
              Processando mapa...
            </div>
          ) : null}

          {visibleCities.length === 0 && !isPending ? (
            <EmptyState
              icon={MapPin}
              title="Sem pontos para exibir"
              description="Ajuste os filtros para ampliar cobertura do mapa."
            />
          ) : (
            <div className="grid gap-4 xl:grid-cols-[minmax(0,1.25fr)_360px]">
              <div className="space-y-3">
                <div className="relative h-[560px] overflow-hidden rounded-xl border border-border bg-background">
                  <RadarLeafletMap
                    cities={visibleCities as RadarLeafletCityPoint[]}
                    selectedCityKey={selectedCityKey}
                    onSelectCity={setSelectedCityKey}
                    userCenter={userLocation}
                    tacticalRadius={
                      payload.summary.referencePoint
                        ? {
                            center: payload.summary.referencePoint,
                            radiusKm: payload.summary.radiusKm
                          }
                        : null
                    }
                  />
                  <div className="absolute left-3 top-3 z-[500] rounded-lg border border-white/80 bg-white/90 px-2.5 py-1.5 text-[11px] font-medium text-muted-foreground shadow-sm">
                    {visibleCities.length} pontos exibidos
                  </div>
                </div>

                <div className="flex flex-wrap gap-2">
                  <LegendItem tone="bg-cyan-400/80" label="Fluxo regular" />
                  <LegendItem tone="bg-amber-400/80" label="Alto valor" />
                  <LegendItem tone="bg-rose-500/80" label="Ate 48h" />
                </div>
              </div>

              <div className="space-y-3">
                <div className="rounded-xl border border-border bg-background p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    Cidade em foco
                  </p>
                  {selectedCity ? (
                    <div className="mt-2 space-y-2">
                      <p className="text-base font-semibold text-foreground">
                        {selectedCity.city}/{selectedCity.uf}
                      </p>
                      <p className="text-sm text-muted-foreground">
                        {selectedCity.count} licitacoes - {formatCurrencyCompact(selectedCity.totalEstimatedValue)}
                      </p>
                      <p className="text-xs text-muted-foreground">
                        Proxima janela: {formatDeadline(selectedCity.nextDeadline)}
                      </p>

                      <div className="rounded-lg border border-border bg-white p-2.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-muted-foreground">
                          Licitacoes na cidade
                        </p>
                        <div className="mt-2 max-h-[230px] space-y-1.5 overflow-y-auto pr-1">
                          {selectedCityOpportunities.map((entry) => (
                            <Link
                              key={entry.control}
                              href={`/radar/detalhe?controle=${encodeURIComponent(entry.control)}`}
                              className="block rounded-lg border border-border bg-background px-2.5 py-2 transition hover:bg-white"
                            >
                              <p className="text-xs font-medium leading-5 text-foreground break-words">
                                {entry.object ? truncateText(entry.object, 120) : `Controle ${entry.control}`}
                              </p>
                              <p className="mt-1 text-[11px] text-muted-foreground">
                                {formatDeadline(entry.closingDate ?? entry.openingDate)} - {formatCurrencyCompact(entry.estimatedValue)}
                              </p>
                            </Link>
                          ))}
                        </div>
                        {loadingCityDetailsKey === selectedCity.key ? (
                          <p className="mt-2 text-[11px] text-muted-foreground">
                            Carregando mais licitacoes desta cidade...
                          </p>
                        ) : null}
                        {selectedCityTotal > selectedCityOpportunities.length ? (
                          <p className="mt-2 text-[11px] text-muted-foreground">
                            Mostrando {selectedCityOpportunities.length} de {selectedCityTotal} licitacoes desta cidade.
                          </p>
                        ) : null}
                      </div>

                      <div className="flex flex-wrap gap-2 pt-1">
                        <Button asChild size="sm" variant="outline">
                          <Link
                            href={`/radar/detalhe?controle=${encodeURIComponent(
                              selectedCityOpportunities[0]?.control ?? selectedCity.sampleControl
                            )}`}
                            className="gap-1.5"
                          >
                            Ver detalhe
                            <ArrowUpRight className="h-3.5 w-3.5" />
                          </Link>
                        </Button>
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          onClick={() => handleFocusUf(selectedCity.uf)}
                        >
                          Filtrar UF {selectedCity.uf}
                        </Button>
                      </div>
                    </div>
                  ) : (
                    <p className="mt-2 text-sm text-muted-foreground">
                      Clique em um ponto para abrir detalhes operacionais.
                    </p>
                  )}
                </div>

                <div className="rounded-xl border border-border bg-white">
                  <div className="border-b border-border px-3 py-2">
                    <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                      Top cidades
                    </p>
                  </div>
                  <div className="max-h-[390px] space-y-1 overflow-y-auto p-2">
                    {payload.topCities.map((cityPoint) => (
                      <button
                        key={cityPoint.key}
                        type="button"
                        className={cn(
                          "w-full rounded-lg border px-2.5 py-2 text-left transition",
                          selectedCityKey === cityPoint.key
                            ? "border-primary/40 bg-primary/5"
                            : "border-border bg-background hover:bg-white"
                        )}
                        onClick={() => setSelectedCityKey(cityPoint.key)}
                      >
                        <p className="text-sm font-semibold text-foreground">
                          {cityPoint.city}/{cityPoint.uf}
                        </p>
                        <p className="mt-0.5 text-xs text-muted-foreground">
                          {cityPoint.count} licitacoes - {formatCurrencyCompact(cityPoint.totalEstimatedValue)}
                        </p>
                      </button>
                    ))}
                    {payload.topCities.length === 0 ? (
                      <p className="px-2 py-2 text-sm text-muted-foreground">
                        Nenhuma cidade encontrada com os filtros atuais.
                      </p>
                    ) : null}
                  </div>
                </div>

                <div className="rounded-xl border border-border bg-white p-3">
                  <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                    UFs com maior volume
                  </p>
                  <div className="mt-2 space-y-1.5">
                    {payload.states.slice(0, 6).map((statePoint) => (
                      <button
                        key={statePoint.uf}
                        type="button"
                        className="flex w-full items-center justify-between rounded-lg border border-border bg-background px-2.5 py-2 text-left hover:bg-white"
                        onClick={() => handleFocusUf(statePoint.uf)}
                      >
                        <span className="flex items-center gap-2 text-sm text-foreground">
                          <Target className="h-3.5 w-3.5 text-[#2563EB]" />
                          {statePoint.uf}
                        </span>
                        <span className="text-xs font-semibold text-muted-foreground">
                          {statePoint.count} itens
                        </span>
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          )}
          </div>
        </section>
      </div>
    </div>
  );
}

function truncateText(value: string, maxLength: number) {
  const normalized = value.trim();
  if (normalized.length <= maxLength) {
    return normalized;
  }

  return `${normalized.slice(0, Math.max(1, maxLength - 1)).trimEnd()}...`;
}

function resolveCityOpportunities(city: MapCityPoint) {
  if (Array.isArray(city.opportunities) && city.opportunities.length > 0) {
    return city.opportunities;
  }

  return [
    {
      control: city.sampleControl,
      object: city.sampleObject,
      agency: city.sampleAgency,
      openingDate: null,
      closingDate: city.nextDeadline,
      estimatedValue: city.totalEstimatedValue
    }
  ];
}

function formatCurrencyCompact(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value) || value <= 0) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatCurrencyAbbreviated(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value) || value <= 0) {
    return "Sem valor";
  }

  const units = [
    { threshold: 1_000_000_000_000, suffix: "tri" },
    { threshold: 1_000_000_000, suffix: "bi" },
    { threshold: 1_000_000, suffix: "mi" }
  ] as const;

  for (const unit of units) {
    if (value >= unit.threshold) {
      const scaled = value / unit.threshold;
      const rounded =
        scaled >= 100 ? Math.round(scaled) : Number(scaled.toFixed(scaled >= 10 ? 1 : 2));
      const label = new Intl.NumberFormat("pt-BR", {
        minimumFractionDigits: 0,
        maximumFractionDigits: scaled >= 100 ? 0 : scaled >= 10 ? 1 : 2
      }).format(rounded);
      return `${label} ${unit.suffix}`;
    }
  }

  return new Intl.NumberFormat("pt-BR", {
    maximumFractionDigits: 0
  }).format(Math.round(value));
}

function formatDeadline(value: string | null) {
  if (!value) {
    return "Sem data consolidada";
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Sem data consolidada";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit"
  }).format(date);
}

function resolveNearestUfForCoordinates(point: { lat: number; lng: number }) {
  const entries = Object.entries(BRAZIL_STATE_CENTERS);
  if (entries.length === 0) {
    return "SP";
  }

  let nearestUf = entries[0][0];
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const [uf, center] of entries) {
    const distance = haversineDistanceKm(point, center);
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestUf = uf;
    }
  }

  return nearestUf;
}

function findNearestCityKey(
  cities: MapCityPoint[],
  point: { lat: number; lng: number } | null | undefined
) {
  if (!point || cities.length === 0) {
    return null;
  }

  let nearestKey = cities[0].key;
  let nearestDistance = Number.POSITIVE_INFINITY;

  for (const city of cities) {
    const distance = haversineDistanceKm(point, {
      lat: city.lat,
      lng: city.lng
    });
    if (distance < nearestDistance) {
      nearestDistance = distance;
      nearestKey = city.key;
    }
  }

  return nearestKey;
}

function resolveGeolocationErrorMessage(error: GeolocationPositionError) {
  switch (error.code) {
    case error.PERMISSION_DENIED:
      return "Permissão negada. Clique no cadeado do navegador e permita localização para este site.";
    case error.POSITION_UNAVAILABLE:
      return "Não foi possível determinar sua localização agora. Tente novamente em instantes.";
    case error.TIMEOUT:
      return "Tempo limite excedido ao obter sua localização. Tente novamente.";
    default:
      return "Falha ao obter sua localização.";
  }
}

function LegendItem({
  tone,
  label
}: {
  tone: string;
  label: string;
}) {
  return (
    <span className="inline-flex items-center gap-1.5 rounded-full border border-border bg-white px-2.5 py-1 text-xs text-muted-foreground">
      <span className={cn("inline-flex h-2.5 w-2.5 rounded-full", tone)} />
      {label}
    </span>
  );
}
