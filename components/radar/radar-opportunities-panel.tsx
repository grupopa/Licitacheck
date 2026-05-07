"use client";

import type { Route } from "next";
import type { CSSProperties } from "react";
import { useEffect, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  Building2,
  Bell,
  type LucideIcon,
  Filter,
  LayoutGrid,
  ListOrdered,
  Loader2,
  MapPin,
  Rows3,
  Search,
  SlidersHorizontal,
  CheckCircle2,
  AlertTriangle,
  ShieldAlert,
  Star,
  UserCircle,
} from "lucide-react";

import { AnalysisProgressModal } from "@/components/shared/analysis-progress-modal";
import { EmptyState } from "@/components/shared/empty-state";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import type { BrazilState } from "@/lib/brazil-geo";
import { formatCnpj, isValidCnpj, normalizeCnpj } from "@/lib/cnpj";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { cn } from "@/lib/utils";

import type {
  AnalysisPipelineState,
  AnalysisPipelineStatus,
  FilterMode,
  ImportExperienceStage,
  PersistedRadarResponseCache,
  PersistedRadarSearchState,
  RadarBusinessProfile,
  RadarMagicResponse,
  RadarOpportunity,
  RadarPreferences,
  RadarPreferencesPayload,
  RadarQuickPreset,
  RadarResultScope,
  RadarSearchResponse,
  RadarSearchSnapshot,
  RadarSortOption,
  RadarViewMode,
} from "./radar-types";
import {
  defaultPreferences,
  defaultRadarState,
  FAVORITES_STORAGE_KEY,
  importExperienceSteps,
  PREFERENCES_STORAGE_KEY,
  RADAR_DEFAULT_DAYS_BACK,
  RADAR_SEARCH_PAGE_SIZE,
  radarModalityOptions,
  radarSortOptions,
  REJECTED_STORAGE_KEY,
  SEARCH_RESPONSE_STORAGE_KEY,
  SEARCH_STATE_STORAGE_KEY,
  VIEW_MODE_STORAGE_KEY,
} from "./radar-types";
import {
  computeOpportunityRiskSignal,
  createRadarSearchCacheKey,
  dedupeRadarOpportunities,
  defaultOpportunityInsight,
  formatCurrency,
  formatDistanceKm,
  formatEditalAvailability,
  formatInteger,
  formatItemQuality,
  formatLocation,
  formatOpportunityConfidence,
  formatOpportunityDeadlineLabel,
  formatOpportunitySource,
  formatPortalEnrichmentStatus,
  formatProcessingStage,
  formatRadarCardObject,
  formatRadarEditalReference,
  formatStartAnalysisError,
  getFilterModeLabel,
  isFreshRadarResponseCache,
  matchQuickPreset,
  normalizeCityText,
  normalizeRadarPreferences,
  normalizeStoredRadarResponseCache,
  normalizeStoredRadarSearchState,
  pause,
  resolveConfidenceTone,
  resolveImportExperienceProgress,
  resolveImportExperienceStepIndex,
  resolveOpportunityCardStatus,
  resolvePortalStatusTone,
  resolveProcessingStageTone,
  rotateRadarItems,
  shouldPreserveApiRelevanceOrder,
  sortRadarItems,
  summarizeRadarAiFeedback,
  getReferenceTimestamp,
} from "./radar-utils";
import { AnalysisActionButton, OpportunityCard, SignalBadge } from "./radar-opportunity-card";

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [isSavingPreferences, startSavingPreferences] = useTransition();
  const [isApplyingMagicPreferences, startApplyingMagicPreferences] = useTransition();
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
  const daysBack = String(RADAR_DEFAULT_DAYS_BACK);
  const [page, setPage] = useState(1);
  const [filterMode, setFilterMode] = useState<FilterMode>("estado");
  const [sortBy, setSortBy] = useState<RadarSortOption>("relevance");
  const [viewMode, setViewMode] = useState<RadarViewMode>("grid");
  const [resultScope, setResultScope] = useState<RadarResultScope>("all");
  const [quickPreset, setQuickPreset] = useState<RadarQuickPreset>("all");
  const [response, setResponse] = useState<RadarSearchResponse>(defaultRadarState);
  const [favorites, setFavorites] = useState<Record<string, RadarOpportunity>>({});
  const [rejected, setRejected] = useState<Record<string, RadarOpportunity>>({});
  const [preferences, setPreferences] = useState<RadarPreferences>(defaultPreferences);
  const [businessProfile, setBusinessProfile] = useState<RadarBusinessProfile | null>(null);
  const [magicCnpj, setMagicCnpj] = useState("");
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiSearchSummary, setAiSearchSummary] = useState<string | null>(null);
  const [aiSearchSignals, setAiSearchSignals] = useState<string[]>([]);
  const [importError, setImportError] = useState<string | null>(null);
  const [importingControls, setImportingControls] = useState<Record<string, true>>({});
  const [addingAgendaControls, setAddingAgendaControls] = useState<Record<string, true>>({});
  const [analysisPipelineState, setAnalysisPipelineState] = useState<
    Record<string, AnalysisPipelineState>
  >({});
  const [toastMessage, setToastMessage] = useState<string | null>(null);
  const [importExperience, setImportExperience] = useState<{
    control: string;
    title: string;
    stage: ImportExperienceStage;
  } | null>(null);
  const [rotationOffset, setRotationOffset] = useState(() => Math.floor(Math.random() * 10_000));
  const [bootstrapSearchCompleted, setBootstrapSearchCompleted] = useState(false);
  const [restoredSearchState, setRestoredSearchState] = useState<PersistedRadarSearchState | null>(
    null
  );
  const [showCnpjOnboarding, setShowCnpjOnboarding] = useState(false);
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [onboardingError, setOnboardingError] = useState<string | null>(null);
  const [cnpjProgressStep, setCnpjProgressStep] = useState(0);

  const favoriteItems = useMemo(
    () =>
      Object.values(favorites).sort((left, right) =>
        left.caseName.localeCompare(right.caseName, "pt-BR")
      ),
    [favorites]
  );
  const rejectedItems = useMemo(
    () =>
      Object.values(rejected).sort(
        (left, right) => getReferenceTimestamp(right) - getReferenceTimestamp(left)
      ),
    [rejected]
  );

  const isTop50Mode = filterMode === "top50";
  const responseItems = useMemo(() => dedupeRadarOpportunities(response.items), [response.items]);
  const searchItems = isTop50Mode ? responseItems.slice(0, 50) : responseItems;
  const savedItems = useMemo(
    () => favoriteItems.filter((item) => !rejected[item.numeroControlePncp]),
    [favoriteItems, rejected]
  );
  const allItems = useMemo(
    () =>
      (filterMode === "favoritos" ? favoriteItems : searchItems).filter(
        (item) => !rejected[item.numeroControlePncp]
      ),
    [favoriteItems, filterMode, rejected, searchItems]
  );
  const visibleItems =
    resultScope === "saved" ? savedItems : resultScope === "rejected" ? rejectedItems : allItems;
  const quickFilteredItems = useMemo(
    () => visibleItems.filter((item) => matchQuickPreset(item, quickPreset)),
    [quickPreset, visibleItems]
  );
  const allItemsTotal =
    filterMode === "favoritos" ? savedItems.length : isTop50Mode ? allItems.length : response.total;
  const visibleTotal =
    resultScope === "all"
      ? allItemsTotal
      : resultScope === "saved"
        ? savedItems.length
        : rejectedItems.length;
  const pageSize = isTop50Mode ? 50 : response.pageSize;
  const keepApiOrderForRelevance =
    resultScope === "all" &&
    filterMode !== "favoritos" &&
    shouldPreserveApiRelevanceOrder(response.ai);
  const sortedVisibleItems = useMemo(
    () => sortRadarItems(quickFilteredItems, sortBy, keepApiOrderForRelevance),
    [keepApiOrderForRelevance, quickFilteredItems, sortBy]
  );
  const renderItems = useMemo(() => {
    const shouldRotate =
      resultScope === "all" &&
      filterMode !== "favoritos" &&
      quickPreset === "all" &&
      sortBy === "relevance";

    if (!shouldRotate) {
      return sortedVisibleItems;
    }

    return rotateRadarItems(sortedVisibleItems, rotationOffset);
  }, [
    filterMode,
    quickPreset,
    resultScope,
    rotationOffset,
    sortBy,
    sortedVisibleItems
  ]);
  const renderedCount = renderItems.length;
  const hasImportInFlight = Object.keys(importingControls).length > 0;
  const quickPresetCounts = useMemo(
    () => ({
      all: visibleItems.length,
      open: visibleItems.filter((item) => matchQuickPreset(item, "open")).length,
      critical: visibleItems.filter((item) => matchQuickPreset(item, "critical")).length,
      high_value: visibleItems.filter((item) => matchQuickPreset(item, "high_value")).length,
      without_value: visibleItems.filter((item) => matchQuickPreset(item, "without_value")).length,
      prioritize_ai: visibleItems.filter((item) => matchQuickPreset(item, "prioritize_ai")).length,
      analyze_ai: visibleItems.filter((item) => matchQuickPreset(item, "analyze_ai")).length,
      risk_ai: visibleItems.filter((item) => matchQuickPreset(item, "risk_ai")).length,
      high_confidence_ai: visibleItems.filter((item) => matchQuickPreset(item, "high_confidence_ai"))
        .length
    }),
    [visibleItems]
  );
  const canPaginateResults =
    resultScope === "all" &&
    filterMode !== "favoritos" &&
    !isTop50Mode &&
    quickPreset === "all" &&
    allItemsTotal > pageSize;

  const totalPages = useMemo(() => {
    if (pageSize <= 0) {
      return 1;
    }

    return Math.max(1, Math.ceil(allItemsTotal / pageSize));
  }, [allItemsTotal, pageSize]);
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

  const hasSavedPreferenceSignal = useMemo(() => {
    return Boolean(
      preferences.keywords.trim() ||
        preferences.city.trim() ||
        preferences.ufs.length > 0 ||
        preferences.modalities.length > 0
    );
  }, [preferences]);

  const hasRegisteredBusinessCnpj = useMemo(() => {
    const digits = String(businessProfile?.cnpj ?? "").replace(/\D/g, "");
    return digits.length === 14;
  }, [businessProfile?.cnpj]);

  useEffect(() => {
    if (!showCnpjOnboarding) {
      setCnpjProgressStep(0);
      return;
    }

    if (!isApplyingMagicPreferences) {
      return;
    }

    setCnpjProgressStep(1);
    const timer1 = window.setTimeout(() => setCnpjProgressStep(2), 550);
    const timer2 = window.setTimeout(() => setCnpjProgressStep(3), 1250);
    const timer3 = window.setTimeout(() => setCnpjProgressStep(4), 2150);

    return () => {
      window.clearTimeout(timer1);
      window.clearTimeout(timer2);
      window.clearTimeout(timer3);
    };
  }, [showCnpjOnboarding, isApplyingMagicPreferences]);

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

      const rawRejected = window.localStorage.getItem(REJECTED_STORAGE_KEY);
      if (rawRejected) {
        setRejected(JSON.parse(rawRejected) as Record<string, RadarOpportunity>);
      }

      const rawViewMode = window.localStorage.getItem(VIEW_MODE_STORAGE_KEY);
      if (rawViewMode === "grid" || rawViewMode === "list") {
        setViewMode(rawViewMode);
      }

      const rawSearchState = window.localStorage.getItem(SEARCH_STATE_STORAGE_KEY);
      const storedSearchState = rawSearchState
        ? normalizeStoredRadarSearchState(JSON.parse(rawSearchState))
        : null;

      if (storedSearchState) {
        setRestoredSearchState(storedSearchState);
        setFilterMode(storedSearchState.filterMode);
        setQuery(storedSearchState.query);
        setUf(storedSearchState.uf);
        setCity(storedSearchState.city);
        setModality(storedSearchState.modality);
        setPage(storedSearchState.page);

        const rawCachedResponse = window.localStorage.getItem(SEARCH_RESPONSE_STORAGE_KEY);
        const cachedResponse = rawCachedResponse
          ? normalizeStoredRadarResponseCache(JSON.parse(rawCachedResponse))
          : null;
        const cacheKey = createRadarSearchCacheKey(
          storedSearchState.filterMode,
          storedSearchState,
          storedSearchState.page
        );

        if (cachedResponse?.searchKey === cacheKey) {
          setResponse(cachedResponse.response);
          const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
          setAiSearchSummary(aiFeedback.summary);
          setAiSearchSignals(aiFeedback.signals);
        }
      }
    } catch {
      // ignore local storage errors
    }

    void loadUserPreferences();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!bootstrapSearchCompleted) {
      return;
    }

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
    if (!preferencesLoaded || bootstrapSearchCompleted) {
      return;
    }

    if (!hasRegisteredBusinessCnpj) {
      setShowCnpjOnboarding(true);
    }

    if (restoredSearchState) {
      setFilterMode(restoredSearchState.filterMode);
      fetchRadarData(restoredSearchState.page, {
        ...restoredSearchState,
        filterMode: restoredSearchState.filterMode
      });
    } else if (hasSavedPreferenceSignal) {
      setFilterMode("preferencias");
      fetchRadarData(1, {
        filterMode: "preferencias",
        query: preferences.keywords.trim(),
        city: preferences.city.trim(),
        daysBack: String(preferences.daysBack || RADAR_DEFAULT_DAYS_BACK),
        ufs: preferences.ufs.map((value) => value.trim().toUpperCase()).filter(Boolean),
        modalities: preferences.modalities.map((value) => value.trim()).filter(Boolean)
      });
    } else {
      fetchRadarData(1);
    }

    setBootstrapSearchCompleted(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    preferencesLoaded,
    bootstrapSearchCompleted,
    hasRegisteredBusinessCnpj,
    hasSavedPreferenceSignal,
    restoredSearchState
  ]);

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
        method: "GET"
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
        method: "GET"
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

      const payload = (await result.json()) as RadarPreferencesPayload;
      const data = payload.preferences;
      const normalized = normalizeRadarPreferences(data);
      setPreferences(normalized);
      persistPreferencesLocally(normalized);
      setBusinessProfile(payload.businessProfile ?? null);

      if (payload.businessProfile?.cnpj) {
        setMagicCnpj(formatCnpj(payload.businessProfile.cnpj));
      }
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
      daysBack: daysBack.trim() || String(RADAR_DEFAULT_DAYS_BACK),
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
      snapshot.daysBack = String(preferences.daysBack || RADAR_DEFAULT_DAYS_BACK);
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

  function persistRadarSearchState(
    mode: FilterMode,
    snapshot: RadarSearchSnapshot,
    selectedPage: number
  ) {
    if (mode === "favoritos") {
      return;
    }

    try {
      window.localStorage.setItem(
        SEARCH_STATE_STORAGE_KEY,
        JSON.stringify({
          ...snapshot,
          filterMode: mode,
          page: selectedPage
        })
      );
    } catch {
      // ignore local storage errors
    }
  }

  function persistRadarSearchResponse(
    mode: FilterMode,
    snapshot: RadarSearchSnapshot,
    selectedPage: number,
    payload: RadarSearchResponse
  ) {
    if (mode === "favoritos") {
      return;
    }

    try {
      window.localStorage.setItem(
        SEARCH_RESPONSE_STORAGE_KEY,
        JSON.stringify({
          searchKey: createRadarSearchCacheKey(mode, snapshot, selectedPage),
          savedAt: new Date().toISOString(),
          response: payload
        })
      );
    } catch {
      // ignore local storage errors
    }
  }

  function readCachedRadarSearchResponse(
    mode: FilterMode,
    snapshot: RadarSearchSnapshot,
    selectedPage: number
  ) {
    if (mode === "favoritos") {
      return null;
    }

    try {
      const rawCachedResponse = window.localStorage.getItem(SEARCH_RESPONSE_STORAGE_KEY);
      const cachedResponse = rawCachedResponse
        ? normalizeStoredRadarResponseCache(JSON.parse(rawCachedResponse))
        : null;
      const cacheKey = createRadarSearchCacheKey(mode, snapshot, selectedPage);

      if (cachedResponse?.searchKey !== cacheKey) {
        return null;
      }

      return cachedResponse;
    } catch {
      return null;
    }
  }

  function fetchRadarData(
    customPage?: number,
    overrides?: Partial<RadarSearchSnapshot> & { filterMode?: FilterMode }
  ) {
    setError(null);
    setNotice(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);

    const selectedPage = customPage ?? page;
    const mode = overrides?.filterMode ?? filterMode;
    const snapshot = buildCurrentSnapshot(mode, overrides);
    const params = new URLSearchParams();
    persistRadarSearchState(mode, snapshot, selectedPage);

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
    params.set("pageSize", mode === "top50" ? "50" : String(RADAR_SEARCH_PAGE_SIZE));

    const cachedResponse = readCachedRadarSearchResponse(mode, snapshot, selectedPage);
    if (cachedResponse && isFreshRadarResponseCache(cachedResponse)) {
      setResponse(cachedResponse.response);
      const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
      setAiSearchSummary(aiFeedback.summary);
      setAiSearchSignals(aiFeedback.signals);
    }

    startTransition(async () => {
      try {
        const result = await fetch(`/api/radar/opportunities?${params.toString()}`, {
          method: "GET"
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as { error?: string } | null;
          setError(payload?.error ?? "Falha ao carregar licitacoes do Radar.");
          setAiSearchSummary(null);
          setAiSearchSignals([]);
          return;
        }

        const payload = (await result.json()) as RadarSearchResponse;
        setResponse(payload);
        persistRadarSearchResponse(mode, snapshot, selectedPage, payload);
        setRotationOffset(Math.floor(Math.random() * 10_000));
        const aiFeedback = summarizeRadarAiFeedback(payload.ai);
        setAiSearchSummary(aiFeedback.summary);
        setAiSearchSignals(aiFeedback.signals);
      } catch {
        if (cachedResponse) {
          setResponse(cachedResponse.response);
          const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
          setAiSearchSummary(aiFeedback.summary);
          setAiSearchSignals(aiFeedback.signals);
          setNotice("Mostrando resultado salvo localmente enquanto a base oficial nao responde.");
          return;
        }

        setError("Falha de comunicacao ao buscar licitacoes na base oficial.");
        setAiSearchSummary(null);
        setAiSearchSignals([]);
      }
    });
  }

  function submitRadarSearch() {
    setQuickPreset("all");

    if (filterMode === "favoritos") {
      const nextMode: FilterMode = "estado";
      setFilterMode(nextMode);
      setResultScope("all");
      setPage(1);
      fetchRadarData(1, { filterMode: nextMode });
      return;
    }

    if (filterMode === "preferencias") {
      const hasManualQuery = query.trim().length > 0;
      if (hasManualQuery) {
        const nextMode: FilterMode = "estado";
        setFilterMode(nextMode);
        setResultScope("all");
        setPage(1);
        fetchRadarData(1, { filterMode: nextMode });
        return;
      }

      setResultScope("all");
      applyPreferencesSearch();
      return;
    }

    setResultScope("all");
    setPage(1);
    fetchRadarData(1);
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitRadarSearch();
  }

  function clearRadarFilters() {
    const nextMode: FilterMode = "estado";
    const nextDaysBack = String(RADAR_DEFAULT_DAYS_BACK);

    setQuery("");
    setUf("");
    setCity("");
    setModality("");
    setQuickPreset("all");
    setResultScope("all");
    setSortBy("relevance");
    setFilterMode(nextMode);
    setPage(1);
    fetchRadarData(1, {
      filterMode: nextMode,
      query: "",
      uf: "",
      city: "",
      modality: "",
      daysBack: nextDaysBack,
      ufs: [],
      modalities: []
    });
  }

  function updateFavorites(next: Record<string, RadarOpportunity>) {
    setFavorites(next);

    try {
      window.localStorage.setItem(FAVORITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  }

  function updateRejected(next: Record<string, RadarOpportunity>) {
    setRejected(next);

    try {
      window.localStorage.setItem(REJECTED_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore storage failures
    }
  }

  function toggleFavorite(item: RadarOpportunity) {
    if (rejected[item.numeroControlePncp]) {
      return;
    }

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

  function toggleRejected(item: RadarOpportunity) {
    const next = { ...rejected };

    if (next[item.numeroControlePncp]) {
      delete next[item.numeroControlePncp];
      updateRejected(next);
      return;
    }

    next[item.numeroControlePncp] = item;
    updateRejected(next);

    if (favorites[item.numeroControlePncp]) {
      const nextFavorites = { ...favorites };
      delete nextFavorites[item.numeroControlePncp];
      updateFavorites(nextFavorites);
    }
  }

  function isRejected(control: string) {
    return Boolean(rejected[control]);
  }

  function handleSelectMode(mode: FilterMode) {
    setImportError(null);
    setError(null);
    setNotice(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);
    setFilterMode(mode);
    setQuickPreset("all");
    setPage(1);

    if (mode === "favoritos") {
      setResultScope("saved");
    }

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

    setResultScope("all");
    setQuickPreset("all");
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

  function applyMagicPreferences(
    autoSearch: boolean,
    options?: {
      silent?: boolean;
      keepCurrentMode?: boolean;
      onSuccess?: () => void;
    }
  ) {
    const trimmedCnpj = magicCnpj.trim();
    const normalizedInputCnpj = normalizeCnpj(trimmedCnpj);

    const setMagicError = (message: string) => {
      if (showCnpjOnboarding) {
        setOnboardingError(message);
      }
      setError(message);
    };

    if (!trimmedCnpj) {
      setMagicError("Informe um CNPJ para gerar preferencias por CNAE.");
      return;
    }

    if (normalizedInputCnpj.length !== 14 || !isValidCnpj(normalizedInputCnpj)) {
      setMagicError("Informe um CNPJ valido com 14 digitos para continuar.");
      return;
    }

    setOnboardingError(null);
    setError(null);
    if (!options?.silent) {
      setNotice(null);
    }
    setAiSearchSummary(null);
    setAiSearchSignals([]);

    startApplyingMagicPreferences(async () => {
      try {
        const requestPreferences = normalizeRadarPreferences(preferences);
        const result = await fetch("/api/radar/preferences/magic", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            cnpj: normalizedInputCnpj,
            apply: true,
            daysBack: requestPreferences.daysBack
          })
        });

        const payload = (await result.json().catch(() => null)) as RadarMagicResponse | null;
        if (!result.ok) {
          setMagicError(payload?.error ?? "Falha ao gerar preferencias por CNPJ.");
          return;
        }

        const normalized = normalizeRadarPreferences(payload?.preferences ?? defaultPreferences);
        setPreferences(normalized);
        persistPreferencesLocally(normalized);
        setPreferencesLoaded(true);
        setBusinessProfile(payload?.businessProfile ?? null);

        if (payload?.businessProfile?.cnpj) {
          setMagicCnpj(formatCnpj(payload.businessProfile.cnpj));
        }

        const previewTotal = payload?.preview?.total ?? 0;
        if (!options?.silent) {
          setNotice(
            previewTotal > 0
              ? `Preferencias por CNAE aplicadas. ${previewTotal} licitacoes encontradas na base atual.`
              : "Preferencias por CNAE aplicadas. Ajuste filtros para ampliar o resultado."
          );
        }

        if (autoSearch) {
          if (!options?.keepCurrentMode) {
            setFilterMode("preferencias");
          }
          setResultScope("all");
          setQuickPreset("all");
          setPage(1);
          fetchRadarData(1, {
            filterMode: "preferencias",
            query: normalized.keywords,
            city: normalized.city,
            daysBack: String(normalized.daysBack),
            ufs: normalized.ufs,
            modalities: normalized.modalities
          });
        }

        setBootstrapSearchCompleted(true);
        options?.onSuccess?.();
      } catch {
        setMagicError("Falha de comunicacao ao aplicar preferencias por CNPJ.");
      }
    });
  }

  function showToast(message: string) {
    setToastMessage(message);
    window.setTimeout(() => {
      setToastMessage((current) => (current === message ? null : current));
    }, 2600);
  }

  function handleImport(item: RadarOpportunity, options?: { reanalyze?: boolean }) {
    const control = item.numeroControlePncp;
    if (importingControls[control]) {
      return;
    }

    setImportError(null);
    setImportExperience({
      control,
      title: formatRadarEditalReference(item),
      stage: "importing"
    });
    setImportingControls((current) => ({
      ...current,
      [control]: true
    }));

    (async () => {
      try {
        const result = await fetch("/api/analysis/start", {
          method: "POST",
          headers: {
            "Content-Type": "application/json"
          },
          body: JSON.stringify({
            editalId: control,
            reanalyze: Boolean(options?.reanalyze)
          })
        });

        if (!result.ok) {
          const payload = (await result.json().catch(() => null)) as
            | { error?: string; details?: unknown }
            | null;
          const message = formatStartAnalysisError(payload);
          setImportError(message);
          showToast(message);
          setImportExperience((current) =>
            current?.control === control ? { ...current, stage: "error" } : current
          );
          window.setTimeout(() => {
            setImportExperience((current) => (current?.control === control ? null : current));
          }, 1700);
          return;
        }

        const payload = (await result.json()) as {
          editalId: string;
          analysisId: string | null;
          status: AnalysisPipelineStatus;
          message?: string;
        };
        setAnalysisPipelineState((current) => ({
          ...current,
          [control]: {
            status: payload.status,
            analysisId: payload.analysisId
          }
        }));
        setImportExperience((current) =>
          current?.control === control ? { ...current, stage: "success" } : current
        );
        showToast(payload.message ?? "Edital enviado para análise");
        await pause(240);
        window.setTimeout(() => {
          setImportExperience((current) => (current?.control === control ? null : current));
        }, 900);
        router.refresh();
      } catch {
        const message = "Falha de comunicacao ao enviar edital para analise.";
        setImportError(message);
        showToast(message);
        setImportExperience((current) =>
          current?.control === control ? { ...current, stage: "error" } : current
        );
        window.setTimeout(() => {
          setImportExperience((current) => (current?.control === control ? null : current));
        }, 1700);
      } finally {
        setImportingControls((current) => {
          if (!current[control]) {
            return current;
          }

          const next = { ...current };
          delete next[control];
          return next;
        });
      }
    })();
  }

  async function handleAddToAgenda(item: RadarOpportunity) {
    const control = item.numeroControlePncp;
    if (addingAgendaControls[control]) {
      return;
    }

    setAddingAgendaControls((current) => ({
      ...current,
      [control]: true
    }));

    try {
      const response = await fetch("/api/agenda", {
        method: "POST",
        credentials: "include",
        headers: {
          "Content-Type": "application/json"
        },
        body: JSON.stringify({
          opportunityId: control,
          createdFrom: "radar"
        })
      });
      const payload = (await response.json().catch(() => null)) as { error?: string } | null;

      if (!response.ok) {
        showToast(payload?.error ?? "Falha ao adicionar na agenda.");
        return;
      }

      showToast("Oportunidade adicionada na agenda.");
    } catch {
      showToast("Falha de comunicacao com a agenda.");
    } finally {
      setAddingAgendaControls((current) => {
        if (!current[control]) {
          return current;
        }

        const next = { ...current };
        delete next[control];
        return next;
      });
    }
  }

  const resultScopeTabs: Array<{
    key: RadarResultScope;
    label: string;
    count: number;
    countLabel: string;
  }> = [
    { key: "all", label: "Todas", count: allItemsTotal, countLabel: String(allItemsTotal) },
    { key: "saved", label: "Salvas", count: savedItems.length, countLabel: String(savedItems.length) },
    {
      key: "rejected",
      label: "Rejeitadas",
      count: rejectedItems.length,
      countLabel: String(rejectedItems.length)
    }
  ];
  const quickPresetTabs: Array<{ key: RadarQuickPreset; label: string; count: number }> = [
    { key: "all", label: "Tudo", count: quickPresetCounts.all },
    { key: "open", label: "Em prazo", count: quickPresetCounts.open },
    { key: "critical", label: "Ate 48h", count: quickPresetCounts.critical },
    { key: "prioritize_ai", label: "Priorizar IA", count: quickPresetCounts.prioritize_ai },
    { key: "analyze_ai", label: "Analisar IA", count: quickPresetCounts.analyze_ai },
    { key: "risk_ai", label: "Risco IA", count: quickPresetCounts.risk_ai },
    {
      key: "high_confidence_ai",
      label: "Alta confianca IA",
      count: quickPresetCounts.high_confidence_ai
    },
    { key: "high_value", label: "Alto valor", count: quickPresetCounts.high_value },
    { key: "without_value", label: "Sem valor", count: quickPresetCounts.without_value }
  ];
  const onboardingSteps = [
    "Validando CNPJ",
    "Buscando dados da empresa",
    "Lendo CNAEs e gerando palavras-chave",
    "Salvando preferencias automaticamente"
  ];
  const visibleResultScopeTabs = showAdvancedControls
    ? resultScopeTabs
    : resultScopeTabs.filter((tab) => tab.key !== "rejected" || resultScope === "rejected");
  const visibleQuickPresetTabs = showAdvancedControls
    ? quickPresetTabs
    : quickPresetTabs.filter(
        (tab) =>
          tab.key === quickPreset ||
          tab.key === "all" ||
          tab.key === "open" ||
          tab.key === "critical" ||
          tab.key === "prioritize_ai" ||
          tab.key === "analyze_ai" ||
          tab.key === "risk_ai"
      );
  const visibleSortOptions = showAdvancedControls
    ? radarSortOptions
    : radarSortOptions.filter(
        (option) =>
          option.value === sortBy ||
          option.value === "relevance" ||
          option.value === "decision_confidence" ||
          option.value === "opening_soon" ||
          option.value === "highest_value"
      );
  const onboardingCompleted = cnpjProgressStep >= onboardingSteps.length + 1;
  const onboardingProgressPercent = onboardingCompleted
    ? 100
    : cnpjProgressStep > 0
      ? Math.min(92, cnpjProgressStep * 24)
      : 0;
  const statusCounts = useMemo(() => {
    const counts = {
      good: 0,
      analyze: 0,
      risk: 0
    };

    for (const item of visibleItems) {
      const status = resolveOpportunityCardStatus(item, computeOpportunityRiskSignal(item).level);

      if (status.label === "Boa oportunidade") {
        counts.good += 1;
      } else if (status.label === "Risco alto") {
        counts.risk += 1;
      } else {
        counts.analyze += 1;
      }
    }

    return counts;
  }, [visibleItems]);
  const potentialCount = statusCounts.good + statusCounts.analyze;
  const dashboardTabs = [
    {
      label: "Todos na página",
      count: visibleItems.length,
      countLabel: String(visibleItems.length),
      active: resultScope === "all" && quickPreset === "all",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("all");
      }
    },
    {
      label: "Boas na página",
      count: statusCounts.good,
      countLabel: String(statusCounts.good),
      active: resultScope === "all" && quickPreset === "prioritize_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("prioritize_ai");
      }
    },
    {
      label: "Vale analisar na página",
      count: statusCounts.analyze,
      countLabel: String(statusCounts.analyze),
      active: resultScope === "all" && quickPreset === "analyze_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("analyze_ai");
      }
    },
    {
      label: "Risco alto na página",
      count: statusCounts.risk,
      countLabel: String(statusCounts.risk),
      active: resultScope === "all" && quickPreset === "risk_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("risk_ai");
      }
    },
    {
      label: "Favoritos",
      count: savedItems.length,
      countLabel: String(savedItems.length),
      active: resultScope === "saved",
      onClick: () => setResultScope("saved")
    }
  ];
  const handleChangeResultsPage = (nextPage: number) => {
    const safePage = Math.min(totalPages, Math.max(1, nextPage));

    setPage(safePage);
    window.requestAnimationFrame(() => {
      document
        .getElementById("radar-results-start")
        ?.scrollIntoView({ behavior: "smooth", block: "start" });
    });
  };

  return (
    <>
      <div className="min-h-screen rounded-none bg-[#07111F] p-4 text-white shadow-[0_24px_80px_-48px_rgba(2,6,23,0.9)] sm:rounded-[28px] sm:p-6">
        <header className="flex flex-col gap-4 border-b border-white/10 pb-5 lg:flex-row lg:items-center lg:justify-between">
          <div className="flex items-center gap-3">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-emerald-400 text-lg font-black text-slate-950">
              L
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-emerald-300">
                Licitacheck
              </p>
              <h1 className="text-xl font-semibold tracking-tight text-white sm:text-3xl">
                Painel de oportunidades
              </h1>
            </div>
          </div>

          <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center">
            {/* Search — full width on mobile, fixed on sm+ */}
            <div className="relative min-w-0 w-full sm:w-80 sm:flex-none">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
              <Input
                aria-label="Buscar oportunidades"
                className="h-11 rounded-2xl border-white/10 bg-white/8 pl-9 pr-12 text-white placeholder:text-slate-400 focus:border-emerald-300/50"
                placeholder="Buscar por objeto, órgão ou palavra-chave"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitRadarSearch();
                  }
                }}
              />
              <button
                type="button"
                aria-label="Aplicar busca por palavra-chave"
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl bg-emerald-400 text-slate-950 transition hover:bg-emerald-300 disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isPending}
                onClick={submitRadarSearch}
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              </button>
            </div>
            {/* Action row — wraps naturally on small screens */}
            <div className="flex flex-wrap items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-11 rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14"
                onClick={() => setShowAdvancedControls((current) => !current)}
              >
                <SlidersHorizontal className="mr-2 h-4 w-4" />
                Filtros
              </Button>
              <Button asChild className="h-11 rounded-2xl bg-emerald-400 px-5 text-slate-950 hover:bg-emerald-300">
                <Link href={"/opportunities/new" as Route}>Analisar novo edital</Link>
              </Button>
              {/* Bell and account links hidden on mobile — already in app header/sidebar */}
              <Link
                href={"/notifications" as Route}
                aria-label="Abrir notificações"
                className="hidden h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/8 text-slate-200 transition hover:bg-white/14 sm:flex"
              >
                <Bell className="h-4 w-4" />
              </Link>
              <Link
                href={"/account" as Route}
                aria-label="Abrir minha conta"
                className="hidden h-11 w-11 items-center justify-center rounded-2xl border border-white/10 bg-white/8 text-slate-200 transition hover:bg-white/14 sm:flex"
              >
                <UserCircle className="h-5 w-5" />
              </Link>
            </div>
          </div>
        </header>

        <div className="mt-5 rounded-3xl border border-emerald-300/20 bg-emerald-300/10 px-5 py-4">
          <p className="text-lg font-semibold text-white">
            Nesta página você tem <span className="text-emerald-300">{potentialCount}</span> oportunidades com potencial real
          </p>
          <p className="mt-1 text-sm text-slate-300">
            Esse resumo considera os itens exibidos agora. O total geral da busca aparece separado logo abaixo.
          </p>
        </div>

        <section className="mt-5 grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5">
          {isPending ? (
            <>
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
              <DashboardMetricSkeleton />
            </>
          ) : (
            <>
              <DashboardMetric label="Exibidas nesta página" value={String(renderedCount)} icon={Search} />
              <DashboardMetric label="Total encontrado" value={String(visibleTotal)} icon={Search} />
              <DashboardMetric label="Boas nesta página" value={String(statusCounts.good)} tone="success" icon={CheckCircle2} />
              <DashboardMetric label="Vale analisar nesta página" value={String(statusCounts.analyze)} tone="warning" icon={AlertTriangle} />
              <DashboardMetric label="Risco alto nesta página" value={String(statusCounts.risk)} tone="danger" icon={ShieldAlert} />
            </>
          )}
        </section>

        <section className="mt-5 rounded-3xl border border-white/10 bg-white/[0.06] p-4">
          <div className="flex flex-wrap items-end gap-3">
            <FilterSelect
              label="Modalidade"
              value={modality}
              onChange={(value) => {
                setFilterMode("modalidade");
                setModality(value);
              }}
              options={[{ value: "", label: "Todas" }, ...radarModalityOptions.map((option) => ({ value: option, label: option }))]}
            />
            <FilterSelect
              label="Localização"
              value={uf}
              onChange={(value) => {
                setFilterMode(city ? "cidade" : "estado");
                setUf(value);
              }}
              options={[{ value: "", label: "Todos" }, ...states.map((state) => ({ value: state.uf, label: state.uf }))]}
            />
            <div className="min-w-40 flex-1">
              <label className="text-xs font-medium text-slate-400">Cidade</label>
              <Input
                className="mt-1 h-10 rounded-2xl border-white/10 bg-slate-950/40 text-white placeholder:text-slate-500"
                placeholder="Todas"
                value={city}
                onChange={(event) => {
                  setFilterMode("cidade");
                  setCity(event.target.value);
                }}
              />
            </div>
            <FilterSelect
              label="Faixa de valor"
              value={quickPreset === "high_value" ? "high_value" : ""}
              onChange={(value) => setQuickPreset(value === "high_value" ? "high_value" : "all")}
              options={[
                { value: "", label: "Todas" },
                { value: "high_value", label: "Alto valor" }
              ]}
            />
            <Button
              type="button"
              variant="outline"
              className="h-10 rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14"
              onClick={() => setShowAdvancedControls((current) => !current)}
            >
              <SlidersHorizontal className="mr-2 h-4 w-4" />
              Mais filtros
            </Button>
          </div>
          {showAdvancedControls ? (
            <div className="mt-4 grid gap-3 border-t border-white/10 pt-4 sm:grid-cols-2 md:grid-cols-4">
              <FilterSelect
                label="Distância"
                value={sortBy === "nearest" ? "nearest" : ""}
                onChange={(value) => value && setSortBy("nearest")}
                options={[
                  { value: "", label: "Qualquer" },
                  { value: "nearest", label: "Mais próximas" }
                ]}
              />
              <FilterSelect
                label="Prazo"
                value={quickPreset === "critical" ? "critical" : quickPreset === "open" ? "open" : ""}
                onChange={(value) => setQuickPreset((value || "all") as RadarQuickPreset)}
                options={[
                  { value: "", label: "Todos" },
                  { value: "open", label: "Em aberto" },
                  { value: "critical", label: "Até 48h" }
                ]}
              />
              <FilterSelect
                label="Risco"
                value={quickPreset === "risk_ai" ? "risk_ai" : quickPreset === "critical" ? "critical" : ""}
                onChange={(value) => setQuickPreset((value || "all") as RadarQuickPreset)}
                options={[
                  { value: "", label: "Todos" },
                  { value: "risk_ai", label: "Risco alto" },
                  { value: "critical", label: "Prazo ate 48h" }
                ]}
              />
              <FilterSelect
                label="Aderência"
                value={quickPreset === "prioritize_ai" ? "prioritize_ai" : quickPreset === "analyze_ai" ? "analyze_ai" : ""}
                onChange={(value) => setQuickPreset((value || "all") as RadarQuickPreset)}
                options={[
                  { value: "", label: "Todas" },
                  { value: "prioritize_ai", label: "Boa oportunidade" },
                  { value: "analyze_ai", label: "Vale analisar" },
                  { value: "risk_ai", label: "Risco alto" }
                ]}
              />
            </div>
          ) : null}
          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" className="rounded-2xl" onClick={submitRadarSearch} disabled={isPending}>
              {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
              Buscar
            </Button>
            <Button type="button" size="sm" variant={sortBy === "highest_value" ? "default" : "outline"} className="rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14" onClick={() => setSortBy("highest_value")}>
              Ordenar por valor
            </Button>
            <Button type="button" size="sm" variant={sortBy === "opening_soon" ? "default" : "outline"} className="rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14" onClick={() => setSortBy("opening_soon")}>
              Ordenar por prazo
            </Button>
            <Button type="button" size="sm" variant={sortBy === "decision_confidence" ? "default" : "outline"} className="rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14" onClick={() => setSortBy("decision_confidence")}>
              Ordenar por prioridade
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              className="rounded-2xl text-slate-300 hover:bg-white/10 hover:text-white"
              onClick={clearRadarFilters}
            >
              Limpar filtros
            </Button>
            <Button type="button" size="sm" variant="ghost" className="rounded-2xl text-emerald-200 hover:bg-emerald-400/10 hover:text-emerald-100" onClick={savePreferences}>
              Salvar filtro
            </Button>
          </div>
        </section>

        <section className="mt-5">
          <div className="min-w-0">
            <div
              id="radar-results-start"
              className="mb-4 flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/[0.04] p-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="flex gap-2 overflow-x-auto">
                {dashboardTabs.map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={tab.onClick}
                    className={cn(
                      "whitespace-nowrap rounded-2xl px-4 py-2 text-sm font-medium transition",
                      tab.active ? "bg-emerald-300 text-slate-950 shadow-[0_10px_30px_-18px_rgba(110,231,183,0.9)]" : "text-slate-300 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    {tab.label} <span className={cn("ml-1", tab.active ? "text-slate-700" : "text-slate-500")}>({tab.countLabel})</span>
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {canPaginateResults ? (
                  <RadarPaginationControls
                    currentPage={response.page}
                    totalPages={totalPages}
                    isPending={isPending}
                    onPageChange={handleChangeResultsPage}
                  />
                ) : null}
                <button
                  type="button"
                  aria-label="Ver em grade"
                  className={cn("rounded-xl p-2 transition", viewMode === "grid" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10")}
                  onClick={() => handleChangeViewMode("grid")}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Ver em lista"
                  className={cn("rounded-xl p-2 transition", viewMode === "list" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10")}
                  onClick={() => handleChangeViewMode("list")}
                >
                  <Rows3 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isPending ? (
              <div className={cn("gap-4", viewMode === "grid" ? "grid md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" : "flex flex-col")}>
                {Array.from({ length: 12 }).map((_, index) => (
                  <div key={index} className="h-64 animate-pulse rounded-3xl border border-white/10 bg-white/[0.06]" />
                ))}
              </div>
            ) : renderItems.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
                  <Filter className="h-5 w-5 text-slate-300" />
                </div>
                <h2 className="mt-4 text-xl font-semibold text-white">Nenhuma oportunidade encontrada</h2>
                <p className="mx-auto mt-2 max-w-md text-sm leading-6 text-slate-400">
                  Amplie os filtros ou tente outra busca.
                </p>
              </div>
            ) : (
              <>
                <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-white/10 bg-white/[0.04] px-4 py-3">
                  <p className="text-sm text-slate-300">
                    Exibindo <span className="font-semibold text-white">{renderedCount}</span> de{" "}
                    <span className="font-semibold text-white">{visibleTotal}</span> oportunidades encontradas.
                  </p>
                </div>
                <div className={cn("gap-4", viewMode === "grid" ? "grid sm:grid-cols-2 md:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-4" : "flex flex-col")}>
                  {renderItems.map((item) => {
                    const pipelineState =
                      analysisPipelineState[item.numeroControlePncp] ??
                      ({
                        status: item.analysisStatus ?? "NOT_ANALYZED",
                        analysisId: item.analysisId ?? null
                      } satisfies AnalysisPipelineState);

                    return (
                      <OpportunityCard
                        key={item.numeroControlePncp}
                        item={item}
                        pipelineState={pipelineState}
                        isFavorite={isFavorite(item.numeroControlePncp)}
                        isRejected={isRejected(item.numeroControlePncp)}
                        isAddingToAgenda={Boolean(addingAgendaControls[item.numeroControlePncp])}
                        isStartingAnalysis={Boolean(importingControls[item.numeroControlePncp])}
                        onToggleFavorite={() => toggleFavorite(item)}
                        onToggleRejected={() => toggleRejected(item)}
                        onAddToAgenda={() => void handleAddToAgenda(item)}
                        onStartAnalysis={() => handleImport(item)}
                        onReanalyze={() => handleImport(item, { reanalyze: true })}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {canPaginateResults ? (
            <div className="mt-6 rounded-3xl border border-white/10 bg-white/[0.06] px-4 py-4 shadow-[0_20px_50px_-38px_rgba(0,0,0,0.9)]">
              <RadarPaginationControls
                currentPage={response.page}
                totalPages={totalPages}
                isPending={isPending}
                onPageChange={handleChangeResultsPage}
                showPageNumbers
                className="justify-center sm:justify-between"
              />
            </div>
          ) : null}
        </section>
      </div>

    </>
  );
}

// ── Componentes auxiliares do painel ──

export const filterMenu: Array<{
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

export const opportunityCardRenderStyle: CSSProperties = {
  contentVisibility: "auto",
  containIntrinsicSize: "280px",
};

export function DashboardMetric({
  label,
  value,
  tone = "neutral",
  icon: Icon,
}: {
  label: string;
  value: string;
  tone?: "neutral" | "success" | "warning" | "danger";
  icon: LucideIcon;
}) {
  const toneClass =
    tone === "success"
      ? { card: "border-emerald-300/20 bg-emerald-300/10", value: "text-emerald-300", icon: "bg-emerald-300/15 text-emerald-200" }
      : tone === "warning"
        ? { card: "border-amber-300/20 bg-amber-300/10", value: "text-amber-300", icon: "bg-amber-300/15 text-amber-200" }
        : tone === "danger"
          ? { card: "border-rose-300/20 bg-rose-300/10", value: "text-rose-300", icon: "bg-rose-300/15 text-rose-200" }
          : { card: "border-white/10 bg-white/[0.06]", value: "text-white", icon: "bg-white/10 text-slate-200" };

  return (
    <div className={cn("rounded-3xl border p-4 shadow-[0_20px_50px_-38px_rgba(0,0,0,0.9)]", toneClass.card)}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className={cn("text-4xl font-bold tracking-tight", toneClass.value)}>{value}</p>
          <p className="mt-1 text-sm text-slate-300">{label}</p>
        </div>
        <div className={cn("flex h-10 w-10 items-center justify-center rounded-2xl", toneClass.icon)}>
          <Icon className="h-5 w-5" />
        </div>
      </div>
    </div>
  );
}

export function DashboardMetricSkeleton() {
  return (
    <div className="h-[104px] animate-pulse rounded-3xl border border-white/10 bg-white/[0.06]" />
  );
}

export function FilterSelect({
  label,
  value,
  onChange,
  options,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: Array<{ value: string; label: string }>;
}) {
  return (
    <label className="min-w-36 flex-1 text-xs font-medium text-slate-400">
      {label}
      <select
        className="mt-1 h-10 w-full rounded-2xl border border-white/10 bg-slate-950/40 px-3 text-sm text-white outline-none transition focus:border-emerald-300/50 dark:[color-scheme:dark]"
        value={value}
        onChange={(event) => onChange(event.target.value)}
      >
        {options.map((option) => (
          <option key={`${label}-${option.value}`} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>
    </label>
  );
}

function getVisiblePaginationPages(totalPages: number, currentPage: number) {
  const pages = new Set([1, totalPages]);
  for (let p = currentPage - 2; p <= currentPage + 2; p += 1) {
    if (p >= 1 && p <= totalPages) pages.add(p);
  }
  return Array.from(pages).sort((a, b) => a - b);
}

export function RadarPaginationControls({
  currentPage,
  totalPages,
  isPending,
  onPageChange,
  showPageNumbers = false,
  className,
}: {
  currentPage: number;
  totalPages: number;
  isPending: boolean;
  onPageChange: (page: number) => void;
  showPageNumbers?: boolean;
  className?: string;
}) {
  const pageNumbers = showPageNumbers ? getVisiblePaginationPages(totalPages, currentPage) : [];

  return (
    <div className={cn("flex flex-wrap items-center justify-center gap-2", className)}>
      <div className="inline-flex items-center gap-1 rounded-2xl border border-white/10 bg-white/[0.06] p-1 text-slate-200">
        <Button
          type="button" variant="ghost" size="sm"
          className="h-8 rounded-xl px-3 text-xs text-slate-200 hover:bg-white/10 hover:text-white"
          disabled={currentPage <= 1 || isPending}
          onClick={() => onPageChange(Math.max(1, currentPage - 1))}
        >
          Anterior
        </Button>
        <span className="px-2 text-xs font-semibold text-slate-300">
          Página {currentPage} de {totalPages}
        </span>
        <Button
          type="button" variant="ghost" size="sm"
          className="h-8 rounded-xl px-3 text-xs text-slate-200 hover:bg-white/10 hover:text-white"
          disabled={currentPage >= totalPages || isPending}
          onClick={() => onPageChange(Math.min(totalPages, currentPage + 1))}
        >
          Próxima
        </Button>
      </div>
      {showPageNumbers ? (
        <div className="flex max-w-full gap-1 overflow-x-auto rounded-2xl border border-white/10 bg-slate-950/25 p-1">
          {pageNumbers.map((pageNumber) => (
            <Button
              key={pageNumber} type="button"
              variant={currentPage === pageNumber ? "default" : "ghost"}
              size="sm"
              className={cn(
                "h-8 min-w-8 rounded-xl px-2 text-xs",
                currentPage === pageNumber
                  ? "bg-emerald-300 text-slate-950 hover:bg-emerald-200"
                  : "text-slate-300 hover:bg-white/10 hover:text-white"
              )}
              disabled={isPending}
              onClick={() => onPageChange(pageNumber)}
            >
              {pageNumber}
            </Button>
          ))}
        </div>
      ) : null}
    </div>
  );
}

