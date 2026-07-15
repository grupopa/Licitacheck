"use client";

import { useEffect, useState } from "react";

const CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutos

interface CachedOrganScore {
  data: OrganScoreData | null;
  fetchedAt: number;
  loading: boolean;
  error: string | null;
}

interface OrganScoreData {
  overall: number;
  tone: "green" | "yellow" | "red" | "gray";
  rationale: string;
}

// Global cache keyed by uf + cnpj prefix
const globalCache = new Map<string, CachedOrganScore>();

function getCacheKey(uf: string, cnpj?: string | null, municipio?: string | null): string {
  const base = uf.toUpperCase();
  if (cnpj) {
    const prefix = cnpj.replace(/\D/g, "").slice(0, 8);
    return `${base}_${prefix}`;
  }
  if (municipio) {
    return `${base}_${municipio.toLowerCase().trim()}`;
  }
  return `${base}`;
}

function getFromCache(key: string): CachedOrganScore | null {
  const cached = globalCache.get(key);
  if (!cached) return null;
  if (Date.now() - cached.fetchedAt > CACHE_TTL_MS) {
    globalCache.delete(key);
    return null;
  }
  return cached;
}

function setCache(key: string, data: CachedOrganScore): void {
  globalCache.set(key, data);
}

export function useOrganScoreMini(uf: string, cnpj?: string | null, municipio?: string | null) {
  const cacheKey = getCacheKey(uf, cnpj);

  const [state, setState] = useState<CachedOrganScore>(() => {
    const cached = getFromCache(cacheKey);
    return cached ?? { data: null, fetchedAt: 0, loading: !cached, error: null };
  });

  useEffect(() => {
    const cached = getFromCache(cacheKey);
    if (cached) {
      setState(cached);
      return;
    }

    // Initial load
    setState({ data: null, fetchedAt: 0, loading: true, error: null });
    setCache(cacheKey, { data: null, fetchedAt: 0, loading: true, error: null });

    const params = new URLSearchParams({ uf: uf.toUpperCase() });
    if (cnpj) params.set("cnpj", cnpj.replace(/\D/g, ""));
    if (municipio) params.set("municipio", municipio);

    fetch(`/api/radar/organ-consolidated-score?${params.toString()}`, {
      credentials: "include",
    })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((data: OrganScoreData) => {
        const newState: CachedOrganScore = { data, fetchedAt: Date.now(), loading: false, error: null };
        setState(newState);
        setCache(cacheKey, newState);
      })
      .catch((err) => {
        const newState: CachedOrganScore = { data: null, fetchedAt: Date.now(), loading: false, error: err instanceof Error ? err.message : "Erro" };
        setState(newState);
        setCache(cacheKey, newState);
      });
  }, [cacheKey, uf, cnpj, municipio]);

  return state;
}
