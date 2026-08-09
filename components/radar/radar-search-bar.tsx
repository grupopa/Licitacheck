"use client";

import { useCallback, useRef, useState, useEffect, useMemo } from "react";
import { Clock, Loader2, Search, X, MapPin } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CatalogSuggestion } from "./radar-types";
import { detectCityQuery, type CityDetectionResult } from "@/lib/radar/city-detection";

type CitySuggestion = {
  id: number;
  nome: string;
  uf: string;
};

type RadarSearchBarProps = {
  query: string;
  onQueryChange: (value: string) => void;
  onSubmit: () => void;
  isPending: boolean;
  recentSearches: string[];
  catalogTerm: string;
  onCatalogTermChange: (term: string) => void;
  catalogSuggestions: CatalogSuggestion[];
  isLoadingCatalog: boolean;
  catalogError: string | null;
  selectedCatalog: CatalogSuggestion | null;
  onSelectCatalog: (suggestion: CatalogSuggestion) => void;
  onClearCatalog: () => void;
  onCitySelect?: (city: string, uf: string) => void;
  placeholder?: string;
  className?: string;
};

export function RadarSearchBar({
  query,
  onQueryChange,
  onSubmit,
  isPending,
  recentSearches,
  catalogTerm,
  onCatalogTermChange,
  catalogSuggestions,
  isLoadingCatalog,
  catalogError,
  selectedCatalog,
  onSelectCatalog,
  onClearCatalog,
  onCitySelect,
  placeholder = "Digite produto, servico, orgao ou palavra-chave (CATMAT/CATSER ao digitar codigos)",
  className,
}: RadarSearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [showRecentSearches, setShowRecentSearches] = useState(false);
  const [showCatalogDropdown, setShowCatalogDropdown] = useState(false);
  const [cityDetection, setCityDetection] = useState<CityDetectionResult | null>(null);
  const [citySuggestions, setCitySuggestions] = useState<CitySuggestion[]>([]);
  const [isLoadingCities, setIsLoadingCities] = useState(false);
  const [showCitySuggestions, setShowCitySuggestions] = useState(false);

  const fetchCitySuggestions = useCallback(async (cityName: string, uf?: string | null) => {
    setIsLoadingCities(true);
    try {
      const params = new URLSearchParams({ q: cityName });
      if (uf) params.set("uf", uf);
      
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 10000);
      
      const response = await fetch(`/api/radar/cities?${params.toString()}`, {
        credentials: "include",
        signal: controller.signal
      });
      clearTimeout(timeout);
      
      if (response.ok) {
        const data = await response.json();
        setCitySuggestions(data.cities || []);
        setShowCitySuggestions(data.cities?.length > 0);
      }
    } catch {
      setCitySuggestions([]);
    } finally {
      setIsLoadingCities(false);
    }
  }, []);

  // Detect city in query with debounce
  useEffect(() => {
    const timer = setTimeout(() => {
      if (query.trim().length >= 3) {
        const detection = detectCityQuery(query);
        setCityDetection(detection);
        
        // If likely a city, fetch suggestions
        if (detection.isLikelyCity && detection.detectedCity) {
          fetchCitySuggestions(detection.detectedCity, detection.detectedUf);
        } else {
          setCitySuggestions([]);
          setShowCitySuggestions(false);
        }
      } else {
        setCityDetection(null);
        setCitySuggestions([]);
        setShowCitySuggestions(false);
      }
    }, 300);

    return () => clearTimeout(timer);
  }, [query]);



  const handleInputChange = useCallback(
    (value: string) => {
      onQueryChange(value);
      // Only trigger catalog search when user explicitly requests CATMAT/CATSER
      // by typing a code pattern (e.g., "12345" or "1234-5")
      const isCodePattern = /^\d{4,}(-\d{1,})?$/.test(value.trim());
      if (isCodePattern && value.trim().length >= 4) {
        onCatalogTermChange(value);
        setShowCatalogDropdown(true);
      } else {
        setShowCatalogDropdown(false);
      }
    },
    [onQueryChange, onCatalogTermChange]
  );

  const handleSubmit = useCallback(() => {
    setShowRecentSearches(false);
    setShowCatalogDropdown(false);
    setShowCitySuggestions(false);
    onSubmit();
  }, [onSubmit]);

  const handleSelectCatalog = useCallback(
    (suggestion: CatalogSuggestion) => {
      onSelectCatalog(suggestion);
      setShowCatalogDropdown(false);
    },
    [onSelectCatalog]
  );

  const handleSelectCity = useCallback(
    (city: CitySuggestion) => {
      if (onCitySelect) {
        onCitySelect(city.nome, city.uf);
      }
      setShowCitySuggestions(false);
      // Keep the query as is, the parent component will handle the filter
    },
    [onCitySelect]
  );

  const handleKeyDown = useCallback(
    (event: React.KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Enter") {
        event.preventDefault();
        handleSubmit();
      }
      if (event.key === "Escape") {
        setShowRecentSearches(false);
        setShowCatalogDropdown(false);
        setShowCitySuggestions(false);
      }
    },
    [handleSubmit]
  );

  return (
    <div className={cn("relative", className)}>
      <div className="relative">
        <Search className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label="Buscar oportunidades"
          data-radar-search-input
          className={cn(
            "h-14 rounded-2xl border border-border bg-background pl-12 pr-14 text-base text-foreground placeholder:text-muted-foreground shadow-sm transition-all duration-200 focus:border-blue-400 focus:ring-2 focus:ring-blue-100",
            (showCatalogDropdown || selectedCatalog) && "border-blue-400 ring-2 ring-blue-100"
          )}
          placeholder={placeholder}
          ref={inputRef}
          value={query}
          onChange={(event) => handleInputChange(event.target.value)}
          onFocus={() => {
            if (recentSearches.length > 0) setShowRecentSearches(true);
          }}
          onBlur={() => {
            setTimeout(() => {
              setShowRecentSearches(false);
              setShowCatalogDropdown(false);
              setShowCitySuggestions(false);
            }, 200);
          }}
          onKeyDown={handleKeyDown}
        />
        {showCatalogDropdown && !selectedCatalog && (
          <div className="absolute right-14 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
            <span className="text-xs font-semibold text-blue-600">CATMAT</span>
          </div>
        )}
        <button
          type="button"
          aria-label="Buscar"
          className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl p-2 bg-primary text-white disabled:cursor-not-allowed disabled:opacity-60"
          disabled={isPending}
          onClick={handleSubmit}
        >
          {isPending ? (
            <Loader2 className="h-5 w-5 animate-spin" />
          ) : (
            <Search className="h-5 w-5" />
          )}
        </button>
      </div>

      {/* City detection hint */}
      {cityDetection?.isLikelyCity && !showCitySuggestions && citySuggestions.length === 0 && (
        <div className="mt-2 flex items-center gap-2 px-1">
          <MapPin className="h-3.5 w-3.5 text-blue-500" />
          <span className="text-xs text-blue-600">
            Parece uma cidade. Clique em Buscar para filtrar por localidade.
          </span>
        </div>
      )}

      {/* City suggestions dropdown */}
      {showCitySuggestions && citySuggestions.length > 0 && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-border bg-background shadow-xl">
          <p className="px-4 pt-3 pb-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            <MapPin className="inline h-3 w-3 mr-1" />
            Cidades encontradas
          </p>
          <div className="max-h-72 overflow-y-auto p-2">
            {citySuggestions.map((city) => (
              <button
                key={`${city.id}`}
                type="button"
                className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-muted"
                onMouseDown={(event) => {
                  event.preventDefault();
                  handleSelectCity(city);
                }}
              >
                <span className="mt-0.5 shrink-0 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
                  {city.uf}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-sm text-foreground">
                    {city.nome}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Clique para filtrar licitações desta cidade
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {showRecentSearches && recentSearches.length > 0 && !query && !selectedCatalog && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-border bg-background shadow-xl">
          <p className="px-4 pt-3 pb-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Buscas recentes
          </p>
          {recentSearches.map((s) => (
            <button
              key={s}
              type="button"
              className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-muted-foreground transition hover:bg-muted"
              onMouseDown={() => {
                onQueryChange(s);
                setShowRecentSearches(false);
              }}
            >
              <Clock className="h-4 w-4 shrink-0 text-muted-foreground" />
              {s}
            </button>
          ))}
        </div>
      )}

      {selectedCatalog && (
        <div className="mt-2 flex items-center gap-2">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-200 bg-blue-50 px-3 py-1.5 text-xs font-semibold text-blue-700">
            <Search className="h-3 w-3" />
            {selectedCatalog.type} {selectedCatalog.code}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {selectedCatalog.description}
          </span>
          <button
            type="button"
            onClick={onClearCatalog}
            className="shrink-0 rounded-full p-1 text-muted-foreground transition hover:bg-muted hover:text-foreground"
            aria-label="Remover filtro CATMAT/CATSER"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showCatalogDropdown && catalogSuggestions.length > 0 && !selectedCatalog && (
        <div className="absolute left-0 right-0 top-full z-50 mt-2 overflow-hidden rounded-2xl border border-border bg-background shadow-xl">
          <p className="px-4 pt-3 pb-1.5 text-xs font-semibold uppercase tracking-widest text-muted-foreground">
            Sugestoes de catalogo relacionadas
          </p>
          <div className="max-h-72 overflow-y-auto p-2">
            {catalogSuggestions.map((suggestion) => (
              <button
                key={`${suggestion.type}-${suggestion.code}`}
                type="button"
                className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-muted"
                onMouseDown={(event) => {
                  event.preventDefault();
                  handleSelectCatalog(suggestion);
                }}
              >
                <span className="mt-0.5 shrink-0 rounded-md border border-blue-200 bg-blue-50 px-2 py-0.5 text-xs font-bold text-blue-700">
                  {suggestion.type}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-sm text-foreground">
                    {suggestion.description}
                  </span>
                  <span className="mt-0.5 block text-xs text-muted-foreground">
                    Codigo: {suggestion.code}
                    {(suggestion.groupName ?? suggestion.className) &&
                      ` · ${suggestion.groupName ?? suggestion.className}`}
                  </span>
                </div>
              </button>
            ))}
          </div>
        </div>
      )}

      {isLoadingCatalog && query.trim().length >= 2 && !selectedCatalog && (
        <div className="flex items-center gap-2 mt-2 px-1">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-muted-foreground" />
          <span className="text-xs text-muted-foreground">Buscando sugestoes no catalogo...</span>
        </div>
      )}

      {isLoadingCities && (
        <div className="flex items-center gap-2 mt-2 px-1">
          <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-500" />
          <span className="text-xs text-blue-600">Buscando cidades...</span>
        </div>
      )}

      {catalogError && (
        <p className="mt-1 px-1 text-xs text-amber-600">{catalogError}</p>
      )}
    </div>
  );
}
