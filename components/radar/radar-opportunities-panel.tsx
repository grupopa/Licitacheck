"use client";

import type { Route } from "next";
import type { CSSProperties } from "react";
import { memo, useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  BarChart3,
  Bell,
  Bookmark,
  Building2,
  CalendarDays,
  Sparkles,
  ChevronDown,
  Clock,
  Download,
  Filter,
  GitCompareArrows,
  LayoutGrid,
  Layers,
  Link2,
  ListOrdered,
  Loader2,
  MapPin,
  Rows3,
  Search,
  SlidersHorizontal,
  Star,
  X,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { toast } from "sonner";
import { Label } from "@/components/ui/label";
import type { BrazilState } from "@/lib/brazil-geo";
import { formatCnpj, isValidCnpj, normalizeCnpj } from "@/lib/cnpj";
import { cn } from "@/lib/utils";
import type {
  OpportunityScoreUserProfile
} from "@/server/core/scoring";
import {
  buildOpportunityScoreUserProfile
} from "@/server/core/scoring/scoring-engine";

import type {
  AnalysisPipelineState,
  AnalysisPipelineStatus,
  CatalogSuggestion,
  FilterMode,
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
  PREFERENCES_STORAGE_KEY,
  RADAR_DEFAULT_DAYS_BACK,
  RADAR_SEARCH_PAGE_SIZE,
  radarModalityOptions,
  radarSortOptions,
  SEARCH_RESPONSE_STORAGE_KEY,
  SEARCH_STATE_STORAGE_KEY,
  VIEW_MODE_MOBILE_STORAGE_KEY,
  VIEW_MODE_STORAGE_KEY,
} from "./radar-types";
import {
  buildRadarOpportunityCardPresentation,
  createRadarSearchCacheKey,
  dedupeRadarOpportunities,
  formatCurrency,
  formatDistanceKm,
  formatEditalAvailability,
  formatInteger,
  formatPortalEnrichmentStatus,
  formatProcessingStage,
  formatRadarCardObject,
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
  resolveSourceLabel,
  rotateRadarItems,
  shouldPreserveApiRelevanceOrder,
  sortRadarItems,
  summarizeRadarAiFeedback,
} from "./radar-utils";
import { RadarSearchBar } from "./radar-search-bar";
import { RadarLocationBanner } from "./radar-location-banner";
import { RadarStatsBar, RadarCategoryBreakdown } from "./radar-stats-bar";
import { RadarTimelineView } from "./radar-timeline-view";
import { FilterSelect, RadarPaginationControls } from "./radar-filter-controls";
import { useRadarFavorites } from "./use-radar-favorites";
import { useRadarImport } from "./use-radar-import";
import { useRadarCatalog } from "./use-radar-catalog";
import { useRadarOnboarding } from "./use-radar-onboarding";
import { RadarDashboardCharts } from "./radar-dashboard-charts";
import { RadarPdfExport } from "./radar-pdf-export";
import { RadarOpportunityModal } from "./radar-opportunity-modal";
import { ActiveFilterChips } from "./active-filter-chips";

type SavedProfile = { name: string; q: string; u: string; c: string; m: string; d: string; min: string; max: string; };
const RADAR_PROFILES_KEY = "lc_radar_profiles";

function splitPreferenceTerms(values: Array<string | null | undefined>) {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const value of values) {
    for (const part of String(value ?? "").split(/[,\n;|]+/)) {
      const cleaned = part.trim();
      const key = cleaned.toLowerCase();
      if (cleaned.length < 3 || seen.has(key)) continue;
      seen.add(key);
      output.push(cleaned);
    }
  }

  return output;
}

// Lazy-load components pesados
const OpportunityCard = dynamic(
  () => import("./radar-opportunity-card").then((mod) => ({ default: mod.OpportunityCard })),
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-2xl border border-border bg-background/[0.06]" /> }
);

const OpportunityCardCompact = dynamic(
  () => import("./radar-opportunity-card-compact").then((mod) => ({ default: mod.OpportunityCardCompact })),
  { ssr: false, loading: () => <div className="h-48 animate-pulse rounded-2xl border border-border bg-background/[0.06]" /> }
);

const RadarAdvancedFilters = dynamic(
  () => import("./radar-advanced-filters").then((mod) => ({ default: mod.RadarAdvancedFilters })),
  { ssr: false }
);

