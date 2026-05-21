"use client";

import type { Route } from "next";
import type { CSSProperties } from "react";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter, usePathname, useSearchParams } from "next/navigation";
import dynamic from "next/dynamic";
import {
  Bell,
  Bookmark,
  Building2,
  ChevronDown,
  Clock,
  Download,
  Filter,
  LayoutGrid,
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
import {
  resolveRadarAnalysisPipelineStatus,
  type RadarAnalysisPipelineStatus
} from "@/lib/radar-analysis";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { cn } from "@/lib/utils";
import { useRegisterAiLabContext } from "@/contexts/ai-lab-context";
import type {
  OpportunityScoreFeedbackAction,
  OpportunityScoreUserProfile
} from "@/src/lib/opportunities/scoring";
import {
  OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY,
  buildOpportunityScoreUserProfile,
  createOpportunityScoreFeedbackEvent
} from "@/src/lib/opportunities/scoring";

import type {
  AnalysisPipelineState,
  AnalysisPipelineStatus,
  CatalogSuggestion,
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
  PREFERENCES_STORAGE_KEY,
  RADAR_DEFAULT_DAYS_BACK,
  RADAR_SEARCH_PAGE_SIZE,
  radarModalityOptions,
  radarSortOptions,
  REJECTED_STORAGE_KEY,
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

type SavedProfile = { name: string; q: string; u: string; c: string; m: string; d: string; min: string; max: string; };
const RADAR_PROFILES_KEY = "lc_radar_profiles";

type AnalysisStartResponse = {
  editalId: string;
  analysisId: string | null;
  status?: string;
  pipelineStatus?: RadarAnalysisPipelineStatus;
  message?: string;
};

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
  { ssr: false, loading: () => <div className="h-64 animate-pulse rounded-3xl border border-white/10 bg-white/[0.06]" /> }
);

const RadarAdvancedFilters = dynamic(
  () => import("./radar-advanced-filters").then((mod) => ({ default: mod.RadarAdvancedFilters })),
  { ssr: false }
);

export function RadarOpportunitiesPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [isPending, startTransition] = useTransition();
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
  const [daysBack, setDaysBack] = useState(String(RADAR_DEFAULT_DAYS_BACK));
  const [minValue, setMinValue] = useState("");
  const [maxValue, setMaxValue] = useState("");
  const [page, setPage] = useState(1);
  const [filterMode, setFilterMode] = useState<FilterMode>("estado");
  const [sortBy, setSortBy] = useState<RadarSortOption>("relevance");
  const [viewMode, setViewMode] = useState<RadarViewMode>(() => {
    if (typeof window === "undefined") return "grid";
    return window.innerWidth < 768 ? "list" : "grid";
  });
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

  const [analysisPipelineState, setAnalysisPipelineState] = useState<
    Record<string, AnalysisPipelineState>
  >({});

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
  const [recentSearches, setRecentSearches] = useState<string[]>([]);
  const [showRecentSearches, setShowRecentSearches] = useState(false);
  const [closingSoonFilter, setClosingSoonFilter] = useState(false);
  const [catalogTerm, setCatalogTerm] = useState("");
  const [catalogSuggestions, setCatalogSuggestions] = useState<CatalogSuggestion[]>([]);
  const [selectedCatalog, setSelectedCatalog] = useState<CatalogSuggestion | null>(null);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [filtersCollapsed, setFiltersCollapsed] = useState(false);
  const [refineQuery, setRefineQuery] = useState("");
  const [allFetchedItems, setAllFetchedItems] = useState<RadarOpportunity[]>([]);
  const [bgFetchProgress, setBgFetchProgress] = useState<{ loaded: number; total: number } | null>(null);
  const bgFetchAbortRef = useRef<AbortController | null>(null);
  const searchInputRef = useRef<HTMLInputElement>(null);
  const filterDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const urlInitializedRef = useRef(false);
  const [savedProfiles, setSavedProfiles] = useState<SavedProfile[]>([]);
  const [showProfileSave, setShowProfileSave] = useState(false);
  const [profileName, setProfileName] = useState("");
  const [showAlertModal, setShowAlertModal] = useState(false);
  const [alertFrequency, setAlertFrequency] = useState<"IMMEDIATE" | "DAILY" | "WEEKLY">("DAILY");
  const [alertChannel, setAlertChannel] = useState<"EMAIL" | "WHATSAPP">("EMAIL");
  const [isSavingAlert, setIsSavingAlert] = useState(false);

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
  const parsedMinValue = minValue.replace(/\D/g, "") ? Number(minValue.replace(/\D/g, "")) : null;
  const parsedMaxValue = maxValue.replace(/\D/g, "") ? Number(maxValue.replace(/\D/g, "")) : null;
  const sevenDaysFromNow = useMemo(() => Date.now() + 7 * 24 * 60 * 60 * 1000, []);
  const quickFilteredItems = useMemo(() => {
    return visibleItems.filter((item) => {
      if (!matchQuickPreset(item, quickPreset, quickScoreProfile)) return false;
      const v = item.estimatedValue;
      if (parsedMinValue !== null && (v === null || v < parsedMinValue)) return false;
      if (parsedMaxValue !== null && (v === null || v > parsedMaxValue)) return false;
      if (closingSoonFilter) {
        if (!item.closingAt) return false;
        const t = new Date(item.closingAt).getTime();
        if (t <= Date.now() || t > sevenDaysFromNow) return false;
      }
      return true;
    });
  }, [quickPreset, quickScoreProfile, visibleItems, parsedMinValue, parsedMaxValue, closingSoonFilter, sevenDaysFromNow]);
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

  useRegisterAiLabContext(
    useMemo(
      () => ({
        pageType: "radar" as const,
        radarSummary: {
          totalVisible: renderedCount,
          activeQuery: query || undefined,
          topItems: renderItems.slice(0, 6).map((item) => ({
            object: item.objectSummary,
            agency: item.agency,
            uf: item.uf ?? undefined,
            estimatedValue: item.estimatedValue != null
              ? formatCurrency(item.estimatedValue)
              : undefined,
            disputeDate: item.closingAt ?? item.openingAt ?? undefined,
            modality: item.modality ?? undefined,
          })),
        },
      }),
      // eslint-disable-next-line react-hooks/exhaustive-deps
      [renderedCount, query, renderItems]
    )
  );
  const quickPresetCounts = useMemo(() => {
    const counts = {
      all: visibleItems.length,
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
    for (const item of visibleItems) {
      if (matchQuickPreset(item, "open")) counts.open++;
      if (matchQuickPreset(item, "critical")) counts.critical++;
      if (matchQuickPreset(item, "high_value")) counts.high_value++;
      if (matchQuickPreset(item, "without_value")) counts.without_value++;
      if (matchQuickPreset(item, "prioritize_ai", quickScoreProfile)) counts.prioritize_ai++;
      if (matchQuickPreset(item, "analyze_ai", quickScoreProfile)) counts.analyze_ai++;
      if (matchQuickPreset(item, "risk_ai", quickScoreProfile)) counts.risk_ai++;
      if (matchQuickPreset(item, "monitor_ai", quickScoreProfile)) counts.monitor_ai++;
      if (matchQuickPreset(item, "high_confidence_ai", quickScoreProfile)) counts.high_confidence_ai++;
    }
    return counts;
  }, [quickScoreProfile, visibleItems]);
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

  // Initialize state from URL params on mount
  useEffect(() => {
    const q = searchParams.get("q");
    const ufParam = searchParams.get("uf");
    const cityParam = searchParams.get("city");
    const modParam = searchParams.get("mod");
    const periodoParam = searchParams.get("periodo");
    const minParam = searchParams.get("min");
    const maxParam = searchParams.get("max");
    const sortParam = searchParams.get("sort") as RadarSortOption | null;
    const viewParam = searchParams.get("view") as RadarViewMode | null;
    const modoParam = searchParams.get("modo") as FilterMode | null;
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
    try {
      const raw = window.localStorage.getItem("lc_recent_searches");
      if (raw) setRecentSearches(JSON.parse(raw) as string[]);
    } catch { /* ignore */ }
    try {
      const rawProfiles = window.localStorage.getItem(RADAR_PROFILES_KEY);
      if (rawProfiles) setSavedProfiles(JSON.parse(rawProfiles) as SavedProfile[]);
    } catch { /* ignore */ }
    urlInitializedRef.current = true;
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-sync all filter state to URL on every change (after initial load)
  useEffect(() => {
    if (!urlInitializedRef.current) return;
    syncToUrl();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [query, uf, city, modality, daysBack, minValue, maxValue, sortBy, viewMode, filterMode]);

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

      if (payload.businessProfile?.cnpj) {
        setMagicCnpj(formatCnpj(payload.businessProfile.cnpj));
      }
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

  async function fetchCatalogSuggestions(term: string) {
    const trimmedTerm = term.trim();
    setCatalogTerm(term);
    setCatalogError(null);

    if (trimmedTerm.length < 2) {
      setCatalogSuggestions([]);
      return;
    }

    setIsLoadingCatalog(true);
    try {
      const params = new URLSearchParams({ q: trimmedTerm, limit: "8" });
      const result = await fetch(`/api/catalogo/search?${params.toString()}`, {
        method: "GET",
      });

      if (!result.ok) {
        const payload = (await result.json().catch(() => null)) as { error?: string } | null;
        setCatalogError(payload?.error ?? "Não foi possível buscar CATMAT/CATSER.");
        setCatalogSuggestions([]);
        return;
      }

      const payload = (await result.json()) as { suggestions?: CatalogSuggestion[] };
      setCatalogSuggestions(payload.suggestions ?? []);
    } catch {
      setCatalogError("Falha de comunicação com o catálogo.");
      setCatalogSuggestions([]);
    } finally {
      setIsLoadingCatalog(false);
    }
  }

  function selectCatalogSuggestion(suggestion: CatalogSuggestion) {
    setSelectedCatalog(suggestion);
    setCatalogTerm(`${suggestion.type} ${suggestion.code}`);
    setCatalogSuggestions([]);
    setFiltersCollapsed(false);
    setPage(1);
  }

  function clearSelectedCatalog() {
    setSelectedCatalog(null);
    setCatalogTerm("");
    setCatalogSuggestions([]);
    setCatalogError(null);
  }

  function exportToCsv() {
    const headers = ["Número PNCP", "Objeto", "Órgão", "UF", "Município", "Modalidade", "Valor Estimado (R$)", "Data Publicação", "Data Abertura", "Encerramento", "Link"];
    const rows = renderItems.map((item) => [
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
      `https://app.licitacheck.com.br/radar/detalhe?controle=${encodeURIComponent(item.numeroControlePncp)}`,
    ]);
    const csv = [headers, ...rows]
      .map((row) => row.map((cell) => `"${String(cell).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `licitacheck-${new Date().toISOString().slice(0, 10)}.csv`;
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
      codigoModoDisputa: codigoModoDisputa.trim(),
      cnpj: cnpj.trim(),
      codigoUnidadeAdministrativa: codigoUnidadeAdministrativa.trim(),
      idUsuario: idUsuario.trim(),
      somenteAbertas,
      ufs: [],
      modalities: [],
      selectedCatalog,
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

  function fetchRadarData(
    customPage?: number,
    overrides?: Partial<RadarSearchSnapshot> & { filterMode?: FilterMode }
  ) {
    setError(null);
    setNotice(null);
    setAiSearchSummary(null);
    setAiSearchSignals([]);
    bgFetchAbortRef.current?.abort();
    setBgFetchProgress(null);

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

    if (snapshot.selectedCatalog) {
      params.set("catalogType", snapshot.selectedCatalog.type);
      params.set("catalogCode", String(snapshot.selectedCatalog.code));
      params.set("catalogDescription", snapshot.selectedCatalog.description);
      for (const term of snapshot.selectedCatalog.equivalentTerms.slice(0, 12)) {
        params.append("catalogTerms", term);
      }
      params.set("deterministicRerank", "1");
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
          setError(payload?.error ?? "Falha ao carregar licitações do Radar.");
          setAiSearchSummary(null);
          setAiSearchSignals([]);
          return;
        }

        let payload = (await result.json()) as RadarSearchResponse;

        // When profile keywords return 0 results, fall back to general results
        // so the radar is never empty on load (keywords remain invisible).
        if (mode === "preferencias" && snapshot.query && payload.total === 0) {
          const fallbackParams = new URLSearchParams(params);
          fallbackParams.delete("query");
          const fallbackResult = await fetch(
            `/api/radar/opportunities?${fallbackParams.toString()}`,
            { method: "GET" }
          );
          if (fallbackResult.ok) {
            const fallbackPayload = (await fallbackResult.json()) as RadarSearchResponse;
            if (fallbackPayload.total > 0) {
              payload = fallbackPayload;
            }
          }
        }

        setResponse(payload);
        setFiltersCollapsed(true);
        persistRadarSearchResponse(mode, snapshot, selectedPage, payload);
        setRotationOffset(Math.floor(Math.random() * 10_000));
        const aiFeedback = summarizeRadarAiFeedback(payload.ai);
        setAiSearchSummary(aiFeedback.summary);
        setAiSearchSignals(aiFeedback.signals);

        // Pré-carrega todas as páginas em background para o campo "Refinar"
        bgFetchAbortRef.current?.abort();
        const bgController = new AbortController();
        bgFetchAbortRef.current = bgController;
        setAllFetchedItems(dedupeRadarOpportunities(payload.items));
        setBgFetchProgress(null);
        setRefineQuery("");
        const totalPages = payload.pageSize > 0 ? Math.ceil(payload.total / payload.pageSize) : 1;
        const BG_FETCH_MAX_TOTAL = 500;
        if (totalPages > 1 && payload.total <= BG_FETCH_MAX_TOTAL) {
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
                setBgFetchProgress({ loaded: unique.length, total: payload.total });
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
          setNotice("Mostrando resultado salvo localmente enquanto a base oficial não responde.");
          return;
        }

        setError("Falha de comunicação ao buscar licitações na base oficial.");
        setAiSearchSummary(null);
        setAiSearchSignals([]);
      }
    });
  }

  function submitRadarSearch() {
    const trimmedQuery = query.trim();
    if (/^\d{14}-\d+-\d+\/\d{4}$/.test(trimmedQuery)) {
      router.push(`/radar/detalhe?controle=${encodeURIComponent(trimmedQuery)}` as Route);
      return;
    }

    if (trimmedQuery) saveRecentSearch(trimmedQuery);
    setShowRecentSearches(false);
    setFiltersCollapsed(false);
    syncToUrl();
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
    setFiltersCollapsed(false);
    const nextMode: FilterMode = "estado";
    const nextDaysBack = String(RADAR_DEFAULT_DAYS_BACK);

    setQuery("");
    setUf("");
    setCity("");
    setModality("");
    setDaysBack(nextDaysBack);
    setMinValue("");
    setMaxValue("");
    setClosingSoonFilter(false);
    clearSelectedCatalog();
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
    setQuickPreset("all");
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

  function recordScoreFeedback(
    item: RadarOpportunity,
    action: OpportunityScoreFeedbackAction,
    reason?: string | null
  ) {
    try {
      const card = buildRadarOpportunityCardPresentation(item, quickScoreProfile);
      const event = createOpportunityScoreFeedbackEvent({
        opportunityId: item.numeroControlePncp,
        action,
        score: card.quickScore,
        reason
      });
      const raw = window.localStorage.getItem(OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY);
      const current = raw ? JSON.parse(raw) : [];
      const next = Array.isArray(current) ? [...current, event].slice(-250) : [event];
      window.localStorage.setItem(OPPORTUNITY_SCORE_FEEDBACK_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // feedback is advisory and must never block card actions
    }
  }

  function toggleFavorite(item: RadarOpportunity) {
    if (rejected[item.numeroControlePncp]) {
      return;
    }

    const next = { ...favorites };
    const wasFavorite = Boolean(next[item.numeroControlePncp]);

    if (wasFavorite) {
      delete next[item.numeroControlePncp];
    } else {
      next[item.numeroControlePncp] = item;
    }

    updateFavorites(next);
    recordScoreFeedback(
      item,
      wasFavorite ? "REMOVED_INTERESTING" : "SAVED_AS_INTERESTING",
      wasFavorite ? "Removido dos itens interessantes" : "Marcado como interessante"
    );
  }

  function isFavorite(control: string) {
    return Boolean(favorites[control]);
  }

  function toggleRejected(item: RadarOpportunity) {
    const next = { ...rejected };
    const wasRejected = Boolean(next[item.numeroControlePncp]);

    if (wasRejected) {
      delete next[item.numeroControlePncp];
      updateRejected(next);
      recordScoreFeedback(item, "REMOVED_OUT_OF_PROFILE", "Removida a marcação fora do perfil");
      return;
    }

    next[item.numeroControlePncp] = item;
    updateRejected(next);
    recordScoreFeedback(item, "MARKED_OUT_OF_PROFILE", "Usuário marcou como fora do perfil");

    if (favorites[item.numeroControlePncp]) {
      const nextFavorites = { ...favorites };
      delete nextFavorites[item.numeroControlePncp];
      updateFavorites(nextFavorites);
      recordScoreFeedback(item, "REMOVED_INTERESTING", "Saiu dos interessantes ao marcar fora do perfil");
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
      setNotice("Carregando preferências salvas...");
      return;
    }

    setResultScope("all");
    setQuickPreset("all");
    setPage(1);
    fetchRadarData(1, { filterMode: "preferencias" });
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
      setMagicError("Informe um CNPJ para gerar preferências por CNAE.");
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
          setMagicError(payload?.error ?? "Falha ao gerar preferências por CNPJ.");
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
              ? `Preferências por CNAE aplicadas. ${previewTotal} licitações encontradas na base atual.`
              : "Preferências por CNAE aplicadas. Ajuste filtros para ampliar o resultado."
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
        setMagicError("Falha de comunicação ao aplicar preferências por CNPJ.");
      }
    });
  }

  function showToast(message: string) {
    toast.success(message);
  }

  function handleImport(item: RadarOpportunity, options?: { reanalyze?: boolean }) {
    const control = item.numeroControlePncp;
    if (importingControls[control]) {
      return;
    }

    recordScoreFeedback(
      item,
      "ANALYZE_CLICKED",
      options?.reanalyze ? "Reanálise solicitada pelo card" : "Análise completa solicitada pelo card"
    );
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

        const payload = (await result.json()) as AnalysisStartResponse;
        const pipelineStatus = resolveRadarAnalysisPipelineStatus(payload);
        setAnalysisPipelineState((current) => ({
          ...current,
          [control]: {
            status: pipelineStatus,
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
      } catch {
        const message = "Falha de comunicação ao enviar edital para análise.";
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
      risk: 0,
      monitor: 0
    };

    for (const item of visibleItems) {
      const status = resolveOpportunityCardStatus(item, quickScoreProfile);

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
  }, [quickScoreProfile, visibleItems]);
  const potentialCount = statusCounts.good + statusCounts.analyze;
  const dashboardTabs = [
    {
      label: "Todos",
      count: visibleItems.length,
      countLabel: String(visibleItems.length),
      active: resultScope === "all" && quickPreset === "all",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("all");
      }
    },
    {
      label: "Alta prioridade",
      count: statusCounts.good,
      countLabel: String(statusCounts.good),
      active: resultScope === "all" && quickPreset === "prioritize_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("prioritize_ai");
      }
    },
    {
      label: "Restrições",
      count: statusCounts.analyze,
      countLabel: String(statusCounts.analyze),
      active: resultScope === "all" && quickPreset === "analyze_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("analyze_ai");
      }
    },
    {
      label: "Fora perfil",
      count: statusCounts.risk,
      countLabel: String(statusCounts.risk),
      active: resultScope === "all" && quickPreset === "risk_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("risk_ai");
      }
    },
    {
      label: "Monitorar",
      count: statusCounts.monitor,
      countLabel: String(statusCounts.monitor),
      active: resultScope === "all" && quickPreset === "monitor_ai",
      onClick: () => {
        setResultScope("all");
        setQuickPreset("monitor_ai");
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
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-[#2563EB] text-lg font-black text-white">
              L
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold uppercase tracking-[0.24em] text-[#93C5FD]">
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
                className="h-11 rounded-2xl border-white/10 bg-white/8 pl-9 pr-12 text-white placeholder:text-slate-400 focus:border-[#3B82F6]/60"
                placeholder="Objeto, órgão, palavra-chave ou número PNCP"
                ref={searchInputRef}
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                onFocus={() => setShowRecentSearches(recentSearches.length > 0)}
                onBlur={() => setTimeout(() => setShowRecentSearches(false), 150)}
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    event.preventDefault();
                    submitRadarSearch();
                  }
                  if (event.key === "Escape") setShowRecentSearches(false);
                }}
              />
              <button
                type="button"
                aria-label="Aplicar busca por palavra-chave"
                className="absolute right-1.5 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-xl bg-[#2563EB] text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:opacity-60"
                disabled={isPending}
                onClick={submitRadarSearch}
              >
                {isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Search className="h-4 w-4" />}
              </button>
              {showRecentSearches && recentSearches.length > 0 && (
                <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-2xl border border-white/15 bg-[#0B1728] shadow-xl">
                  <p className="px-3 pt-2 pb-1 text-[10px] font-semibold uppercase tracking-widest text-slate-500">Buscas recentes</p>
                  {recentSearches.map((s) => (
                    <button
                      key={s}
                      type="button"
                      className="flex w-full items-center gap-2 px-3 py-2 text-sm text-slate-200 transition hover:bg-white/10"
                      onMouseDown={() => { setQuery(s); setShowRecentSearches(false); }}
                    >
                      <Clock className="h-3.5 w-3.5 text-slate-500 shrink-0" />
                      {s}
                    </button>
                  ))}
                </div>
              )}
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
              <Button asChild className="h-11 rounded-2xl bg-[#2563EB] px-5 text-white hover:bg-[#1D4ED8]">
                <Link href={"/opportunities/new" as Route}>Analisar novo edital</Link>
              </Button>
            </div>
          </div>
        </header>

        <section className="mt-5 rounded-3xl border border-white/10 bg-white/[0.06]">
          {/* ── Barra colapsada ─────────────────────────────────────────── */}
          {filtersCollapsed && (() => {
            const chips: Array<{ label: string; onRemove: () => void }> = [];
            if (query.trim()) chips.push({ label: `"${query.trim()}"`, onRemove: () => { setQuery(""); fetchRadarData(1, { query: "" }); } });
            if (uf) chips.push({ label: `UF: ${uf}`, onRemove: () => { setUf(""); setFilterMode("estado"); fetchRadarData(1, { uf: "", filterMode: "estado" }); } });
            if (city) chips.push({ label: `Cidade: ${city}`, onRemove: () => { setCity(""); setFilterMode("estado"); fetchRadarData(1, { city: "", filterMode: "estado" }); } });
            if (modality) chips.push({ label: modality, onRemove: () => { setModality(""); setFilterMode("estado"); fetchRadarData(1, { modality: "", filterMode: "estado" }); } });
            if (daysBack !== String(RADAR_DEFAULT_DAYS_BACK)) chips.push({ label: `${daysBack} dias`, onRemove: () => setDaysBack(String(RADAR_DEFAULT_DAYS_BACK)) });
            if (minValue.replace(/\D/g, "")) chips.push({ label: `≥ R$ ${minValue}`, onRemove: () => setMinValue("") });
            if (maxValue.replace(/\D/g, "")) chips.push({ label: `≤ R$ ${maxValue}`, onRemove: () => setMaxValue("") });
            if (closingSoonFilter) chips.push({ label: "Encerra em 7 dias", onRemove: () => setClosingSoonFilter(false) });
            if (selectedCatalog) chips.push({ label: `${selectedCatalog.type}: ${selectedCatalog.code}`, onRemove: clearSelectedCatalog });
            return (
              <div className="flex flex-wrap items-center gap-2 px-4 py-3">
                <button
                  type="button"
                  onClick={() => setFiltersCollapsed(false)}
                  className="flex shrink-0 items-center gap-1.5 rounded-2xl border border-white/15 bg-white/[0.06] px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/12 hover:text-white"
                >
                  <SlidersHorizontal className="h-3.5 w-3.5" />
                  Filtros
                  <ChevronDown className="h-3 w-3" />
                </button>
                {chips.length === 0 && (
                  <span className="text-xs text-slate-500">Sem filtros ativos</span>
                )}
                {chips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={chip.onRemove}
                    className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/15"
                  >
                    {chip.label}
                    <X className="h-3 w-3 text-slate-400" />
                  </button>
                ))}
                {allFetchedItems.length > 0 && (
                  <div className="relative ml-auto min-w-48 max-w-xs flex-1">
                    <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                    <Input
                      className="h-8 rounded-2xl border-white/10 bg-slate-950/40 pl-8 pr-24 text-sm text-white placeholder:text-slate-600"
                      placeholder="Refinar…"
                      value={refineQuery}
                      onChange={(e) => setRefineQuery(e.target.value)}
                    />
                    <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-600">
                      {bgFetchProgress ? `${bgFetchProgress.loaded}/${bgFetchProgress.total}` : `${allFetchedItems.length}`}
                    </span>
                    {refineQuery && (
                      <button type="button" onClick={() => setRefineQuery("")} className="absolute right-16 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white">
                        <X className="h-3.5 w-3.5" />
                      </button>
                    )}
                  </div>
                )}
              </div>
            );
          })()}

          {/* ── Painel expandido ─────────────────────────────────────────── */}
          {!filtersCollapsed && <div className="p-4">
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
            <div className="flex gap-2">
              <div className="min-w-28">
                <label className="text-xs font-medium text-slate-400">Valor mín. (R$)</label>
                <Input
                  className="mt-1 h-10 rounded-2xl border-white/10 bg-slate-950/40 text-white placeholder:text-slate-500"
                  placeholder="Ex: 10000"
                  value={minValue}
                  onChange={(e) => setMinValue(e.target.value)}
                />
              </div>
              <div className="min-w-28">
                <label className="text-xs font-medium text-slate-400">Valor máx. (R$)</label>
                <Input
                  className="mt-1 h-10 rounded-2xl border-white/10 bg-slate-950/40 text-white placeholder:text-slate-500"
                  placeholder="Ex: 500000"
                  value={maxValue}
                  onChange={(e) => setMaxValue(e.target.value)}
                />
              </div>
            </div>
            <div>
              <p className="mb-2 text-xs font-medium text-slate-400">Período</p>
              <div className="flex gap-1.5">
                {(["7", "15", "30", "60", "90"] as const).map((d) => (
                  <button
                    key={d}
                    type="button"
                    onClick={() => setDaysBack(d)}
                    className={cn(
                      "h-10 rounded-2xl border px-3 text-xs font-medium transition",
                      daysBack === d
                        ? "border-[#3B82F6]/50 bg-[#2563EB]/20 text-blue-300"
                        : "border-white/10 bg-slate-950/40 text-slate-400 hover:border-white/20 hover:text-white"
                    )}
                  >
                    {d}d
                  </button>
                ))}
              </div>
            </div>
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
            <RadarAdvancedFilters
              sortBy={sortBy}
              quickPreset={quickPreset}
              onSortByChange={setSortBy}
              onQuickPresetChange={setQuickPreset}
            />
          ) : null}

          <div className="mt-4 border-t border-white/10 pt-4">
            <div className="flex flex-col gap-3 lg:flex-row lg:items-start">
              <div className="min-w-0 flex-1">
                <label className="text-xs font-medium text-slate-400">CATMAT/CATSER</label>
                <div className="relative mt-1">
                  <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
                  <Input
                    className="h-10 rounded-2xl border-white/10 bg-slate-950/40 pl-8 pr-10 text-sm text-white placeholder:text-slate-500"
                    placeholder="Ex: notebook, scanner, topografia ou código"
                    value={catalogTerm}
                    onChange={(event) => {
                      const value = event.target.value;
                      if (selectedCatalog) setSelectedCatalog(null);
                      void fetchCatalogSuggestions(value);
                    }}
                  />
                  {isLoadingCatalog ? (
                    <Loader2 className="absolute right-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 animate-spin text-slate-400" />
                  ) : catalogTerm ? (
                    <button
                      type="button"
                      aria-label="Limpar CATMAT/CATSER"
                      className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-500 transition hover:text-white"
                      onClick={clearSelectedCatalog}
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  ) : null}
                </div>
                {catalogError ? (
                  <p className="mt-2 text-xs text-amber-300">{catalogError}</p>
                ) : null}
                {selectedCatalog ? (
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-blue-400/40 bg-blue-400/10 px-3 py-1 text-xs font-semibold text-blue-200">
                      {selectedCatalog.type} {selectedCatalog.code}
                    </span>
                    <span className="min-w-0 flex-1 truncate text-xs text-slate-400">
                      {selectedCatalog.description}
                    </span>
                  </div>
                ) : catalogSuggestions.length > 0 ? (
                  <div className="mt-2 grid gap-2 md:grid-cols-2">
                    {catalogSuggestions.map((suggestion) => (
                      <button
                        key={`${suggestion.type}-${suggestion.code}`}
                        type="button"
                        className="min-w-0 rounded-2xl border border-white/10 bg-slate-950/35 px-3 py-2 text-left transition hover:border-blue-400/45 hover:bg-blue-500/10"
                        onClick={() => selectCatalogSuggestion(suggestion)}
                      >
                        <span className="block text-xs font-bold text-blue-200">
                          {suggestion.type} {suggestion.code}
                        </span>
                        <span className="mt-0.5 block truncate text-xs text-slate-300">
                          {suggestion.description}
                        </span>
                        {(suggestion.groupName ?? suggestion.className ?? suggestion.pdmName ?? suggestion.serviceName) ? (
                          <span className="mt-1 block truncate text-[11px] text-slate-500">
                            {suggestion.groupName ?? suggestion.className ?? suggestion.pdmName ?? suggestion.serviceName}
                          </span>
                        ) : null}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-2xl border-white/15 bg-white/8 text-white hover:bg-white/14 lg:mt-5"
                disabled={!selectedCatalog || isPending}
                onClick={submitRadarSearch}
              >
                Buscar código
              </Button>
            </div>
          </div>

          {/* Quick toggles row */}
          <div className="mt-3 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => setClosingSoonFilter((v) => !v)}
              className={cn(
                "flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition",
                closingSoonFilter
                  ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                  : "border-white/15 bg-white/[0.06] text-slate-300 hover:bg-white/12 hover:text-white"
              )}
            >
              <Clock className="h-3 w-3" />
              Encerra em 7 dias
            </button>
          </div>


          {/* Campo refinar — filtra em todos os resultados pré-carregados */}
          {allFetchedItems.length > 0 && (
            <div className="mt-3 relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-500" />
              <Input
                className="h-9 rounded-2xl border-white/10 bg-slate-950/40 pl-8 pr-32 text-sm text-white placeholder:text-slate-600"
                placeholder="Refinar resultados…"
                value={refineQuery}
                onChange={(e) => setRefineQuery(e.target.value)}
              />
              <span className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-xs text-slate-600">
                {bgFetchProgress
                  ? `carregando ${bgFetchProgress.loaded}/${bgFetchProgress.total}…`
                  : `${allFetchedItems.length} itens`}
              </span>
              {refineQuery && (
                <button
                  type="button"
                  onClick={() => setRefineQuery("")}
                  className="absolute right-20 top-1/2 -translate-y-1/2 text-slate-500 hover:text-white"
                >
                  <X className="h-3.5 w-3.5" />
                </button>
              )}
            </div>
          )}

          {/* Active filter chips */}
          {(() => {
            const chips: Array<{ label: string; onRemove: () => void }> = [];
            if (query.trim()) chips.push({ label: `"${query.trim()}"`, onRemove: () => { setQuery(""); fetchRadarData(1, { query: "" }); } });
            if (uf) chips.push({ label: `UF: ${uf}`, onRemove: () => { setUf(""); setFilterMode("estado"); fetchRadarData(1, { uf: "", filterMode: "estado" }); } });
            if (city) chips.push({ label: `Cidade: ${city}`, onRemove: () => { setCity(""); setFilterMode("estado"); fetchRadarData(1, { city: "", filterMode: "estado" }); } });
            if (modality) chips.push({ label: modality, onRemove: () => { setModality(""); setFilterMode("estado"); fetchRadarData(1, { modality: "", filterMode: "estado" }); } });
            if (daysBack !== String(RADAR_DEFAULT_DAYS_BACK)) chips.push({ label: `${daysBack} dias`, onRemove: () => setDaysBack(String(RADAR_DEFAULT_DAYS_BACK)) });
            if (minValue.replace(/\D/g, "")) chips.push({ label: `≥ R$ ${minValue}`, onRemove: () => setMinValue("") });
            if (maxValue.replace(/\D/g, "")) chips.push({ label: `≤ R$ ${maxValue}`, onRemove: () => setMaxValue("") });
            if (closingSoonFilter) chips.push({ label: "Encerra em 7 dias", onRemove: () => setClosingSoonFilter(false) });
            if (selectedCatalog) chips.push({ label: `${selectedCatalog.type}: ${selectedCatalog.code}`, onRemove: clearSelectedCatalog });
            if (chips.length === 0) return null;
            return (
              <div className="mt-3 flex flex-wrap items-center gap-2">
                <span className="text-xs font-medium text-slate-500">Filtros ativos:</span>
                {chips.map((chip) => (
                  <button
                    key={chip.label}
                    type="button"
                    onClick={chip.onRemove}
                    className="flex items-center gap-1.5 rounded-full border border-white/15 bg-white/[0.08] px-3 py-1 text-xs font-medium text-slate-200 transition hover:border-white/30 hover:bg-white/15"
                  >
                    {chip.label}
                    <X className="h-3 w-3 text-slate-400" />
                  </button>
                ))}
              </div>
            );
          })()}

          <div className="mt-4 flex flex-wrap items-center gap-2">
            <Button type="button" size="sm" className="rounded-2xl" onClick={submitRadarSearch} disabled={isPending}>
              {isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Search className="mr-2 h-4 w-4" />}
              Buscar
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
            <button
              type="button"
              onClick={() => setShowProfileSave((v) => !v)}
              className="inline-flex items-center gap-1.5 rounded-2xl border border-white/15 px-3 py-1.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
            >
              <Bookmark className="h-3.5 w-3.5" />
              Salvar perfil
            </button>
            {savedProfiles.length > 0 && (
              <select
                className="h-8 rounded-2xl border border-white/10 bg-slate-950/60 px-3 text-xs text-white outline-none transition focus:border-[#3B82F6]/60 dark:[color-scheme:dark]"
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
                // eslint-disable-next-line jsx-a11y/no-autofocus
                autoFocus
                className="h-8 min-w-[200px] flex-1 rounded-2xl border border-white/20 bg-[#0B1220] px-3 text-sm text-white placeholder:text-slate-500 outline-none focus:border-[#3B82F6]/60"
              />
              <button
                type="button"
                disabled={!profileName.trim()}
                onClick={() => { if (profileName.trim()) saveCurrentProfile(profileName.trim()); }}
                className="rounded-2xl bg-[#2563EB] px-3 py-1.5 text-xs font-semibold text-white transition hover:bg-[#1D4ED8] disabled:opacity-40"
              >
                Salvar
              </button>
              <button
                type="button"
                onClick={() => { setShowProfileSave(false); setProfileName(""); }}
                className="rounded-2xl border border-white/15 px-3 py-1.5 text-xs text-slate-400 transition hover:text-white"
              >
                Cancelar
              </button>
            </div>
          )}
          </div>}
        </section>

        <section className="mt-5">
          <div className="min-w-0">
            <div
              id="radar-results-start"
              className="mb-4 flex flex-col gap-3 rounded-3xl border border-white/10 bg-white/[0.04] p-3 lg:flex-row lg:items-center lg:justify-between"
            >
              <div className="min-w-0">
                <p className="px-1 text-sm font-semibold text-white">
                  {renderedCount.toLocaleString("pt-BR")} de {visibleTotal.toLocaleString("pt-BR")} oportunidades
                  {potentialCount > 0 ? <span className="font-normal text-slate-400"> · {potentialCount} com potencial</span> : null}
                  {query.trim() ? <span className="font-normal text-slate-400"> · <span className="text-blue-300">&quot;{query.trim()}&quot;</span></span> : null}
                  {uf ? <span className="font-normal text-slate-400"> · {uf}</span> : null}
                  {daysBack !== String(RADAR_DEFAULT_DAYS_BACK) ? <span className="font-normal text-slate-400"> · {daysBack} dias</span> : null}
                </p>
                <div className="mt-2 flex gap-2 overflow-x-auto">
                {dashboardTabs.map((tab) => (
                  <button
                    key={tab.label}
                    type="button"
                    onClick={tab.onClick}
                    className={cn(
                      "whitespace-nowrap rounded-2xl px-4 py-2 text-sm font-medium transition",
                      tab.active ? "bg-[#2563EB] text-white shadow-[0_10px_30px_-18px_rgba(37,99,235,0.9)]" : "text-slate-300 hover:bg-white/10 hover:text-white"
                    )}
                  >
                    {tab.label} <span className={cn("ml-1", tab.active ? "text-blue-100" : "text-slate-500")}>({tab.countLabel})</span>
                  </button>
                ))}
                </div>
              </div>
              <div className="flex flex-wrap items-center justify-end gap-2">
                {/* Sort — always visible */}
                <select
                  aria-label="Ordenar resultados"
                  className="h-8 rounded-2xl border border-white/10 bg-slate-950/60 px-3 text-xs text-white outline-none transition focus:border-[#3B82F6]/60 dark:[color-scheme:dark]"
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
                  className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 text-slate-400 transition hover:bg-white/10 hover:text-white"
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
                    className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 text-slate-400 transition hover:bg-white/10 hover:text-white"
                    onClick={exportToCsv}
                  >
                    <Download className="h-4 w-4" />
                  </button>
                )}
                {/* Create alert */}
                <button
                  type="button"
                  aria-label="Criar alerta desta busca"
                  title="Criar alerta"
                  className="flex h-8 items-center gap-1.5 rounded-xl border border-white/10 px-2.5 text-xs font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                  onClick={() => setShowAlertModal(true)}
                >
                  <Bell className="h-3.5 w-3.5" />
                  <span className="hidden sm:inline">Criar alerta</span>
                </button>
                {canPaginateResults && !refineQuery.trim() ? (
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
                  onClick={() => { handleChangeViewMode("grid"); syncToUrl({ viewMode: "grid" }); }}
                >
                  <LayoutGrid className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  aria-label="Ver em lista"
                  className={cn("rounded-xl p-2 transition", viewMode === "list" ? "bg-white text-slate-950" : "text-slate-300 hover:bg-white/10")}
                  onClick={() => { handleChangeViewMode("list"); syncToUrl({ viewMode: "list" }); }}
                >
                  <Rows3 className="h-4 w-4" />
                </button>
              </div>
            </div>

            {isPending ? (
              <div className={cn("gap-4", viewMode === "grid" ? "grid sm:grid-cols-2 xl:grid-cols-3 min-[1800px]:grid-cols-4" : "flex flex-col")}>
                {Array.from({ length: 12 }).map((_, index) => (
                  <div key={index} className="h-64 animate-pulse rounded-3xl border border-white/10 bg-white/[0.06]" />
                ))}
              </div>
            ) : renderItems.length === 0 ? (
              <div className="rounded-3xl border border-white/10 bg-white/[0.06] p-10 text-center">
                <div className="mx-auto flex h-12 w-12 items-center justify-center rounded-2xl bg-white/10">
                  <Search className="h-5 w-5 text-slate-300" />
                </div>
                <h2 className="mt-4 text-xl font-semibold text-white">
                  {refineQuery.trim()
                    ? `Nenhum resultado para "${refineQuery.trim()}"`
                    : query.trim()
                      ? `Nenhum resultado para "${query.trim()}"`
                      : "Nenhuma oportunidade encontrada"}
                </h2>
                <p className="mx-auto mt-2 max-w-sm text-sm leading-6 text-slate-400">
                  {refineQuery.trim()
                    ? `Nenhum dos ${allFetchedItems.length} resultados carregados contém este termo.`
                    : query.trim()
                      ? "Tente palavras mais curtas, remova filtros de localização ou amplie o período de busca."
                      : uf || modality
                        ? "Tente remover o filtro de localização ou modalidade para ver mais resultados."
                        : "Amplie o período ou tente outra palavra-chave."}
                </p>
                {refineQuery.trim() ? (
                  <button
                    type="button"
                    className="mt-4 rounded-2xl border border-white/15 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                    onClick={() => setRefineQuery("")}
                  >
                    Limpar refinamento
                  </button>
                ) : (
                  <button
                    type="button"
                    className="mt-4 rounded-2xl border border-white/15 px-4 py-2 text-sm font-medium text-slate-300 transition hover:bg-white/10 hover:text-white"
                    onClick={clearRadarFilters}
                  >
                    Limpar todos os filtros
                  </button>
                )}
              </div>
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
                      <OpportunityCard
                        key={item.numeroControlePncp}
                        item={item}
                        pipelineState={pipelineState}
                        isFavorite={isFavorite(item.numeroControlePncp)}
                        isRejected={isRejected(item.numeroControlePncp)}
                        isStartingAnalysis={Boolean(importingControls[item.numeroControlePncp])}
                        userProfile={quickScoreProfile}
                        viewMode={viewMode}
                        searchQuery={query}
                        onToggleFavorite={() => toggleFavorite(item)}
                        onToggleRejected={() => toggleRejected(item)}
                        onStartAnalysis={() => handleImport(item)}
                      />
                    );
                  })}
                </div>
              </>
            )}
          </div>

          {canPaginateResults && !refineQuery.trim() ? (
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

      {/* Alert creation modal */}
      {showAlertModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm" onClick={() => setShowAlertModal(false)}>
          <div
            className="mx-4 w-full max-w-md rounded-3xl border border-white/10 bg-[#0B1728] p-6 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold text-white">Criar alerta desta busca</h2>
              <button type="button" onClick={() => setShowAlertModal(false)} className="rounded-xl p-1.5 text-slate-400 transition hover:bg-white/10 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="mt-4 rounded-2xl border border-white/10 bg-white/[0.04] p-3">
              <p className="text-xs font-semibold uppercase tracking-wide text-slate-500">Filtros ativos</p>
              <div className="mt-2 flex flex-wrap gap-1.5 text-xs text-slate-300">
                {query.trim() && <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5">Busca: {query.trim()}</span>}
                {uf && <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5">UF: {uf}</span>}
                {city && <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5">Cidade: {city}</span>}
                {modality && <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5">{modality}</span>}
                {daysBack !== String(RADAR_DEFAULT_DAYS_BACK) && <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5">{daysBack} dias</span>}
                {minValue.replace(/\D/g, "") && <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5">&ge; R$ {minValue}</span>}
                {maxValue.replace(/\D/g, "") && <span className="rounded-full border border-white/10 bg-white/[0.06] px-2 py-0.5">&le; R$ {maxValue}</span>}
                {!query.trim() && !uf && !city && !modality && minValue.replace(/\D/g, "") === "" && maxValue.replace(/\D/g, "") === "" && (
                  <span className="text-slate-500">Nenhum filtro específico (busca geral)</span>
                )}
              </div>
            </div>

            <div className="mt-4 space-y-3">
              <div>
                <label className="text-xs font-medium text-slate-400">Frequência</label>
                <select
                  className="mt-1 h-10 w-full rounded-2xl border border-white/10 bg-slate-950/40 px-3 text-sm text-white outline-none focus:border-[#3B82F6]/60 dark:[color-scheme:dark]"
                  value={alertFrequency}
                  onChange={(e) => setAlertFrequency(e.target.value as "IMMEDIATE" | "DAILY" | "WEEKLY")}
                >
                  <option value="IMMEDIATE">Imediato</option>
                  <option value="DAILY">Diário</option>
                  <option value="WEEKLY">Semanal</option>
                </select>
              </div>
              <div>
                <label className="text-xs font-medium text-slate-400">Canal de notificação</label>
                <select
                  className="mt-1 h-10 w-full rounded-2xl border border-white/10 bg-slate-950/40 px-3 text-sm text-white outline-none focus:border-[#3B82F6]/60 dark:[color-scheme:dark]"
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
                className="flex-1 h-10 rounded-2xl bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
                disabled={isSavingAlert}
                onClick={saveSearchAlert}
              >
                {isSavingAlert ? <Loader2 className="mr-2 h-3.5 w-3.5 animate-spin" /> : <Bell className="mr-2 h-3.5 w-3.5" />}
                Salvar alerta
              </Button>
              <Button
                type="button"
                variant="outline"
                className="h-10 rounded-2xl border-white/15 bg-white/[0.03] text-slate-300 hover:bg-white/10"
                onClick={() => setShowAlertModal(false)}
              >
                Cancelar
              </Button>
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
        className="mt-1 h-10 w-full rounded-2xl border border-white/10 bg-slate-950/40 px-3 text-sm text-white outline-none transition focus:border-[#3B82F6]/60 dark:[color-scheme:dark]"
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
                  ? "bg-[#2563EB] text-white hover:bg-[#1D4ED8]"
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
