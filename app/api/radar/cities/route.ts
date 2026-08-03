import { NextRequest, NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { normalizeSearchText } from "@/lib/text";

const IBGE_CACHE_TTL_MS = 1000 * 60 * 60 * 24; // 24 hours
const citySearchCache = new Map<string, { results: CitySearchResult[]; expiresAt: number }>();

type CitySearchResult = {
  id: number;
  nome: string;
  uf: string;
};

type IbgeMunicipio = {
  id: number;
  nome: string;
  microrregiao?: {
    mesorregiao?: {
      UF?: {
        sigla: string;
      };
    };
  };
};

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);

    const query = request.nextUrl.searchParams.get("q") ?? "";
    const ufFilter = request.nextUrl.searchParams.get("uf") ?? "";

    if (query.trim().length < 2) {
      return NextResponse.json({ cities: [] });
    }

    const normalizedQuery = normalizeSearchText(query);
    const cacheKey = `${normalizedQuery}|${ufFilter}`;
    
    const cached = citySearchCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return NextResponse.json({ cities: cached.results });
    }

    // Fetch cities from IBGE API
    const statesUrl = ufFilter 
      ? `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${ufFilter.toUpperCase()}/municipios`
      : "https://servicodados.ibge.gov.br/api/v1/localidades/municipios";

    const response = await fetch(statesUrl, {
      method: "GET",
      cache: "no-store",
      signal: AbortSignal.timeout(10_000)
    });

    if (!response.ok) {
      return NextResponse.json({ cities: [] });
    }

    const data = (await response.json()) as IbgeMunicipio[];

    // Filter cities that match the query
    const matchingCities = data
      .filter((city) => {
        const normalizedCity = normalizeSearchText(city.nome);
        return normalizedCity.includes(normalizedQuery);
      })
      .map((city) => ({
        id: city.id,
        nome: city.nome,
        uf: city.microrregiao?.mesorregiao?.UF?.sigla ?? ""
      }))
      .slice(0, 10); // Limit to 10 results

    // Cache results
    citySearchCache.set(cacheKey, {
      results: matchingCities,
      expiresAt: Date.now() + IBGE_CACHE_TTL_MS
    });

    return NextResponse.json({ cities: matchingCities });
  } catch (error) {
    console.error("City search error:", error);
    return NextResponse.json({ cities: [] });
  }
}
