"use client";

import { useRef, useState } from "react";

import type { CatalogSuggestion } from "./radar-types";

type CatalogSearchResponse = {
  query?: string;
  suggestions?: CatalogSuggestion[];
};

export function useRadarCatalog() {
  const [catalogTerm, setCatalogTerm] = useState("");
  const [catalogSuggestions, setCatalogSuggestions] = useState<CatalogSuggestion[]>([]);
  const [isLoadingCatalog, setIsLoadingCatalog] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [selectedCatalog, setSelectedCatalog] = useState<CatalogSuggestion | null>(null);

  const pendingControllerRef = useRef<AbortController | null>(null);

  async function fetchCatalogSuggestions(term: string) {
    setCatalogTerm(term);

    const trimmed = term.trim();
    if (trimmed.length < 2) {
      setCatalogSuggestions([]);
      setCatalogError(null);
      pendingControllerRef.current?.abort();
      return;
    }

    pendingControllerRef.current?.abort();
    const controller = new AbortController();
    pendingControllerRef.current = controller;

    setIsLoadingCatalog(true);
    setCatalogError(null);

    try {
      const url = `/api/catalogo/search?q=${encodeURIComponent(trimmed)}&limit=8`;
      const response = await fetch(url, { signal: controller.signal });

      if (!response.ok) {
        throw new Error(`HTTP ${response.status}`);
      }

      const payload = (await response.json()) as CatalogSearchResponse;
      if (!controller.signal.aborted) {
        setCatalogSuggestions(Array.isArray(payload.suggestions) ? payload.suggestions : []);
      }
    } catch (error: unknown) {
      if (error instanceof DOMException && error.name === "AbortError") {
        return;
      }
      if (!controller.signal.aborted) {
        setCatalogError("Erro ao buscar sugestoes do catalogo.");
        setCatalogSuggestions([]);
      }
    } finally {
      if (!controller.signal.aborted) {
        setIsLoadingCatalog(false);
      }
    }
  }

  function selectCatalogSuggestion(suggestion: CatalogSuggestion) {
    setSelectedCatalog(suggestion);
    setCatalogSuggestions([]);
    setCatalogError(null);
    setCatalogTerm("");
  }

  function clearSelectedCatalog() {
    setSelectedCatalog(null);
    setCatalogSuggestions([]);
    setCatalogError(null);
    setCatalogTerm("");
  }

  return {
    catalogTerm,
    catalogSuggestions,
    isLoadingCatalog,
    catalogError,
    selectedCatalog,
    fetchCatalogSuggestions,
    selectCatalogSuggestion,
    clearSelectedCatalog,
  };
}
