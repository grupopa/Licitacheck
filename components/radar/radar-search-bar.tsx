"use client";

import { useCallback, useRef, useState, useTransition } from "react";
import { Clock, Loader2, Search, X } from "lucide-react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import type { CatalogSuggestion } from "./radar-types";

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
  placeholder = "Digite produto, servico, orgao ou palavra-chave (CATMAT/CATSER ao digitar códigos)",
  className,
}: RadarSearchBarProps) {
  const inputRef = useRef<HTMLInputElement>(null);
  const [showRecentSearches, setShowRecentSearches] = useState(false);
  const [showCatalogDropdown, setShowCatalogDropdown] = useState(false);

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
    onSubmit();
  }, [onSubmit]);

  const handleSelectCatalog = useCallback(
    (suggestion: CatalogSuggestion) => {
      onSelectCatalog(suggestion);
      setShowCatalogDropdown(false);
    },
    [onSelectCatalog]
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
            "h-14 rounded-2xl border border-white/10 bg-card/[0.07] pl-12 pr-14 text-base text-foreground placeholder:text-muted-foreground transition-colors",
            (showCatalogDropdown || selectedCatalog) && "border-blue-500/60 bg-card/[0.10]"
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
            }, 200);
          }}
          onKeyDown={handleKeyDown}
        />
        {showCatalogDropdown && !selectedCatalog && (
          <div className="absolute right-14 top-1/2 flex h-5 w-5 -translate-y-1/2 items-center justify-center">
            <span className="text-[10px] font-semibold text-blue-500">CATMAT</span>
          </div>
        )}
        <button
          type="button"
          aria-label="Buscar"
          className="absolute right-2 top-1/2 flex h-10 w-10 -translate-y-1/2 items-center justify-center rounded-xl bg-blue-600 text-foreground transition hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-60"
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

      {showRecentSearches && recentSearches.length > 0 && !query && !selectedCatalog && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-2xl border border-white/15 bg-[#0B1728] shadow-xl">
          <p className="px-4 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Buscas recentes
          </p>
          {recentSearches.map((s) => (
            <button
              key={s}
              type="button"
              className="flex w-full items-center gap-2.5 px-4 py-2.5 text-sm text-muted-foreground transition hover:bg-card/10"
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
          <span className="inline-flex items-center gap-1.5 rounded-full border border-blue-300 bg-blue-100 px-3 py-1.5 text-xs font-semibold text-blue-900 dark:border-blue-400/40 dark:bg-blue-400/10 dark:text-blue-200">
            <Search className="h-3 w-3" />
            {selectedCatalog.type} {selectedCatalog.code}
          </span>
          <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">
            {selectedCatalog.description}
          </span>
          <button
            type="button"
            onClick={onClearCatalog}
            className="shrink-0 rounded-full p-1 text-muted-foreground transition hover:bg-card/10 hover:text-foreground"
            aria-label="Remover filtro CATMAT/CATSER"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      )}

      {showCatalogDropdown && catalogSuggestions.length > 0 && !selectedCatalog && (
        <div className="absolute left-0 right-0 top-full z-50 mt-1 overflow-hidden rounded-2xl border border-white/15 bg-[#0B1728] shadow-xl">
          <p className="px-4 pt-3 pb-1.5 text-[10px] font-semibold uppercase tracking-widest text-muted-foreground">
            Sugestoes de catalogo relacionadas
          </p>
          <div className="max-h-72 overflow-y-auto p-2">
            {catalogSuggestions.map((suggestion) => (
              <button
                key={`${suggestion.type}-${suggestion.code}`}
                type="button"
                className="flex w-full items-start gap-3 rounded-xl px-3 py-2.5 text-left transition hover:bg-card/10"
                onMouseDown={(event) => {
                  event.preventDefault();
                  handleSelectCatalog(suggestion);
                }}
              >
                <span className="mt-0.5 shrink-0 rounded-md border border-blue-300 bg-blue-100 px-2 py-0.5 text-[11px] font-bold text-blue-900 dark:border-blue-400/30 dark:bg-blue-400/10 dark:text-blue-200">
                  {suggestion.type}
                </span>
                <div className="min-w-0 flex-1">
                  <span className="block text-sm text-muted-foreground">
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

      {catalogError && (
        <p className="mt-1 px-1 text-xs text-amber-400">{catalogError}</p>
      )}
    </div>
  );
}