const RadarLeafletMap = dynamic(
  () => import("@/components/map/radar-leaflet-map").then((mod) => ({ default: mod.RadarLeafletMap })),
  { ssr: false, loading: () => <div className="h-96 animate-pulse rounded-2xl border border-border bg-background/[0.06]" /> }
);

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
  const [states, setStates] = useState<BrazilState[]>([]);
  const [citySuggestions, setCitySuggestions] = useState<string[]>([]);
  const [isLoadingCities, setIsLoadingCities] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);
  const [query, setQuery] = useState("");
  const [uf, setUf] = useState("");
  const [city, setCity] = useState("");
  const [modality, setModality] = useState("");
  const [portal, setPortal] = useState("");
  const [daysBack, setDaysBack] = useState(String(RADAR_DEFAULT_DAYS_BACK));
  const [minValue, setMinValue] = useState("");
  const [maxValue, setMaxValue] = useState("");
  const [page, setPage] = useState(1);
  const [pageSizeState, setPageSize] = useState(RADAR_SEARCH_PAGE_SIZE);
  const [filterMode, setFilterMode] = useState<FilterMode>("estado");
  const [sortBy, setSortBy] = useState<RadarSortOption>("relevance");
  const [viewMode, setViewMode] = useState<RadarViewMode>("list");
  const [resultScope, setResultScope] = useState<RadarResultScope>("all");
  const [quickPreset, setQuickPreset] = useState<RadarQuickPreset>("open");
  const [response, setResponse] = useState<RadarSearchResponse>(defaultRadarState);
  const {
    favorites, rejected, favoriteItems, rejectedItems,
    setScoreProfile, recordScoreFeedback,
    toggleFavorite, isFavorite, toggleRejected, isRejected, initFromStorage: initFavoritesFromStorage
  } = useRadarFavorites();
  const [preferences, setPreferences] = useState<RadarPreferences>(defaultPreferences);
  const [businessProfile, setBusinessProfile] = useState<RadarBusinessProfile | null>(null);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [detailModalControl, setDetailModalControl] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [aiSearchSummary, setAiSearchSummary] = useState<string | null>(null);
  const [aiSearchSignals, setAiSearchSignals] = useState<string[]>([]);
  const [bootstrapSearchCompleted, setBootstrapSearchCompleted] = useState(false);

  const {
    importError, setImportError, importingControls,
    analysisPipelineState, setAnalysisPipelineState,
    importExperience, setImportExperience, handleImport
  } = useRadarImport({ recordScoreFeedback });

  const hookCatalog = useRadarCatalog();
  const hookOnboarding = useRadarOnboarding(
    preferences,
    businessProfile,
    preferencesLoaded && businessProfile?.cnpj?.replace(/\D/g, "").length === 14,
    setPreferences,
    setBusinessProfile,
    () => setBootstrapSearchCompleted(true)
  );

  const [rotationOffset] = useState(() => Math.floor(Math.random() * 10_000));
  const [restoredSearchState, setRestoredSearchState] = useState<PersistedRadarSearchState | null>(
    null
  );
  const [showAdvancedControls, setShowAdvancedControls] = useState(false);
  const [closingSoonFilter, setClosingSoonFilter] = useState(false);
  const [selectedCategory, setSelectedCategory] = useState<string | null>(null);
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const [refineQuery, setRefineQuery] = useState("");
  const [allFetchedItems, setAllFetchedItems] = useState<RadarOpportunity[]>([]);
  const [bgFetchProgress, setBgFetchProgress] = useState<{ loaded: number; total: number } | null>(null);
  const bgFetchAbortRef = useRef<AbortController | null>(null);
  const filterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingFetchRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const urlInitializedRef = useRef(false);
  const loadMoreRef = useRef<HTMLDivElement | null>(null);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [showProfileSave, setShowProfileSave] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [withoutKeywordsTotal, setWithoutKeywordsTotal] = useState<number | null>(null);
  const [showDashboard, setShowDashboard] = useState(false);
  const [compareItems, setCompareItems] = useState<string[]>([]);
  const [showCompareModal, setShowCompareModal] = useState(false);
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [alertFrequency, setAlertFrequency] = useState<"IMMEDIATE" | "DAILY" | "WEEKLY">("DAILY");
  const [alertChannel, setAlertChannel] = useState<"EMAIL" | "WHATSAPP">("EMAIL");
  const [isSavingAlert, setIsSavingAlert] = useState(false);

  const isTop50Mode = filterMode === "top50";
  const responseItems = useMemo(() => dedupeRadarOpportunities(response.items), [response.items]);
  const searchItems = useMemo(() => {
    if (allFetchedItems.length > 0) {
      return allFetchedItems;
    }
    return isTop50Mode ? responseItems.slice(0, 50) : responseItems;
  }, [allFetchedItems, isTop50Mode, responseItems]);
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
  const categoryFilteredItems = selectedCategory
    ? visibleItems.filter(
        (item) => (item.objectCategory || item.modality || "Outros") === selectedCategory
      )
    : visibleItems;
  const portalFilteredItems = portal
    ? categoryFilteredItems.filter((item) => resolveSourceLabel(item) === portal)
    : categoryFilteredItems;
  const portalOptions = useMemo(() => {
    const sources = new Map<string, number>();
    for (const item of categoryFilteredItems) {
      const label = resolveSourceLabel(item);
      sources.set(label, (sources.get(label) ?? 0) + 1);
    }
    return Array.from(sources.entries())
      .map(([label, count]) => ({ value: label, label: `${label} (${count})` }))
      .sort((a, b) => a.value.localeCompare(b.value, "pt-BR"));
  }, [categoryFilteredItems]);
  const quickScoreProfile = useMemo<OpportunityScoreUserProfile>(() => {
    const profileSegments = splitPreferenceTerms([
      businessProfile?.primaryCnaeDescription,
      ...(businessProfile?.secondaryCnaeDescriptions ?? []),
      ...(businessProfile?.areasOfExpertise ?? [])
    ]);
    const positiveKeywords = splitPreferenceTerms([
      preferences.keywords,
      ...(businessProfile?.keywordHints ?? []),
      ...(businessProfile?.areasOfExpertise ?? [])
    ]);
    const preferredTicketMin =
      typeof businessProfile?.averageTicketValueCents === "number" &&
      Number.isFinite(businessProfile.averageTicketValueCents)
        ? Math.round(businessProfile.averageTicketValueCents / 100)
        : null;

    return buildOpportunityScoreUserProfile({
      businessSegments: profileSegments,
      positiveKeywords,
      negativeKeywords: businessProfile?.avoidedKeywords ?? [],
      preferredTicketMin,
      preferredStates: preferences.ufs,
      excludedCategories: [],
      preferredCategories: businessProfile?.areasOfExpertise ?? [],
      riskTolerance: "medium",
      canHandleInstallation: true,
      canHandleSupport: true,
      canHandleRecurringContracts: true
    });
  }, [businessProfile, preferences]);

  const hasValidCnpj = useMemo(
    () => Boolean(businessProfile?.cnpj?.replace(/\D/g, "").length === 14),
    [businessProfile?.cnpj]
  );
  // Sem CNPJ cadastrado, não há perfil de negócio real: passa null para os cards
  // não mostrarem badges de aderência/score baseado em perfil.
  const effectiveScoreProfile = useMemo(
    () => (hasValidCnpj ? quickScoreProfile : null),
    [hasValidCnpj, quickScoreProfile]
  );

  useEffect(() => {
    setScoreProfile(quickScoreProfile);
  }, [quickScoreProfile, setScoreProfile]);

  // Cleanup pending fetch timeouts on unmount
  useEffect(() => {
    return () => {
      if (pendingFetchRef.current) clearTimeout(pendingFetchRef.current);
      if (filterDebounceRef.current) clearTimeout(filterDebounceRef.current);
    };
  }, []);

  useEffect(() => {
    function handleKeyDown(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      const isInput = target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT" || target.isContentEditable;

      if ((e.key === "/" || (e.metaKey && e.key === "k")) && !isInput) {
        e.preventDefault();
        const searchInput = document.querySelector<HTMLInputElement>("[data-radar-search-input]");
        searchInput?.focus();
      }
      if (e.key === "Escape") {
        setShowAdvancedControls(false);
        setShowAlertModal(false);
        setShowProfileSave(false);
      }
      if ((e.metaKey || e.ctrlKey) && e.shiftKey && e.key === "F" && !isInput) {
        e.preventDefault();
        setShowAdvancedControls((prev) => !prev);
      }
      if ((e.metaKey || e.ctrlKey) && e.key === "d" && !isInput) {
        e.preventDefault();
        setShowDashboard((prev) => !prev);
      }
    }
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);
  const parsedMinValue = minValue.replace(/\D/g, "") ? Number(minValue.replace(/\D/g, "")) : null;
  const parsedMaxValue = maxValue.replace(/\D/g, "") ? Number(maxValue.replace(/\D/g, "")) : null;
  const fortyEightHoursFromNow = useMemo(() => Date.now() + 2 * 24 * 60 * 60 * 1000, []);
  const quickFilteredItems = useMemo(() => {
    return portalFilteredItems.filter((item) => {
      // Skip "critical" preset filter when server already filtered by closingSoon
      if (quickPreset === "critical" && closingSoonFilter) {
        // Server already filtered by closingSoon, skip client-side filter
      } else if (!matchQuickPreset(item, quickPreset, effectiveScoreProfile)) {
        return false;
      }
      const v = item.estimatedValue;
      if (parsedMinValue !== null && (v === null || v < parsedMinValue)) return false;
      if (parsedMaxValue !== null && (v === null || v > parsedMaxValue)) return false;
      if (closingSoonFilter && quickPreset !== "critical") {
        if (!item.closingAt) return false;
        const t = new Date(item.closingAt).getTime();
        if (t <= Date.now() || t > fortyEightHoursFromNow) return false;
      }
      return true;
    });
  }, [quickPreset, effectiveScoreProfile, portalFilteredItems, parsedMinValue, parsedMaxValue, closingSoonFilter, fortyEightHoursFromNow]);
  const activeFilters = useMemo(() => {
    const list: Array<{ key: string; label: string; value: string; onRemove: () => void }> = [];
    const fetchPage = () => fetchRadarData(1);
    if (query.trim()) {
      list.push({
        key: "query",
        label: "Busca",
        value: query.trim(),
        onRemove: () => {
          setQuery("");
          fetchPage();
        }
      });
    }
    if (uf) {
      list.push({
        key: "uf",
        label: "UF",
        value: uf,
        onRemove: () => {
          setUf("");
          fetchPage();
        }
      });
    }
    if (city.trim()) {
      list.push({
        key: "city",
        label: "Cidade",
        value: city.trim(),
        onRemove: () => {
          setCity("");
          fetchPage();
        }
      });
    }
    if (modality) {
      list.push({
        key: "modality",
        label: "Modalidade",
        value: modality,
        onRemove: () => {
          setModality("");
          fetchPage();
        }
      });
    }
    if (portal) {
      list.push({
        key: "portal",
        label: "Portal",
        value: portal,
        onRemove: () => {
          setPortal("");
          fetchPage();
        }
      });
    }
    if (daysBack !== String(RADAR_DEFAULT_DAYS_BACK)) {
      list.push({
        key: "daysBack",
        label: "Período",
        value: `Últ. ${daysBack}d`,
        onRemove: () => {
          setDaysBack(String(RADAR_DEFAULT_DAYS_BACK));
          fetchPage();
        }
      });
    }
    if (minValue) {
      list.push({
        key: "minValue",
        label: "Valor mín.",
        value: `≥ R$ ${minValue}`,
        onRemove: () => {
          setMinValue("");
          fetchPage();
        }
      });
    }
    if (maxValue) {
      list.push({
        key: "maxValue",
        label: "Valor máx.",
        value: `≤ R$ ${maxValue}`,
        onRemove: () => {
          setMaxValue("");
          fetchPage();
        }
      });
    }
    if (closingSoonFilter) {
      list.push({
        key: "closingSoon",
        label: "Urgência",
        value: "≤ 48h",
        onRemove: () => setClosingSoonFilter(false)
      });
    }
    return list;
  }, [query, uf, city, modality, portal, daysBack, minValue, maxValue, closingSoonFilter, fetchRadarData]);
  const clearAllFilters = useCallback(() => {
    clearRadarFilters();
  }, [clearRadarFilters]);
  const allItemsTotal =
    filterMode === "favoritos" ? savedItems.length : isTop50Mode ? allItems.length : response.total;
  const visibleTotal =
    resultScope === "all"
      ? allItemsTotal
      : resultScope === "saved"
        ? savedItems.length
        : rejectedItems.length;
  const pageSize = isTop50Mode ? 50 : pageSizeState;
  const keepApiOrderForRelevance =
    resultScope === "all" &&
    filterMode !== "favoritos" &&
    shouldPreserveApiRelevanceOrder(response.ai);
  const sortedVisibleItems = useMemo(
    () => sortRadarItems(quickFilteredItems, sortBy, keepApiOrderForRelevance),
    [keepApiOrderForRelevance, quickFilteredItems, sortBy]
  );
  const refineFilteredItems = useMemo(() => {
    const q = refineQuery.trim();
    if (!q) return null;
    const norm = (s: string) =>
      s.normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();
    const tokens = norm(q).split(/\s+/).filter(Boolean);
    return allFetchedItems.filter((item) => {
      const text = norm(
        [item.objectSummary, item.caseName, item.agency, item.city].filter(Boolean).join(" ")
      );
      return tokens.every((t) => text.includes(t));
    });
  }, [refineQuery, allFetchedItems]);

  const renderItems = useMemo(() => {
    if (refineFilteredItems !== null) return refineFilteredItems;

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
    refineFilteredItems,
    resultScope,
    rotationOffset,
    sortBy,
    sortedVisibleItems
  ]);
  const renderedCount = renderItems.length;
  const hasImportInFlight = Object.keys(importingControls).length > 0;

  const quickPresetCounts = useMemo(() => {
    const counts = {
      all: portalFilteredItems.length,
      open: 0,
      critical: 0,
      high_value: 0,
      without_value: 0,
      prioritize_ai: 0,
      analyze_ai: 0,
      risk_ai: 0,
      monitor_ai: 0,
      high_confidence_ai: 0
    };
    for (const item of portalFilteredItems) {
      if (matchQuickPreset(item, "open")) counts.open++;
      if (matchQuickPreset(item, "critical")) counts.critical++;
      if (matchQuickPreset(item, "high_value")) counts.high_value++;
      if (matchQuickPreset(item, "without_value")) counts.without_value++;
      if (matchQuickPreset(item, "prioritize_ai", effectiveScoreProfile)) counts.prioritize_ai++;
      if (matchQuickPreset(item, "analyze_ai", effectiveScoreProfile)) counts.analyze_ai++;
      if (matchQuickPreset(item, "risk_ai", effectiveScoreProfile)) counts.risk_ai++;
      if (matchQuickPreset(item, "monitor_ai", effectiveScoreProfile)) counts.monitor_ai++;
      if (matchQuickPreset(item, "high_confidence_ai", effectiveScoreProfile)) counts.high_confidence_ai++;
    }
        return counts;
  }, [effectiveScoreProfile, portalFilteredItems]);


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

  // Show numeric pagination only when there are 10 or fewer pages
  const showPaginationNumbers = totalPages <= 10 && canPaginateResults && !refineQuery.trim();
  // Infinite scroll ONLY when numeric pagination is NOT shown, avoiding double-loading controls
  const showInfiniteScroll = canPaginateResults && !refineQuery.trim() && !showPaginationNumbers;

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

  // Initialize state from URL params on mount
  useEffect(() => {
    const q = searchParams?.get("q");
    const ufParam = searchParams?.get("uf");
    const cityParam = searchParams?.get("city");
    const modParam = searchParams?.get("mod");
    const periodoParam = searchParams?.get("periodo");
    const minParam = searchParams?.get("min");
    const maxParam = searchParams?.get("max");
    const sortParam = searchParams?.get("sort") as RadarSortOption | null;
    const viewParam = searchParams?.get("view") as RadarViewMode | null;
    const modoParam = searchParams?.get("modo") as FilterMode | null;
    if (q) setQuery(q);
    if (ufParam) { setUf(ufParam); setFilterMode("estado"); }
    if (cityParam) { setCity(cityParam); setFilterMode("cidade"); }
    if (modParam) { setModality(modParam); setFilterMode("modalidade"); }
    if (modoParam) setFilterMode(modoParam);
    if (periodoParam) setDaysBack(periodoParam);
    if (minParam) setMinValue(minParam);
    if (maxParam) setMaxValue(maxParam);
    if (sortParam) setSortBy(sortParam);
    if (viewParam) setViewMode(viewParam);
    urlInitializedRef.current = true;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Restore recent searches and profiles from localStorage
  useEffect(() => {
    try {
      const raw = window.localStorage.getItem("lc_recent_searches");
      if (raw) setRecentSearches(JSON.parse(raw) as string[]);
    } catch { /* ignore */ }
    try {
      const rawProfiles = window.localStorage.getItem(RADAR_PROFILES_KEY);
      if (rawProfiles) setSavedProfiles(JSON.parse(rawProfiles) as SavedProfile[]);
    } catch { /* ignore */ }
  }, []);

  // Auto-sync all filter state to URL on every change (after initial load)
  useEffect(() => {
    if (!urlInitializedRef.current) return;
    syncToUrl();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [uf, city, modality, daysBack, minValue, maxValue, sortBy, viewMode, filterMode]);


  useEffect(() => {
    void loadStates();

    try {
      const rawPreferences = window.localStorage.getItem(PREFERENCES_STORAGE_KEY);
      if (rawPreferences) {
        const parsed = JSON.parse(rawPreferences) as Partial<RadarPreferences>;
        setPreferences(normalizeRadarPreferences(parsed));
      }

      initFavoritesFromStorage();

      const isMobileViewport = window.innerWidth < 768;
      const viewModeKey = isMobileViewport ? VIEW_MODE_MOBILE_STORAGE_KEY : VIEW_MODE_STORAGE_KEY;
      const rawViewMode = window.localStorage.getItem(viewModeKey);
      if (rawViewMode === "grid" || rawViewMode === "list") {
        setViewMode(rawViewMode);
      }

      // Restore search state only within the same browser session (not on new open/close)
      // and only when this isn't a fresh menu navigation (sidebar clear-flag).
      const RADAR_CLEAR_FLAG = "lck:radar:clear-on-mount";
      const RADAR_SESSION_FLAG = "lck:radar:session-init";
      const isFreshMenuNav = window.sessionStorage.getItem(RADAR_CLEAR_FLAG) === "1";
      const isNewBrowserSession = !window.sessionStorage.getItem(RADAR_SESSION_FLAG);

      if (isFreshMenuNav) {
        window.sessionStorage.removeItem(RADAR_CLEAR_FLAG);
      }
      // Mark this session as initialized so back-navigation within the same session restores state
      window.sessionStorage.setItem(RADAR_SESSION_FLAG, "1");

      const shouldRestoreSearch = !isFreshMenuNav && !isNewBrowserSession;

      const rawSearchState = window.localStorage.getItem(SEARCH_STATE_STORAGE_KEY);
      const storedSearchState = rawSearchState
        ? normalizeStoredRadarSearchState(JSON.parse(rawSearchState))
        : null;

      if (storedSearchState && shouldRestoreSearch) {
        setRestoredSearchState(storedSearchState);
        setFilterMode(storedSearchState.filterMode);
        // In "preferencias" mode the visible search bar must stay empty —
        // profile keywords are applied silently via the preferences object.
        setQuery(storedSearchState.filterMode === "preferencias" ? "" : storedSearchState.query);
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
          // Show age of stale cache so user knows this is not fresh data
          if (cachedResponse.savedAt) {
            const ageMinutes = Math.round((Date.now() - new Date(cachedResponse.savedAt).getTime()) / 60_000);
            const ageLabel = ageMinutes < 1 ? "alguns segundos" : ageMinutes < 60 ? `${ageMinutes} min` : `${Math.round(ageMinutes / 60)}h`;
            setNotice(`Mostrando resultado salvo há ${ageLabel} — clique em Buscar para atualizar.`);
          }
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

    if (filterDebounceRef.current) clearTimeout(filterDebounceRef.current);
    filterDebounceRef.current = setTimeout(() => {
      fetchRadarData();
    }, 350);

    return () => {
      if (filterDebounceRef.current) clearTimeout(filterDebounceRef.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [page, filterMode, preferencesLoaded, pageSizeState, closingSoonFilter, quickPreset]);

  useEffect(() => {
    if (!preferencesLoaded || bootstrapSearchCompleted) {
      return;
    }

    if (!hasRegisteredBusinessCnpj) {
      hookOnboarding.setShowCnpjOnboarding(true);
    }

    // If user has saved preferences, start in "preferencias" mode to filter by profile
    // Otherwise, start with broad search in "estado" mode
    if (restoredSearchState) {
      setFilterMode(restoredSearchState.filterMode);
      fetchRadarData(restoredSearchState.page, {
        ...restoredSearchState,
        filterMode: restoredSearchState.filterMode
      });
    } else if (hasSavedPreferenceSignal) {
      // User completed onboarding - start with their preferences
      setFilterMode("preferencias");
      fetchRadarData(1, { filterMode: "preferencias" });
    } else {
      // No preferences saved - show all opportunities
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

  useEffect(() => {
    const sentinel = loadMoreRef.current;
    if (!sentinel) return;
    if (!canPaginateResults) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting) {
          loadMoreItems();
        }
      },
      { rootMargin: "400px" }
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [canPaginateResults, isLoadingMore, isPending, response.page, totalPages]);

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
        method: "GET"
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
    } catch {
      // keep defaults
    } finally {
      setPreferencesLoaded(true);
    }
  }

  function syncToUrl(overrides?: { query?: string; uf?: string; city?: string; modality?: string; daysBack?: string; minValue?: string; maxValue?: string; sortBy?: RadarSortOption; viewMode?: RadarViewMode; filterMode?: FilterMode }) {
    const q = overrides?.query ?? query;
    const u = overrides?.uf ?? uf;
    const c = overrides?.city ?? city;
    const m = overrides?.modality ?? modality;
    const p = overrides?.daysBack ?? daysBack;
    const mn = overrides?.minValue ?? minValue;
    const mx = overrides?.maxValue ?? maxValue;
    const s = overrides?.sortBy ?? sortBy;
    const v = overrides?.viewMode ?? viewMode;
    const fm = overrides?.filterMode ?? filterMode;
    const params = new URLSearchParams();
    if (q.trim()) params.set("q", q.trim());
    if (u) params.set("uf", u);
    if (c) params.set("city", c);
    if (m) params.set("mod", m);
    if (p !== String(RADAR_DEFAULT_DAYS_BACK)) params.set("periodo", p);
    if (mn.replace(/\D/g, "")) params.set("min", mn.replace(/\D/g, ""));
    if (mx.replace(/\D/g, "")) params.set("max", mx.replace(/\D/g, ""));
    if (s !== "relevance") params.set("sort", s);
    if (v !== "grid") params.set("view", v);
    if (fm && fm !== "estado") params.set("modo", fm);
    const qs = params.toString();
    router.replace(`${pathname}${qs ? `?${qs}` : ""}` as Route, { scroll: false });
  }

  function saveRecentSearch(term: string) {
    if (!term.trim()) return;
    try {
      const next = [term.trim(), ...recentSearches.filter((s) => s !== term.trim())].slice(0, 5);
      setRecentSearches(next);
      window.localStorage.setItem("lc_recent_searches", JSON.stringify(next));
    } catch { /* ignore */ }
  }

  function selectCatalogSuggestion(suggestion: CatalogSuggestion) {
    const nextMode: FilterMode =
      filterMode === "favoritos" || filterMode === "preferencias" ? "estado" : filterMode;

    hookCatalog.selectCatalogSuggestion(suggestion);
    setFiltersCollapsed(false);
    setQuickPreset("open");
    setResultScope("all");
    if (nextMode !== filterMode) {
      setFilterMode(nextMode);
    }
    setPage(1);
    fetchRadarData(1, {
      filterMode: nextMode,
      selectedCatalog: suggestion
    });
  }

  function clearSelectedCatalog() {
    hookCatalog.clearSelectedCatalog();
  }

  function exportToCsv() {
    const headers = [
      "Número PNCP", "Objeto", "Órgão", "UF", "Município", "Modalidade",
      "Valor Estimado (R$)", "Data Publicação", "Data Abertura", "Encerramento",
      "Decisão IA", "Score", "Confiança", "Fonte", "Status Edital", "Link"
    ];
    const rows = renderItems.map((item) => {
      const card = buildRadarOpportunityCardPresentation(item, effectiveScoreProfile);
      return [
        item.numeroControlePncp,
        item.objectSummary || item.caseName || "",
        item.agency || "",
        item.uf || "",
        item.city || "",
        item.modality || "",
        item.estimatedValue !== null ? String(item.estimatedValue) : "",
        item.publishedAt ? item.publishedAt.slice(0, 10) : "",
        item.openingAt ? item.openingAt.slice(0, 10) : "",
        item.closingAt ? item.closingAt.slice(0, 10) : "",
        card.decisionLabel,
        String(card.licitaScore),
        card.confidenceLabel,
        card.sourceLabel,
        card.editalStatusLabel,
        `${typeof window !== "undefined" ? window.location.origin : "https://app.licitacheck.com.br"}/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`,
      ];
    });
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `licitacheck-${query.trim() || "radar"}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    toast.success(`${renderItems.length} licitações exportadas para CSV`);
  }

  async function saveSearchAlert() {
    setIsSavingAlert(true);
    try {
      const filters = {
        q: query.trim() || undefined,
        uf: uf || undefined,
        city: city || undefined,
        modality: modality || undefined,
        daysBack: daysBack !== String(RADAR_DEFAULT_DAYS_BACK) ? daysBack : undefined,
        minValue: minValue.replace(/\D/g, "") || undefined,
        maxValue: maxValue.replace(/\D/g, "") || undefined,
        filterMode: filterMode !== "estado" ? filterMode : undefined,
      };
      const res = await fetch("/api/alerts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ filters, frequency: alertFrequency, channel: alertChannel }),
      });
      if (!res.ok) throw new Error("Falha ao salvar");
      toast.success("Alerta criado com sucesso!");
      setShowAlertModal(false);
      setAlertFrequency("DAILY");
      setAlertChannel("EMAIL");
    } catch {
      toast.error("Não foi possível criar o alerta. Tente novamente.");
    } finally {
      setIsSavingAlert(false);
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
      const storageKey = window.innerWidth < 768 ? VIEW_MODE_MOBILE_STORAGE_KEY : VIEW_MODE_STORAGE_KEY;
      window.localStorage.setItem(storageKey, nextMode);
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
      daysBack: daysBack,
      ufs: [],
      modalities: [],
      selectedCatalog: hookCatalog.selectedCatalog,
    };

    if (mode === "preferencias") {
      snapshot.query = preferences.keywords.trim();
      snapshot.city = preferences.city.trim();
      snapshot.daysBack = daysBack;
      snapshot.ufs = preferences.ufs.map((value) => value.trim().toUpperCase()).filter(Boolean);
      snapshot.modalities = preferences.modalities.map((value) => value.trim()).filter(Boolean);
      snapshot.uf = "";
      snapshot.modality = "";
    }

    return {
      ...snapshot,
      ...overrides,
      ufs: overrides?.ufs ?? snapshot.ufs,
      modalities: overrides?.modalities ?? snapshot.modalities,
      selectedCatalog: overrides?.selectedCatalog ?? snapshot.selectedCatalog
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
          // Don't persist profile keywords as the visible query — they come from
          // preferences on restore and must not appear in the search bar.
          query: mode === "preferencias" ? "" : snapshot.query,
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

  // Busca em background sem bloquear UI
  function fetchInBackground(params: URLSearchParams, mode: FilterMode, snapshot: RadarSearchSnapshot, currentPage: number) {
    bgFetchAbortRef.current?.abort();
    const bgController = new AbortController();
    bgFetchAbortRef.current = bgController;

    void (async () => {
      try {
        const result = await fetch(`/api/radar/opportunities?${params.toString()}`, {
          method: "GET",
          signal: bgController.signal
        });

        if (!result.ok || bgController.signal.aborted) return;

        const payload = await result.json() as RadarSearchResponse;
        if (bgController.signal.aborted) return;
        setResponse(payload);
        setAllFetchedItems(dedupeRadarOpportunities(payload.items));
        persistRadarSearchResponse(mode, snapshot, currentPage, payload);
        const aiFeedback = summarizeRadarAiFeedback(payload.ai);
        setAiSearchSummary(aiFeedback.summary);
        setAiSearchSignals(aiFeedback.signals);
      } catch {
        // Silencioso - já temos cache mostrando
      }
    })();
  }

  function fetchRadarData(
    customPage?: number,
    overrides?: Partial<RadarSearchSnapshot> & { filterMode?: FilterMode; closingSoonFilter?: boolean }
  ) {
    setError(null);
    setNotice(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);
    setWithoutKeywordsTotal(null);
    bgFetchAbortRef.current?.abort();
    setBgFetchProgress(null);

    const selectedPage = customPage ?? page;
    const mode = overrides?.filterMode ?? filterMode;
    const snapshot = buildCurrentSnapshot(mode, overrides);
    const params = new URLSearchParams();
    persistRadarSearchState(mode, snapshot, selectedPage);

    // Só enviar somenteAbertas quando o preset exige licitações abertas
    if (quickPreset === "open" || quickPreset === "critical") {
      params.set("somenteAbertas", "true");
    }

    // Closing soon: enviar quando filtro ativo
    if (overrides?.closingSoonFilter ?? closingSoonFilter) {
      params.set("closingSoon", "true");
    }

    // Personalização por perfil: enviar quando há preferências salvas
    if (hasSavedPreferenceSignal) {
      params.set("personalization", "true");
    }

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

    // Segmentos derivados dos CNAEs do perfil (principal + secundários).
    // Filtro upstream no backend: match por segmento de procurement.
    if (mode === "preferencias" && businessProfile?.cnaeSegments && businessProfile.cnaeSegments.length > 0) {
      for (const segment of businessProfile.cnaeSegments) {
        params.append("cnaeSegments", segment);
      }
    }

    if (snapshot.selectedCatalog) {
      params.set("catalogType", snapshot.selectedCatalog.type);
      params.set("catalogCode", String(snapshot.selectedCatalog.code));
      params.set("catalogDescription", snapshot.selectedCatalog.description);
      for (const term of snapshot.selectedCatalog.equivalentTerms.slice(0, 12)) {
        params.append("catalogTerms", term);
      }
      params.set("deterministicRerank", "1");
    }

    params.set("daysBack", snapshot.daysBack);
    params.set("page", String(selectedPage));
    params.set("pageSize", mode === "top50" ? "50" : String(pageSizeState));

    const cachedResponse = readCachedRadarSearchResponse(mode, snapshot, selectedPage);
    if (cachedResponse && isFreshRadarResponseCache(cachedResponse)) {
      // Mostrar cache imediatamente e buscar atualização em background
      setResponse(cachedResponse.response);
      setAllFetchedItems(dedupeRadarOpportunities(cachedResponse.response.items));
      const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
      setAiSearchSummary(aiFeedback.summary);
      setAiSearchSignals(aiFeedback.signals);
      fetchInBackground(params, mode, snapshot, selectedPage);
      return;
    }

    startTransition(async () => {
      try {
        // Buscar novos dados sem cache
        const result = await fetch(`/api/radar/opportunities?${params.toString()}`, {
          method: "GET"
        });

        if (!result.ok) {
          // Fallback para AI Lab com query modificada se falhar
          // Timeout de 3s para não bloquear a UI
          const fallbackController = new AbortController();
          const fallbackTimeout = setTimeout(() => fallbackController.abort(), 3000);

          try {
            const fallbackResult = await fetch(
              `/api/radar/opportunities?${params.toString()}&fallback=true`,
              { method: "GET", signal: fallbackController.signal }
            );

            if (fallbackResult.ok) {
              const fallbackPayload = (await fallbackResult.json()) as RadarSearchResponse;
              setResponse(fallbackPayload);
              setFiltersCollapsed(true);
              clearTimeout(fallbackTimeout);
              return;
            }
          } catch {
            // Fallback falhou ou timeout - ignorar
          }
          clearTimeout(fallbackTimeout);

          const payload = (await result.json().catch(() => null)) as { error?: string } | null;
          setError(payload?.error ?? "Falha ao carregar licitações do Radar.");
          setAiSearchSummary(null);
          setAiSearchSignals([]);
          return;
        }

        let payload = (await result.json()) as RadarSearchResponse;

        // When profile keywords return 0 results, fall back to general results
        // so the radar is never empty on load (keywords remain invisible).
        if (mode === "preferencias" && snapshot.query) {
          const fallbackParams = new URLSearchParams(params);
          fallbackParams.delete("query");
          // OTIMIZAÇÃO: Usar rota AI Lab em vez da rota pesada
          const fallbackResult = await fetch(
            `/api/radar/opportunities?${fallbackParams.toString()}`,
            { method: "GET" }
          );
          if (fallbackResult.ok) {
            const fallbackPayload = (await fallbackResult.json()) as RadarSearchResponse;
            if (payload.total === 0 && fallbackPayload.total > 0) {
              payload = fallbackPayload;
            } else if (payload.total > 0) {
              // Track the broader count so the UI can show a hint that
              // CNPJ-based keywords are filtering out opportunities.
              setWithoutKeywordsTotal(fallbackPayload.total);
            }
          }
        }

        setResponse(payload);
        setFiltersCollapsed(true);
        persistRadarSearchResponse(mode, snapshot, selectedPage, payload);
        const aiFeedback = summarizeRadarAiFeedback(payload.ai);
        setAiSearchSummary(aiFeedback.summary);
        setAiSearchSignals(aiFeedback.signals);

        // Pré-carrega próximas páginas em background (LIMITADO para performance)
        bgFetchAbortRef.current?.abort();
        const bgController = new AbortController();
        bgFetchAbortRef.current = bgController;
        setAllFetchedItems(dedupeRadarOpportunities(payload.items));
        setBgFetchProgress(null);
        setRefineQuery("");
        const totalPages = payload.pageSize > 0 ? Math.ceil(payload.total / payload.pageSize) : 1;
        
        // Limitar pré-carregamento a 3 páginas para não travar
        const MAX_PREFETCH_PAGES = 3;
        if (totalPages > 1 && totalPages <= MAX_PREFETCH_PAGES + 1) {
          setBgFetchProgress({ loaded: payload.items.length, total: payload.total });
          void (async () => {
            const accumulated: RadarOpportunity[] = [...dedupeRadarOpportunities(payload.items)];
            for (let p = 2; p <= totalPages; p++) {
              if (bgController.signal.aborted) return;
              try {
                const pageParams = new URLSearchParams(params);
                pageParams.set("page", String(p));
                const res = await fetch(
                  `/api/radar/opportunities?${pageParams.toString()}`,
                  { signal: bgController.signal }
                );
                if (!res.ok || bgController.signal.aborted) break;
                const data = (await res.json()) as RadarSearchResponse;
                accumulated.push(...dedupeRadarOpportunities(data.items));
                const unique = dedupeRadarOpportunities(accumulated);
                setAllFetchedItems(unique);
                setBgFetchProgress({ loaded: accumulated.length, total: payload.total });
              } catch {
                break;
              }
            }
            if (!bgController.signal.aborted) setBgFetchProgress(null);
          })();
        }
      } catch {
          if (cachedResponse) {
            setResponse(cachedResponse.response);
            const aiFeedback = summarizeRadarAiFeedback(cachedResponse.response.ai);
            setAiSearchSummary(aiFeedback.summary);
            setAiSearchSignals(aiFeedback.signals);
            const ageMinutes = cachedResponse.savedAt
              ? Math.round((Date.now() - new Date(cachedResponse.savedAt).getTime()) / 60_000)
              : 0;
            const ageLabel = ageMinutes < 1 ? "alguns segundos" : ageMinutes < 60 ? `${ageMinutes} min` : `${Math.round(ageMinutes / 60)}h`;
            setNotice(`Mostrando resultado salvo há ${ageLabel} — a base oficial não respondeu.`);
            return;
          }

        setError("Falha de comunicação ao buscar licitações na base oficial.");
        setAiSearchSummary(null);
        setAiSearchSignals([]);
      }
    });
  }

  function loadMoreItems() {
    if (isLoadingMore || isPending) return;
    if (response.page >= totalPages) return;
    setIsLoadingMore(true);
    const nextPage = response.page + 1;
    const params = new URLSearchParams();
    const mode = filterMode;
    const snapshot = buildCurrentSnapshot(mode);

    if (snapshot.query) params.set("query", snapshot.query);
    if (snapshot.ufs.length > 0) {
      for (const selectedUf of snapshot.ufs) params.append("uf", selectedUf);
    } else {
      const includeUfFilter = mode === "estado" || mode === "cidade";
      if (includeUfFilter && snapshot.uf) params.set("uf", snapshot.uf);
    }
    const includeCityFilter = mode === "cidade" || mode === "preferencias";
    if (includeCityFilter && snapshot.city) params.set("city", snapshot.city);
    if (snapshot.modalities.length > 0) {
      for (const m of snapshot.modalities) params.append("modality", m);
    } else {
      const includeModalityFilter = mode === "modalidade";
      if (includeModalityFilter && snapshot.modality) params.set("modality", snapshot.modality);
    }
    if (snapshot.selectedCatalog) {
      params.set("catalogType", snapshot.selectedCatalog.type);
      params.set("catalogCode", String(snapshot.selectedCatalog.code));
      params.set("catalogDescription", snapshot.selectedCatalog.description);
      for (const term of snapshot.selectedCatalog.equivalentTerms.slice(0, 12)) {
        params.append("catalogTerms", term);
      }
      params.set("deterministicRerank", "1");
    }
    params.set("daysBack", snapshot.daysBack);
    params.set("page", String(nextPage));
    params.set("pageSize", String(pageSizeState));

    // OTIMIZAÇÃO: Usar rota AI Lab (rápida) em vez da rota pesada
    fetch(`/api/radar/opportunities?${params.toString()}`, { method: "GET" })
      .then(async (result) => {
        if (!result.ok) {
          toast.error("Falha ao carregar mais resultados. Tente novamente.");
          return;
        }
        const payload = (await result.json()) as RadarSearchResponse;
        setResponse((prev) => ({
          ...payload,
          items: [...prev.items, ...payload.items],
          page: nextPage,
        }));
        // Fix: update allFetchedItems so refine search and filters work on all loaded pages
        setAllFetchedItems((prev) => {
          const merged = dedupeRadarOpportunities([...prev, ...payload.items]);
          // Cap at 500 items to prevent unbounded memory growth
          return merged.length > 500 ? merged.slice(0, 500) : merged;
        });
      })
      .catch(() => {
        toast.error("Erro de conexão ao carregar mais resultados.");
      })
      .finally(() => setIsLoadingMore(false));
  }

  function submitRadarSearch() {
    const trimmedQuery = query.trim();
    if (/^\d{14}-\d+-\d+\/\d{4}$/.test(trimmedQuery)) {
      router.push(`/radar/detalhe?controle=${encodeURIComponent(trimmedQuery)}` as Route);
      return;
    }

    if (trimmedQuery) saveRecentSearch(trimmedQuery);
    setFiltersCollapsed(false);
    syncToUrl();
    setQuickPreset("open");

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
    // Warn if user searches with no criteria at all
    const hasNoCriteria = !query.trim() && !uf.trim() && !city.trim() && !modality.trim();
    if (hasNoCriteria) {
      toast.warning("Busca sem filtros pode retornar muitos resultados. Considere adicionar palavras-chave.");
    }
    fetchRadarData(1);
  }

  function handleSearchSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    submitRadarSearch();
  }

  function clearRadarFilters() {
    setFiltersCollapsed(false);
    const nextMode: FilterMode = "estado";
    const nextDaysBack = String(RADAR_DEFAULT_DAYS_BACK);

    setQuery("");
    setUf("");
    setCity("");
    setModality("");
    setPortal("");
    setDaysBack(nextDaysBack);
    setMinValue("");
    setMaxValue("");
    setClosingSoonFilter(false);
    clearSelectedCatalog();
    setQuickPreset("open");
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
      modalities: [],
      selectedCatalog: null
    });
  }

  function saveCurrentProfile(name: string) {
    const next = [
      { name, q: query, u: uf, c: city, m: modality, d: daysBack, min: minValue, max: maxValue },
      ...savedProfiles.filter((p) => p.name !== name)
    ].slice(0, 10);
    setSavedProfiles(next);
    try { window.localStorage.setItem(RADAR_PROFILES_KEY, JSON.stringify(next)); } catch { /* ignore */ }
    toast.success(`Perfil "${name}" salvo.`);
    setShowProfileSave(false);
    setProfileName("");
  }

  function applyProfile(p: SavedProfile) {
    setQuery(p.q);
    setUf(p.u);
    setCity(p.c);
    setModality(p.m);
    setDaysBack(p.d);
    setMinValue(p.min);
    setMaxValue(p.max);
    const nextMode: FilterMode = p.c ? "cidade" : "estado";
    setFilterMode(nextMode);
    setClosingSoonFilter(false);
    setQuickPreset("open");
    setPage(1);
    syncToUrl({ query: p.q, uf: p.u, city: p.c, modality: p.m, daysBack: p.d, minValue: p.min, maxValue: p.max });
    fetchRadarData(1, {
      filterMode: nextMode,
      query: p.q,
      uf: p.u,
      city: p.c,
      modality: p.m,
      daysBack: p.d,
      ufs: p.u ? [p.u] : [],
      modalities: p.m ? [p.m] : []
    });
    toast.success(`Perfil "${p.name}" aplicado.`);
  }

  function handleSelectMode(mode: FilterMode) {
    setImportError(null);
    setError(null);
    setNotice(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);
    setFilterMode(mode);
    setQuickPreset("open");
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
      setNotice("Carregando preferências salvas...");
      return;
    }

    setResultScope("all");
    setQuickPreset("open");
    setPage(1);
    fetchRadarData(1, { filterMode: "preferencias" });
  }

  const applyMagicPreferences = (autoSearch: boolean, options?: { silent?: boolean; keepCurrentMode?: boolean; onSuccess?: () => void }) => {
    setError(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);
    if (!options?.silent) setNotice(null);

    hookOnboarding.applyMagicPreferences(autoSearch, {
      silent: options?.silent,
      keepCurrentMode: options?.keepCurrentMode,
      onSuccess: () => {
        setNotice(
          hookOnboarding.onboardingCompleted
            ? "Preferências por CNAE aplicadas."
            : "Preferências por CNAE aplicadas. Ajuste filtros para ampliar o resultado."
        );
        if (autoSearch && !options?.keepCurrentMode) {
          setFilterMode("preferencias");
          fetchRadarData(1, { filterMode: "preferencias" });
        }
        options?.onSuccess?.();
      }
    });
  };

  const resultScopeTabs: Array<{
    key: RadarResultScope;
    label: string;
    count: number;
    countLabel: string;
   countLabelFormatted?: string;
  }> = [
    { key: "all", label: "Todas", count: allItemsTotal, countLabel: allItemsTotal.toLocaleString("pt-BR") },
    { key: "saved", label: "Salvas", count: savedItems.length, countLabel: savedItems.length.toLocaleString("pt-BR") },
    {
      key: "rejected",
      label: "Rejeitadas",
      count: rejectedItems.length,
      countLabel: rejectedItems.length.toLocaleString("pt-BR")
    }
  ];
  const quickPresetTabs: Array<{ key: RadarQuickPreset; label: string; count: number }> = [
    { key: "all", label: "Tudo", count: quickPresetCounts.all },
    { key: "open", label: "Em prazo", count: quickPresetCounts.open },
    { key: "critical", label: "Ate 48h", count: quickPresetCounts.critical },
    { key: "prioritize_ai", label: "Alta prioridade", count: quickPresetCounts.prioritize_ai },
    { key: "analyze_ai", label: "Avaliar restrições", count: quickPresetCounts.analyze_ai },
    { key: "risk_ai", label: "Fora do perfil", count: quickPresetCounts.risk_ai },
    { key: "monitor_ai", label: "Monitorar", count: quickPresetCounts.monitor_ai },
    {
      key: "high_confidence_ai",
      label: "Alta confianca",
      count: quickPresetCounts.high_confidence_ai
    },
    { key: "high_value", label: "Alto valor", count: quickPresetCounts.high_value },
    { key: "without_value", label: "Sem valor", count: quickPresetCounts.without_value }
  ];
  const onboardingSteps = [
    "Validando CNPJ",
    "Buscando dados da empresa",
    "Lendo CNAEs e gerando palavras-chave",
    "Salvando preferências automaticamente"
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
          tab.key === "risk_ai" ||
          tab.key === "monitor_ai"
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
  const statusCounts = useMemo(() => {
    const counts = {
      good: 0,
      analyze: 0,
      risk: 0,
      monitor: 0
    };

    for (const item of portalFilteredItems) {
      const status = resolveOpportunityCardStatus(item, effectiveScoreProfile);

      if (status.label === "Alta prioridade") {
        counts.good += 1;
      } else if (status.label === "Fora do perfil") {
        counts.risk += 1;
      } else if (status.label === "Monitorar") {
        counts.monitor += 1;
      } else {
        counts.analyze += 1;
      }
    }

        return counts;
  }, [effectiveScoreProfile, portalFilteredItems]);


  const potentialCount = statusCounts.good + statusCounts.analyze;
  const dashboardTabs = [
    {
      label: "Todos",
      count: visibleItems.length,
      countLabel: (visibleItems.length).toLocaleString("pt-BR"),
      active: resultScope === "all" && quickPreset === "all",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("all");
      }
    },
    {
      label: "Alta prioridade",
      count: statusCounts.good,
      countLabel: (statusCounts.good).toLocaleString("pt-BR"),
      active: resultScope === "all" && quickPreset === "prioritize_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("prioritize_ai");
      }
    },
    {
      label: "Restrições",
      count: statusCounts.analyze,
      countLabel: (statusCounts.analyze).toLocaleString("pt-BR"),
      active: resultScope === "all" && quickPreset === "analyze_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("analyze_ai");
      }
    },
    {
      label: "Fora perfil",
      count: statusCounts.risk,
      countLabel: (statusCounts.risk).toLocaleString("pt-BR"),
      active: resultScope === "all" && quickPreset === "risk_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("risk_ai");
      }
    },
    {
      label: "Monitorar",
      count: statusCounts.monitor,
      countLabel: (statusCounts.monitor).toLocaleString("pt-BR"),
      active: resultScope === "all" && quickPreset === "monitor_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("monitor_ai");
      }
    },
    {
      label: "Favoritos",
      count: savedItems.length,
      countLabel: (savedItems.length).toLocaleString("pt-BR"),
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
      <div className="min-h-screen rounded-none bg-muted p-3 text-foreground shadow-[0_24px_80px_-48px_rgba(2,6,23,0.9)] sm:rounded-[28px] sm:p-6 overflow-hidden">
        <header className="flex flex-col gap-4 border-b border-border pb-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-4">
              <img
                src="/brand/licitacheck-mark.png"
                alt="LicitaCheck"
                width={48}
                height={48}
                className="h-12 w-12 shrink-0 rounded-2xl object-cover"
              />
              <div className="min-w-0">
                <p className="text-sm font-semibold tracking-tight text-foreground sm:text-base">
                  Encontre licitações compatíveis com seu segmento, produto ou serviço.
                </p>
                <p className="mt-0.5 text-xs text-muted-foreground">
                  Resultados ranqueados por aderência ao seu perfil, urgência e valor estimado.
                </p>
              </div>
            </div>
            <div className="hidden sm:flex items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className={cn(
                  "h-9 rounded-xl border-border bg-background/[0.05] text-foreground hover:bg-muted/[0.1]",
                  showDashboard && "border-blue-500/40 bg-blue-500/15 text-blue-300"
                )}
                onClick={() => setShowDashboard((v) => !v)}
              >
                <BarChart3 className="mr-2 h-4 w-4" />
                Dashboard
              </Button>
              <Button
                type="button"
                variant="outline"
                className={cn(
                  "h-9 rounded-xl border-border bg-background/[0.05] text-foreground hover:bg-muted/[0.1]",
                  viewMode === "map" && "border-emerald-500/40 bg-emerald-500/15 text-emerald-300"
                )}
                onClick={() => setViewMode(viewMode === "map" ? "grid" : "map")}
              >
                <MapPin className="mr-2 h-4 w-4" />
                Mapa
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-9 rounded-xl border-border bg-background/[0.05] text-foreground hover:bg-muted/[0.1]"
                onClick={() => setShowAdvancedControls((current) => !current)}
              >
                <SlidersHorizontal className="mr-2 h-4 w-4" />
                Filtros
              </Button>
              {compareItems.length >= 2 && (
                <Button
                  type="button"
                  variant="outline"
                  className="h-9 rounded-xl border-emerald-500/40 bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                  onClick={() => setShowCompareModal(true)}
                >
                  <Layers className="mr-2 h-4 w-4" />
                  Comparar ({compareItems.length})
                </Button>
              )}
              <Button asChild size="sm" className="h-9 rounded-xl bg-primary px-4 text-white hover:bg-primary/90 shadow-primary/30">
                <Link href={"/opportunities/new" as Route}>Analisar novo edital</Link>
              </Button>
            </div>
          </div>

          <RadarLocationBanner
            businessProfileCity={businessProfile?.locationCity}
            businessProfileUf={businessProfile?.locationUf}
            preferencesUfs={preferences.ufs}
            preferencesCity={preferences.city}
            distanceFromReferenceKm={businessProfile?.proximityKm ?? undefined}
            onClearLocation={() => {
              setPreferences((prev) => ({ ...prev, ufs: [], city: "" }));
              persistPreferencesLocally({ ...preferences, ufs: [], city: "" });
            }}
          />

          {filterMode === "preferencias" &&
          withoutKeywordsTotal !== null &&
          withoutKeywordsTotal > response.total ? (
            <div className="flex items-center gap-2 rounded-2xl border border-amber-200 bg-amber-50/95 px-4 py-2 text-amber-950 shadow-sm">
              <Sparkles className="h-4 w-4 shrink-0 text-amber-600" />
              <span className="text-sm">
                Filtro por palavras-chave do CNAE está ocultando{" "}
                <strong>{withoutKeywordsTotal - response.total}</strong> oportunidade(s).
                Total sem filtro de palavras-chave: {withoutKeywordsTotal}.
              </span>
            </div>
          ) : null}

          {activeFilters.length > 0 ? (
            <ActiveFilterChips
              filters={activeFilters}
              onClearAll={clearAllFilters}
              className="px-1"
            />
          ) : null}

          {compareItems.length > 0 && (
            <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/20 bg-emerald-500/10 px-4 py-2.5">
              <GitCompareArrows className="h-4 w-4 shrink-0 text-emerald-400" />
              <span className="text-sm font-medium text-emerald-300">
                {compareItems.length} {compareItems.length === 1 ? "licitação selecionada" : "licitações selecionadas"} para comparação
              </span>
              <span className="text-xs text-emerald-400/60">(máx. 4)</span>
              <div className="ml-auto flex items-center gap-2">
                {compareItems.length >= 2 && (
                  <Button
                    type="button"
                    size="sm"
                    className="h-7 rounded-xl bg-emerald-600 px-3 text-xs text-white hover:bg-emerald-500"
                    onClick={() => setShowCompareModal(true)}
                  >
                    Comparar agora
                  </Button>
                )}
                <button
                  type="button"
                  onClick={() => setCompareItems([])}
                  className="rounded-lg p-1 text-emerald-400 transition hover:bg-emerald-500/20 hover:text-emerald-300"
                  aria-label="Limpar seleção"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <RadarSearchBar
              className="flex-1"
              query={query}
              onQueryChange={setQuery}
              onSubmit={submitRadarSearch}
              isPending={isPending}
              recentSearches={recentSearches}
              catalogTerm={hookCatalog.catalogTerm}
              onCatalogTermChange={async (term) => {
                hookCatalog.fetchCatalogSuggestions(term);
              }}
              catalogSuggestions={hookCatalog.catalogSuggestions}
              isLoadingCatalog={hookCatalog.isLoadingCatalog}
              catalogError={hookCatalog.catalogError}
              selectedCatalog={hookCatalog.selectedCatalog}
              onSelectCatalog={selectCatalogSuggestion}
              onClearCatalog={clearSelectedCatalog}
              onCitySelect={(cityName, uf) => {
                setUf(uf);
                setCity(cityName);
                setFilterMode("cidade");
                setPage(1);
                if (pendingFetchRef.current) clearTimeout(pendingFetchRef.current);
                pendingFetchRef.current = setTimeout(() => fetchRadarData(1, { filterMode: "cidade", uf, city: cityName }), 0);
              }}
            />
            <div className="flex sm:hidden items-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="h-9 rounded-2xl border-border bg-background/8 text-foreground hover:bg-muted/14"
                onClick={() => setShowAdvancedControls((current) => !current)}
              >
                <SlidersHorizontal className="mr-2 h-4 w-4" />
                Filtros
              </Button>
              <Button asChild size="sm" className="h-9 rounded-2xl bg-primary px-4 text-foreground hover:bg-primary/90">
                <Link href={"/opportunities/new" as Route}>Analisar novo edital</Link>
              </Button>
            </div>
          </div>
        </header>

        <RadarStatsBar
          response={response}
           visibleItems={portalFilteredItems}
          className="mt-5"
          onOpenClosingSoon={() => {
            setQuickPreset("critical");
            setResultScope("all");
            setClosingSoonFilter(true);
            setRefineQuery("");
            setPage(1);
            // Trigger immediate search without debounce for better UX
            if (pendingFetchRef.current) clearTimeout(pendingFetchRef.current);
            pendingFetchRef.current = setTimeout(() => fetchRadarData(), 0);
            requestAnimationFrame(() => {
              document.getElementById("radar-results-start")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          }}
          onHighConfidence={() => {
            setQuickPreset("high_confidence_ai");
            setResultScope("all");
            if (pendingFetchRef.current) clearTimeout(pendingFetchRef.current);
            pendingFetchRef.current = setTimeout(() => fetchRadarData(), 0);
            requestAnimationFrame(() => {
              document.getElementById("radar-results-start")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          }}
          onHighValue={() => {
            setQuickPreset("high_value");
            setResultScope("all");
            if (pendingFetchRef.current) clearTimeout(pendingFetchRef.current);
            pendingFetchRef.current = setTimeout(() => fetchRadarData(), 0);
            requestAnimationFrame(() => {
              document.getElementById("radar-results-start")?.scrollIntoView({ behavior: "smooth", block: "start" });
            });
          }}
          onOpenAll={() => {
            setQuickPreset("all");
            setResultScope("all");
            setClosingSoonFilter(false);
            setRefineQuery("");
            setPage(1);
          }}
        />

        <RadarCategoryBreakdown
          items={visibleItems}
          selectedCategory={selectedCategory}
          className="mt-4"
          onSelectCategory={(categoryName) => {
            setSelectedCategory((prev) => (prev === categoryName ? null : categoryName));
          }}
        />

        <div className={cn(
          "transition-all duration-300 ease-in-out overflow-hidden",
          showDashboard ? "max-h-[2000px] opacity-100 mt-5" : "max-h-0 opacity-0 mt-0"
        )}>
          <RadarDashboardCharts
            items={portalFilteredItems}
          />
        </div>

        <div className={cn(
          "transition-all duration-300 ease-in-out overflow-hidden",
          showAdvancedControls ? "max-h-[2000px] opacity-100 mt-5" : "max-h-0 opacity-0 mt-0"
        )}>
          <div className="rounded-2xl border border-border bg-background/[0.06] p-4">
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
                label="Portal"
                value={portal}
                onChange={(value) => setPortal(value)}
                options={[{ value: "", label: "Todos" }, ...portalOptions]}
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
                <label className="text-xs font-medium text-muted-foreground">Cidade</label>
                <Input
                  className="mt-1 h-10 rounded-2xl border-border bg-background text-foreground placeholder:text-muted-foreground"
                  placeholder="Todas"
                  value={city}
                  onChange={(event) => {
                    setFilterMode("cidade");
                    setCity(event.target.value);
                  }}
                />
              </div>
              <div className="flex gap-2">
                <div className="min-w-28">
                  <label className="text-xs font-medium text-muted-foreground">Valor mín. (R$)</label>
                  <Input
                    className="mt-1 h-10 rounded-2xl border-border bg-background text-foreground placeholder:text-muted-foreground"
                    placeholder="Ex: 10000"
                    value={minValue}
                    onChange={(e) => setMinValue(e.target.value)}
                  />
                </div>
                <div className="min-w-28">
                  <label className="text-xs font-medium text-muted-foreground">Valor máx. (R$)</label>
                  <Input
                    className="mt-1 h-10 rounded-2xl border-border bg-background text-foreground placeholder:text-muted-foreground"
                    placeholder="Ex: 500000"
                    value={maxValue}
                    onChange={(e) => setMaxValue(e.target.value)}
                  />
                </div>
              </div>
              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Período</p>
                <div className="flex gap-1.5">
                  {(["7", "15", "30", "60", "90"] as const).map((d) => (
                    <button
                      key={d}
                      type="button"
                      onClick={() => {
                        setDaysBack(d);
                        fetchRadarData(1, { daysBack: d });
                      }}
                      className={cn(
                        "h-10 rounded-2xl border px-3 text-xs font-medium transition",
                        daysBack === d
                          ? "border-primary/50 bg-primary/10 text-primary"
                          : "border-border bg-background text-muted-foreground hover:border-primary/30 hover:text-foreground"
                      )}
                    >
                      {d}d
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <RadarAdvancedFilters
              sortBy={sortBy}
              quickPreset={quickPreset}
              onSortByChange={setSortBy}
              onQuickPresetChange={setQuickPreset}
              closingSoonFilter={closingSoonFilter}
              onClosingSoonFilterChange={setClosingSoonFilter}
            />

            <div className="mt-3 flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => {
                  const next = !closingSoonFilter;
                  setClosingSoonFilter(next);
                  setPage(1);
                  if (filterDebounceRef.current) clearTimeout(filterDebounceRef.current);
                  filterDebounceRef.current = setTimeout(() => {
                    fetchRadarData(1, { closingSoonFilter: next });
                  }, 350);
                }}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                  closingSoonFilter
                    ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                    : "border-border bg-background/[0.06] text-muted-foreground hover:bg-muted/12 hover:text-foreground"
                )}
              >
                <Clock className="h-3 w-3" />
                Encerra em 7 dias
              </button>
            </div>

            <div className="mt-4 flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" className="rounded-2xl" onClick={submitRadarSearch} disabled={isPending}>
                {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
                Buscar
              </Button>
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="rounded-2xl text-muted-foreground hover:bg-muted/10 hover:text-foreground"
                onClick={clearRadarFilters}
              >
                Limpar filtros
              </Button>
              <button
                type="button"
                onClick={() => setShowProfileSave((v) => !v)}
                className="inline-flex items-center gap-1.5 rounded-2xl border border-border px-3 py-1.5 text-xs font-medium text-muted-foreground transition hover:bg-muted/10 hover:text-foreground"
              >
                <Bookmark className="h-3.5 w-3.5" />
                Salvar perfil
              </button>
              {savedProfiles.length > 0 && (
                <select
                  className="h-8 rounded-2xl border border-border bg-muted px-3 text-xs text-foreground outline-none transition focus-visible:border-blue-500/60"
                  value=""
                  onChange={(e) => {
                    const p = savedProfiles.find((x) => x.name === e.target.value);
                    if (p) applyProfile(p);
                  }}
                >
                  <option value="">Perfis ({savedProfiles.length})</option>
                  {savedProfiles.map((p) => (
                    <option key={p.name} value={p.name}>{p.name}</option>
                  ))}
                </select>
              )}
            </div>
            {showProfileSave && (
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <input
                  type="text"
                  value={profileName}
                  onChange={(e) => setProfileName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" && profileName.trim()) saveCurrentProfile(profileName.trim());
                    if (e.key === "Escape") { setShowProfileSave(false); setProfileName(""); }
                  }}
                  placeholder="Nome do perfil (ex: Papel SP 30 dias)"
                   
                  autoFocus
                  className="h-8 min-w-[200px] flex-1 rounded-2xl border border-white/20 bg-background px-3 text-sm text-foreground placeholder:text-muted-foreground outline-none focus-visible:border-blue-500/60"
                />
                <button
                  type="button"
                  disabled={!profileName.trim()}
                  onClick={() => { if (profileName.trim()) saveCurrentProfile(profileName.trim()); }}
                  className="rounded-2xl bg-primary px-3 py-1.5 text-xs font-semibold text-foreground transition hover:bg-primary/90 disabled:opacity-40"
                >
                  Salvar
                </button>
                <button
                  type="button"
                  onClick={() => { setShowProfileSave(false); setProfileName(""); }}
                  className="rounded-2xl border border-border px-3 py-1.5 text-xs text-muted-foreground transition hover:text-foreground"
                >
                  Cancelar
                </button>
              </div>
            )}
          </div>
        </div>

        <section className="mt-5">
          <div className="min-w-0">
            <div
              id="radar-results-start"
              className="mb-4 flex flex-col gap-3 rounded-2xl border border-border bg-muted p-3 overflow-hidden lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0">
                <p className="px-1 text-sm font-semibold text-foreground" aria-live="polite" aria-atomic="true">
                  {bgFetchProgress && bgFetchProgress.loaded < bgFetchProgress.total
                    ? <>Carregando {bgFetchProgress.loaded.toLocaleString("pt-BR")} de {bgFetchProgress.total.toLocaleString("pt-BR")}</>
                    : quickPreset !== "all"
                      ? <>{renderedCount.toLocaleString("pt-BR")} oportunidades</>
                      : <>{renderedCount.toLocaleString("pt-BR")} de {visibleTotal.toLocaleString("pt-BR")} oportunidades</>
                  }
                  {potentialCount > 0 ? <span className="font-normal text-muted-foreground"> · <span className="text-emerald-400 font-semibold">{potentialCount}</span> com potencial</span> : null}
                  {query.trim() ? <span className="font-normal text-muted-foreground"> · <span className="text-blue-300">&quot;{query.trim()}&quot;</span></span> : null}
                  {uf ? <span className="font-normal text-muted-foreground"> · {uf}</span> : null}
                  {daysBack !== String(RADAR_DEFAULT_DAYS_BACK) ? <span className="font-normal text-muted-foreground"> · {daysBack} dias</span> : null}
                </p>
                {bgFetchProgress && bgFetchProgress.loaded < bgFetchProgress.total && (
                  <div className="mt-1.5 h-1 overflow-hidden rounded-full bg-blue-500/10">
                    <div
                      className="h-full rounded-full bg-primary transition-all duration-300"
                      style={{ width: `${Math.round((bgFetchProgress.loaded / Math.max(bgFetchProgress.total, 1)) * 100)}%` }}
                    />
                  </div>
                )}
                <div className="mt-2 flex gap-1.5 overflow-x-auto pb-1 scroll-x sm:flex-wrap sm:overflow-visible sm:pb-0" role="tablist" aria-label="Filtrar por status">
                {dashboardTabs.map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    role="tab"
                    aria-selected={tab.active}
                    onClick={tab.onClick}
                    className={cn(
                      "whitespace-nowrap rounded-xl px-3 py-1.5 text-xs font-semibold transition-all",
                      tab.active
                        ? "bg-primary text-white shadow-primary/40"
                        : "text-muted-foreground hover:bg-muted/[0.08] hover:text-foreground"
                    )}
                  >
                    {tab.label}
                    <span className={cn(
                      "ml-1.5 inline-flex min-w-[18px] items-center justify-center rounded-full px-1 py-0.5 text-[10px] font-bold",
                      tab.active ? "bg-muted/20 text-white" : "bg-background/[0.06] text-muted-foreground"
                    )}>
                      {tab.countLabel}
                    </span>
                  </button>
                ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-2 sm:justify-end">
                {/* Sort — always visible */}
                <select
                  aria-label="Ordenar resultados"
                  className="h-8 rounded-2xl border border-border bg-muted px-3 text-xs text-foreground outline-none transition focus-visible:border-blue-500/60"
                  value={sortBy}
                  onChange={(e) => { setSortBy(e.target.value as RadarSortOption); syncToUrl({ sortBy: e.target.value as RadarSortOption }); }}
                >
                  <option value="relevance">Relevância</option>
                  <option value="decision_confidence">Melhor decisão</option>
                  <option value="opening_soon">Prazo ↑</option>
                  <option value="highest_value">Maior valor</option>
                  <option value="recent">Mais recentes</option>
                  <option value="lowest_value">Menor valor</option>
                </select>
                {/* Share URL */}
                <button
                  type="button"
                  aria-label="Copiar URL com filtros ativos"
                  title="Compartilhar busca"
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-border text-muted-foreground transition hover:bg-muted/10 hover:text-foreground"
                  onClick={() => {
                    navigator.clipboard.writeText(window.location.href)
                      .then(() => toast.success("Link copiado! Compartilhe com sua equipe."))
                      .catch(() => toast.error("Não foi possível copiar o link."));
                  }}
                >
                  <Link2 className="h-4 w-4" />
                </button>
                {/* CSV export */}
                {renderItems.length > 0 && (
                  <button
                    type="button"
                    aria-label="Exportar resultados em CSV"
                    title="Exportar CSV"
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-border text-muted-foreground transition hover:bg-muted/10 hover:text-foreground"
                    onClick={exportToCsv}
                  >
                    <Download className="h-4 w-4" />
                  </button>
                )}
                {renderItems.length > 0 && (
                  <RadarPdfExport
                    items={renderItems}
                    userProfile={effectiveScoreProfile}
                    searchQuery={query}
                  />
                )}
                {/* Create alert */}
                <button
                  type="button"
                  aria-label="Criar alerta desta busca"
                  title="Criar alerta"
                  className="flex h-8 items-center gap-1.5 rounded-xl border border-border px-2.5 text-xs font-medium text-muted-foreground transition hover:bg-muted/10 hover:text-foreground"
                  onClick={() => setShowAlertModal(true)}
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Criar alerta</span>
                </button>
                {showPaginationNumbers ? (
                  <RadarPaginationControls
                    currentPage={response.page}
                    totalPages={totalPages}
                    isPending={isPending}
                    onPageChange={handleChangeResultsPage}
                    onPageSizeChange={(size) => {
                      setPageSize(size);
                      setPage(1);
                    }}
                    totalItems={allItemsTotal}
                    pageSize={pageSize}
                  />
                ) : null}
                <div className="flex items-center gap-1 rounded-2xl border border-border bg-background/[0.06] p-1" role="radiogroup" aria-label="Modo de exibição">
                  <button
                    type="button"
                    role="radio"
                    aria-checked={viewMode === "grid"}
                    aria-label="Ver em grade"
                    className={cn("rounded-xl p-2 transition", viewMode === "grid" ? "bg-background text-foreground" : "text-muted-foreground hover:bg-muted/10")}
                    onClick={() => { handleChangeViewMode("grid"); syncToUrl({ viewMode: "grid" }); }}
                  >
                    <LayoutGrid className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={viewMode === "list"}
                    aria-label="Ver em lista"
                    className={cn("rounded-xl p-2 transition", viewMode === "list" ? "bg-background text-foreground" : "text-muted-foreground hover:bg-muted/10")}
                    onClick={() => { handleChangeViewMode("list"); syncToUrl({ viewMode: "list" }); }}
                  >
                    <Rows3 className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    role="radio"
                    aria-checked={viewMode === "timeline"}
                    aria-label="Ver em linha do tempo"
                    className={cn("rounded-xl p-2 transition", viewMode === "timeline" ? "bg-background text-foreground" : "text-muted-foreground hover:bg-muted/10")}
                    onClick={() => { handleChangeViewMode("timeline"); syncToUrl({ viewMode: "timeline" }); }}
                  >
                    <CalendarDays className="h-4 w-4" />
                  </button>
                </div>
              </div>
            </div>

            {isPending ? (
              <div className={cn("gap-4", viewMode === "grid" ? "grid sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4" : "flex flex-col")}>
                {Array.from({ length: 12 }).map((_, index) => (
                  <div key={index} className="overflow-hidden rounded-2xl border border-border bg-background/[0.04]">
                    <div className="h-3 animate-pulse bg-muted" />
                    <div className="p-5 space-y-4">
                      <div className="flex gap-2">
                        <div className="h-5 w-16 animate-pulse rounded-full bg-background/[0.06]" />
                        <div className="h-5 w-20 animate-pulse rounded-full bg-background/[0.06]" />
                      </div>
                      <div className="h-4 w-32 animate-pulse rounded bg-background/[0.06]" />
                      <div className="space-y-2">
                        <div className="h-4 w-full animate-pulse rounded bg-background/[0.06]" />
                        <div className="h-4 w-3/4 animate-pulse rounded bg-background/[0.06]" />
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div className="h-16 animate-pulse rounded-xl bg-background/[0.04]" />
                        <div className="h-16 animate-pulse rounded-xl bg-background/[0.04]" />
                      </div>
                      <div className="h-20 animate-pulse rounded-xl bg-background/[0.04]" />
                      <div className="grid grid-cols-3 gap-2">
                        <div className="h-12 animate-pulse rounded-lg bg-background/[0.04]" />
                        <div className="h-12 animate-pulse rounded-lg bg-background/[0.04]" />
                        <div className="h-12 animate-pulse rounded-lg bg-background/[0.04]" />
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            ) : renderItems.length === 0 ? (
              <div className="rounded-2xl border border-border bg-muted p-12 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-primary/10">
                  <Search className="h-7 w-7 text-blue-400" />
                </div>
                <h2 className="mt-5 text-xl font-bold text-foreground">
                  {refineQuery.trim()
                    ? `Nenhum resultado para "${refineQuery.trim()}"`
                    : query.trim()
                      ? hookCatalog.selectedCatalog
                        ? `Nenhuma oportunidade com ${hookCatalog.selectedCatalog.type} ${hookCatalog.selectedCatalog.code}`
                        : `Nenhum resultado para "${query.trim()}"`
                      : quickPreset !== "all"
                        ? `Nenhuma oportunidade nesta categoria`
                        : "Nenhuma oportunidade encontrada"}
                </h2>
                <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                  {refineQuery.trim()
                    ? `Nenhum dos ${allFetchedItems.length} resultados carregados contém este termo.`
                    : hookCatalog.selectedCatalog
                      ? `O código ${hookCatalog.selectedCatalog.type} ${hookCatalog.selectedCatalog.code} ("${hookCatalog.selectedCatalog.description.slice(0, 80)}") não foi encontrado. Tente ampliar o período.`
                      : query.trim()
                        ? "Tente palavras mais curtas, remova filtros ou amplie o período de busca."
                        : quickPreset !== "all"
                          ? `Nenhum resultado no filtro "${quickPreset}". Clique para limpar o filtro de categoria.`
                          : filterMode === "favoritos"
                            ? "Você ainda não salvou nenhuma oportunidade. Clique no ícone de estrela para começar."
                            : uf || modality
                              ? "Tente remover os filtros de localização ou modalidade."
                              : "Amplie o período ou tente outra palavra-chave."}
                </p>
                <div className="mt-6 flex items-center justify-center gap-3">
                  {refineQuery.trim() ? (
                    <button
                      type="button"
                      className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary/90"
                      onClick={() => setRefineQuery("")}
                    >
                      Limpar refinamento
                    </button>
                  ) : quickPreset !== "all" ? (
                    <button
                      type="button"
                      className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary/90"
                      onClick={() => setQuickPreset("all")}
                    >
                      Limpar filtro de categoria
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white transition hover:bg-primary/90"
                      onClick={clearRadarFilters}
                    >
                      Limpar todos os filtros
                    </button>
                  )}
                </div>
              </div>
            ) : viewMode === "map" ? (
              <div className="rounded-2xl border border-border bg-muted p-8 text-center">
                <div className="mx-auto flex h-16 w-16 items-center justify-center rounded-2xl bg-emerald-50">
                  <MapPin className="h-7 w-7 text-emerald-400" />
                </div>
                <h2 className="mt-5 text-xl font-bold text-foreground">Visualização em Mapa</h2>
                <p className="mx-auto mt-3 max-w-md text-sm leading-6 text-muted-foreground">
                  Explore as {renderItems.length} oportunidades geograficamente no mapa interativo com filtros por raio e cidade.
                </p>
                <div className="mt-6 flex items-center justify-center gap-3">
                  <Button asChild className="rounded-xl bg-primary px-5 py-2.5 text-sm font-semibold text-white hover:bg-primary/90">
                    <Link href="/mapa">Abrir mapa completo</Link>
                  </Button>
                  <Button variant="outline" className="rounded-xl border-border px-5 py-2.5 text-sm text-muted-foreground hover:bg-muted/10" onClick={() => setViewMode("grid")}>
                    Voltar para grade
                  </Button>
                </div>
              </div>
            ) : viewMode === "timeline" ? (
              <RadarTimelineView items={renderItems} searchQuery={query} />
            ) : (
              <>
                <div className={cn("gap-4", viewMode === "grid" ? "grid sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4" : "flex flex-col")}>
                  {renderItems.map((item) => {
                    const pipelineState =
                      analysisPipelineState[item.numeroControlePncp] ??
                      ({
                        status: item.analysisStatus ?? "NOT_ANALYZED",
                        analysisId: item.analysisId ?? null
                      } satisfies AnalysisPipelineState);

                    return (
                      viewMode === "grid" ? (
                        <OpportunityCard
                          key={item.numeroControlePncp}
                          item={item}
                          pipelineState={pipelineState}
                          isFavorite={isFavorite(item.numeroControlePncp)}
                          isRejected={isRejected(item.numeroControlePncp)}
                          isStartingAnalysis={Boolean(importingControls[item.numeroControlePncp])}
                    userProfile={effectiveScoreProfile}
                          viewMode="grid"
                          searchQuery={query}
                          selection={{
                            selected: compareItems.includes(item.numeroControlePncp),
                            onToggleSelect: () => {
                              setCompareItems((prev) => {
                                if (prev.includes(item.numeroControlePncp)) {
                                  return prev.filter((id) => id !== item.numeroControlePncp);
                                }
                                if (prev.length >= 4) {
                                  toast.error("Máximo de 4 itens para comparação");
                                  return prev;
                                }
                                return [...prev, item.numeroControlePncp];
                              });
                            },
                          }}
                          onToggleFavorite={() => toggleFavorite(item)}
                          onToggleRejected={() => toggleRejected(item)}
                          onStartAnalysis={() => handleImport(item)}
                          onOpenDetail={() => setDetailModalControl(item.numeroControlePncp)}
                        />
                      ) : (
                        <OpportunityCardCompact
                          key={item.numeroControlePncp}
                          item={item}
                          pipelineState={pipelineState}
                          isFavorite={isFavorite(item.numeroControlePncp)}
                          isRejected={isRejected(item.numeroControlePncp)}
                          isStartingAnalysis={Boolean(importingControls[item.numeroControlePncp])}
                          searchQuery={query}
                          onToggleFavorite={() => toggleFavorite(item)}
                          onStartAnalysis={() => handleImport(item)}
                          onOpenDetail={() => setDetailModalControl(item.numeroControlePncp)}
                        />
                      )
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {showInfiniteScroll && (
            <div ref={loadMoreRef} className="h-4" />
          )}
          {showInfiniteScroll && isLoadingMore && (
            <div className="flex items-center justify-center gap-2 py-4">
              <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
              <span className="text-sm text-muted-foreground">Carregando mais resultados...</span>
            </div>
          )}
          {showPaginationNumbers && (
            <div className="mt-2 rounded-2xl border border-border bg-background/[0.06] px-4 py-4 shadow-[0_20px_50px_-38px_rgba(0,0,0,0.9)]">
              <RadarPaginationControls
                currentPage={response.page}
                totalPages={totalPages}
                isPending={isPending}
                onPageChange={handleChangeResultsPage}
                onPageSizeChange={(size) => {
                  setPageSize(size);
                  setPage(1);
                }}
                showPageNumbers
                totalItems={visibleTotal}
                pageSize={pageSize}
                className="justify-center sm:justify-between"
              />
            </div>
          )}
        </section>
      </div>

      {/* Opportunity detail modal — opens in-place instead of navigating */}
      <RadarOpportunityModal
        controlNumber={detailModalControl}
        onClose={() => setDetailModalControl(null)}
      />

      {/* Alert creation modal */}
      {showAlertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowAlertModal(false)}>
          <div
            className="mx-4 w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">Criar alerta desta busca</h2>
              <button type="button" onClick={() => setShowAlertModal(false)} className="rounded-xl p-1.5 text-muted-foreground transition hover:bg-muted/10 hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-border bg-background/[0.04] p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">Filtros ativos</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-muted-foreground">
                {query.trim() && <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5">Busca: {query.trim()}</span>}
                {uf && <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5">UF: {uf}</span>}
                {city && <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5">Cidade: {city}</span>}
                {modality && <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5">{modality}</span>}
                {daysBack !== String(RADAR_DEFAULT_DAYS_BACK) && <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5">{daysBack} dias</span>}
                {minValue.replace(/\D/g, "") && <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5">&ge; R$ {minValue}</span>}
                {maxValue.replace(/\D/g, "") && <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5">&le; R$ {maxValue}</span>}
                {!query.trim() && !uf && !city && !modality && minValue.replace(/\D/g, "") === "" && maxValue.replace(/\D/g, "") === "" && (
                  <span className="text-muted-foreground">Nenhum filtro específico (busca geral)</span>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-muted-foreground">Frequência</label>
                <select
                  className="mt-1 h-10 w-full rounded-2xl border border-border bg-slate-950/40 px-3 text-sm text-foreground outline-none focus-visible:border-blue-500/60 "
                  value={alertFrequency}
                  onChange={(e) => setAlertFrequency(e.target.value as "IMMEDIATE" | "DAILY" | "WEEKLY")}
                >
                  <option value="IMMEDIATE">Imediato</option>
                  <option value="DAILY">Diário</option>
                  <option value="WEEKLY">Semanal</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-muted-foreground">Canal de notificação</label>
                <select
                  className="mt-1 h-10 w-full rounded-2xl border border-border bg-slate-950/40 px-3 text-sm text-foreground outline-none focus-visible:border-blue-500/60 "
                  value={alertChannel}
                  onChange={(e) => setAlertChannel(e.target.value as "EMAIL" | "WHATSAPP")}
                >
                  <option value="EMAIL">E-mail</option>
                  <option value="WHATSAPP" disabled>WhatsApp (Em breve)</option>
                </select>
              </div>
            </div>

            <div className="mt-5 flex gap-2">
              <Button
                type="button"
                className="flex-1 h-10 rounded-2xl bg-primary text-foreground hover:bg-primary/90"
                disabled={isSavingAlert}
                onClick={saveSearchAlert}
              >
                {isSavingAlert ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Bell className="mr-2 h-3.5 w-3.5" />}
                Salvar alerta
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-2xl border-border bg-muted/[0.03] text-muted-foreground hover:bg-muted/10"
                onClick={() => setShowAlertModal(false)}
              >
                Cancelar
              </Button>
            </div>
          </div>
        </div>
      )}

      {/* Compare modal */}
      {showCompareModal && compareItems.length >= 2 && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowCompareModal(false)}>
          <div
            className="mx-4 max-h-[90vh] w-full max-w-5xl overflow-y-auto rounded-2xl border border-border bg-background p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-foreground">
                Comparar Oportunidades ({compareItems.length})
              </h2>
              <button type="button" onClick={() => { setShowCompareModal(false); setCompareItems([]); }} className="rounded-xl p-1.5 text-muted-foreground transition hover:bg-muted/10 hover:text-foreground">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mt-4 grid gap-4" style={{ gridTemplateColumns: `repeat(${Math.min(compareItems.length, 4)}, minmax(0, 1fr))` }}>
              {compareItems.map((controlId) => {
                const item = renderItems.find((i) => i.numeroControlePncp === controlId);
                if (!item) return null;
      const card = buildRadarOpportunityCardPresentation(item, effectiveScoreProfile);
                return (
                  <div key={controlId} className="rounded-2xl border border-border bg-background/[0.04] p-4 space-y-3">
                    <div className="flex items-start justify-between gap-2">
                      <span className="rounded-full border border-border bg-background/[0.06] px-2 py-0.5 text-[10px] font-bold uppercase text-muted-foreground">
                        {card.sourceLabel}
                      </span>
                      <button
                        type="button"
                        onClick={() => setCompareItems((prev) => prev.filter((id) => id !== controlId))}
                        className="rounded-lg p-1 text-muted-foreground hover:bg-muted/10 hover:text-foreground"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </div>
                    <Link
                      href={`/radar/detalhe?controle=${encodeURIComponent(controlId)}` as Route}
                      className="block text-sm font-semibold leading-snug text-foreground line-clamp-3 hover:text-blue-300"
                    >
                      {card.displayTitle}
                    </Link>
                    <p className="text-xs text-muted-foreground line-clamp-1">{card.agencyLabel}</p>
                    <div className="grid grid-cols-2 gap-2 text-xs">
                      <div className="rounded-xl border border-border bg-muted/[0.03] p-2">
                        <p className="text-[10px] font-semibold uppercase text-muted-foreground">Valor</p>
                        <p className="mt-0.5 font-bold text-blue-400">{formatCurrency(card.estimatedValue)}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-muted/[0.03] p-2">
                        <p className="text-[10px] font-semibold uppercase text-muted-foreground">Prazo</p>
                        <p className="mt-0.5 font-semibold text-foreground">{card.deadlineLabel}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-muted/[0.03] p-2">
                        <p className="text-[10px] font-semibold uppercase text-muted-foreground">Local</p>
                        <p className="mt-0.5 font-medium text-foreground">{card.locationLabel}</p>
                      </div>
                      <div className="rounded-xl border border-border bg-muted/[0.03] p-2">
                        <p className="text-[10px] font-semibold uppercase text-muted-foreground">Score</p>
                        <p className="mt-0.5 font-bold text-foreground">{card.licitaScore}/100</p>
                      </div>
                    </div>
                    <div className={cn("rounded-xl border px-3 py-2 text-xs font-semibold",
                      card.decisionLabel === "Alta prioridade" ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                        : card.decisionLabel === "Fora do perfil" ? "border-slate-400/20 bg-muted0/10 text-muted-foreground"
                        : card.decisionLabel === "Monitorar" ? "border-sky-400/25 bg-sky-400/10 text-sky-300"
                        : "border-amber-400/35 bg-amber-400/12 text-amber-200"
                    )}>
                      {card.decisionLabel} — {card.decisionReason}
                    </div>
                    {card.riskFlags.length > 0 && (
                      <div className="flex flex-wrap gap-1">
                        {card.riskFlags.map((flag) => (
                          <span key={`${flag.type}-${flag.label}`} className={cn(
                            "rounded-full border px-2 py-0.5 text-[10px] font-medium",
                            flag.severity === "high" ? "border-rose-300/25 bg-rose-400/10 text-rose-200"
                              : flag.severity === "medium" ? "border-amber-300/25 bg-amber-400/10 text-amber-200"
                              : "border-border/15 bg-background/[0.05] text-muted-foreground"
                          )}>
                            {flag.label}
                          </span>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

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
  { key: "preferencias", label: "Minhas preferências", icon: SlidersHorizontal }
];

export const opportunityCardRenderStyle: CSSProperties = {
  contentVisibility: "auto",
  containIntrinsicSize: "280px",
};
