/**
 * IBGE Provider — City code resolution via IBGE API.
 *
 * Extracted from radar-search-orchestrator.ts (Module 5).
 * Provides city IBGE code lookup for state/municipality combinations.
 */

import { normalizeSearchText } from "@/lib/text";

const IBGE_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours

type IbgeCityItem = {
  id?: number;
  nome?: string;
};

const cityCodeCache = new Map<string, { code: number | null; expiresAt: number }>();

/**
 * Resolve IBGE city code for a given state + city name combination.
 * Returns the IBGE municipality code or null if not found.
 */
export async function resolveCityIbgeCode(
  uf: string,
  cityName: string
): Promise<number | null> {
  const normalizedCity = normalizeSearchText(cityName);
  if (!normalizedCity) return null;

  const normalizedUf = uf.trim().toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalizedUf)) return null;

  const cacheKey = `${normalizedUf}|${normalizedCity}`;
  const cached = cityCodeCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.code;
  }

  try {
    const response = await fetch(
      `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${normalizedUf}/municipios`,
      { method: "GET", cache: "no-store", signal: AbortSignal.timeout(8_000) }
    );
    if (!response.ok) {
      cityCodeCache.set(cacheKey, { code: null, expiresAt: Date.now() + IBGE_CACHE_TTL_MS });
      return null;
    }
    const data = (await response.json()) as IbgeCityItem[];
    const exact = data.find(
      (city) => typeof city.id === "number" && city.nome && normalizeSearchText(city.nome) === normalizedCity
    );
    const partial = exact ? null : data.find(
      (city) => typeof city.id === "number" && city.nome && normalizeSearchText(city.nome).includes(normalizedCity)
    );
    const code = exact?.id ?? partial?.id ?? null;
    cityCodeCache.set(cacheKey, { code, expiresAt: Date.now() + IBGE_CACHE_TTL_MS });
    return code;
  } catch {
    return null;
  }
}
