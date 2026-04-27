import { NextResponse } from "next/server";

import { normalizeGeoText } from "@/lib/brazil-geo";
import { handleApiRouteError } from "@/server/http/api-response";

type IbgeCity = {
  nome?: string;
};

const cacheTtlMs = 1000 * 60 * 60 * 24;
const cityCache = new Map<string, { expiresAt: number; cities: string[] }>();

async function loadCitiesByUf(uf: string) {
  const normalizedUf = uf.trim().toUpperCase();
  const cached = cityCache.get(normalizedUf);

  if (cached && cached.expiresAt > Date.now()) {
    return cached.cities;
  }

  const response = await fetch(
    `https://servicodados.ibge.gov.br/api/v1/localidades/estados/${normalizedUf}/municipios`,
    {
      method: "GET",
      next: {
        revalidate: 60 * 60 * 24 * 30
      }
    }
  );

  if (!response.ok) {
    throw new Error(`IBGE city lookup failed with status ${response.status}`);
  }

  const data = (await response.json()) as IbgeCity[];
  const cities = data
    .map((item) => item.nome?.trim() ?? "")
    .filter(Boolean)
    .sort((left, right) => left.localeCompare(right, "pt-BR"));

  cityCache.set(normalizedUf, {
    cities,
    expiresAt: Date.now() + cacheTtlMs
  });

  return cities;
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const uf = (searchParams.get("uf") ?? "").trim().toUpperCase();
    const query = (searchParams.get("q") ?? "").trim();

    if (!/^[A-Z]{2}$/.test(uf)) {
      return NextResponse.json(
        {
          cities: []
        },
        {
          status: 400
        }
      );
    }

    const cities = await loadCitiesByUf(uf);
    const normalizedQuery = normalizeGeoText(query);
    const filtered =
      normalizedQuery.length > 0
        ? cities.filter((city) => normalizeGeoText(city).includes(normalizedQuery))
        : cities;

    return NextResponse.json(
      {
        cities: filtered,
        total: filtered.length
      },
      {
        headers: {
          "Cache-Control": "public, max-age=86400, stale-while-revalidate=604800"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/locations/cities",
      fallbackMessage: "Falha ao carregar cidades."
    });
  }
}
