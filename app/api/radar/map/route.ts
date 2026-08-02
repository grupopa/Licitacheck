import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";

import { BRAZIL_STATES, normalizeGeoText } from "@/lib/brazil-geo";
import {
  BRAZIL_STATE_CENTERS,
  haversineDistanceKm,
  projectBrazilPoint
} from "@/lib/brazil-state-centers";
import { resolveMunicipalityCoordinates } from "@/lib/municipality-coordinates";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createRequestCacheKey,
  createRouteMemoryCache,
  getSharedRouteCache,
  setSharedRouteCache
} from "@/server/http/route-cache";
import { createRouteTimer, logSlowApiRoute } from "@/server/http/timing";

const querySchema = z.object({
  query: z.string().trim().max(140).optional(),
  uf: z
    .string()
    .trim()
    .toUpperCase()
    .regex(/^[A-Z]{2}$/)
    .optional(),
  city: z.string().trim().max(120).optional(),
  daysBack: z.coerce.number().int().min(1).max(3650).default(365),
  radiusKm: z.coerce.number().int().min(50).max(3000).default(600),
  limit: z.coerce.number().int().min(100).max(20000).default(5000),
  somenteAbertas: z.boolean().default(true)
});
const radarMapRouteCacheTtlMs = 1000 * 60 * 2;
const radarMapRouteCache = createRouteMemoryCache<ReturnType<typeof aggregateMapData>>({
  maxEntries: 80
});

type RadarMapIndexRow = {
  numeroControlePncp: string;
  uf: string | null;
  city: string | null;
  codigoIbge: string | null;
  agency: string | null;
  objetoCompra: string | null;
  valorTotalEstimado: number | null;
  dataAberturaProposta: Date | null;
  dataEncerramentoProposta: Date | null;
  dataPublicacaoPncp: Date | null;
};

type CityOpportunityPreview = {
  control: string;
  object: string | null;
  agency: string | null;
  openingDate: Date | null;
  closingDate: Date | null;
  estimatedValue: number | null;
};

type CityBucket = {
  key: string;
  uf: string;
  city: string;
  lat: number;
  lng: number;
  count: number;
  totalEstimatedValue: number;
  openSoon48h: number;
  highValueCount: number;
  nextDeadline: Date | null;
  sampleControl: string;
  sampleObject: string | null;
  sampleAgency: string | null;
  agencies: Record<string, number>;
  opportunities: CityOpportunityPreview[];
  seenControls: Set<string>;
};

type MapReferencePoint = {
  lat: number;
  lng: number;
  uf: string | null;
  city: string | null;
};

function parseBooleanQuery(value: string | null) {
  if (value == null) {
    return undefined;
  }

  const normalized = value.trim().toLowerCase();
  if (["0", "false", "nao", "não", "off", "no"].includes(normalized)) {
    return false;
  }

  if (["1", "true", "sim", "on", "yes"].includes(normalized)) {
    return true;
  }

  return undefined;
}

function normalizeText(value: string | null | undefined) {
  if (!value) {
    return "";
  }

  return normalizeGeoText(value);
}

function deterministicOffset(seed: string) {
  let hash = 2166136261;

  for (let index = 0; index < seed.length; index += 1) {
    hash ^= seed.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }

  const normalized = (hash >>> 0) / 0xffffffff;
  return normalized - 0.5;
}

function resolveStateSpread(uf: string) {
  const largeStates = new Set(["AM", "PA", "MT", "MS", "MG", "BA", "MA"]);
  const compactStates = new Set(["DF", "RJ", "ES", "SE", "AL", "PB", "RN", "SC"]);

  if (largeStates.has(uf)) {
    return {
      lat: 3.8,
      lng: 4.8
    };
  }

  if (compactStates.has(uf)) {
    return {
      lat: 1.3,
      lng: 1.6
    };
  }

  return {
    lat: 2.2,
    lng: 2.8
  };
}

function resolvePointForCity(uf: string, city: string) {
  const stateCenter = BRAZIL_STATE_CENTERS[uf];
  if (!stateCenter) {
    return null;
  }

  const seed = `${uf}-${normalizeText(city)}`;
  const spread = resolveStateSpread(uf);
  const angle = (deterministicOffset(`${seed}-angle`) + 0.5) * Math.PI * 2;
  const radiusFactor = Math.sqrt(deterministicOffset(`${seed}-radius`) + 0.5);
  const latOffset = Math.sin(angle) * spread.lat * radiusFactor;
  const lngOffset = Math.cos(angle) * spread.lng * radiusFactor;

  return {
    lat: Number((stateCenter.lat + latOffset).toFixed(5)),
    lng: Number((stateCenter.lng + lngOffset).toFixed(5))
  };
}

function calculateDistanceToStateReference(
  uf: string,
  referencePoint: MapReferencePoint | null
) {
  if (!referencePoint) {
    return null;
  }

  const statePoint = BRAZIL_STATE_CENTERS[uf];

  if (!statePoint) {
    return null;
  }

  return haversineDistanceKm(referencePoint, statePoint);
}

function resolveMapReferencePoint(input: z.infer<typeof querySchema>): MapReferencePoint | null {
  const referenceUf = input.uf ?? null;
  if (!referenceUf) {
    return null;
  }

  const city = input.city?.trim() || null;
  const cityPoint = city
    ? resolveMunicipalityCoordinates({
        uf: referenceUf,
        city,
        codigoIbge: null
      })
    : null;
  const statePoint = BRAZIL_STATE_CENTERS[referenceUf] ?? null;
  const point = cityPoint ?? statePoint;
  if (!point) {
    return null;
  }

  return {
    lat: point.lat,
    lng: point.lng,
    uf: referenceUf,
    city
  };
}

function resolveScopedUfs(input: z.infer<typeof querySchema>) {
  if (!input.uf) {
    return null;
  }

  const referencePoint = resolveMapReferencePoint(input);
  if (!referencePoint) {
    return [input.uf];
  }

  const stateScopeBufferKm = input.city ? 450 : 0;
  const scoped = BRAZIL_STATES.map((state) => state.uf).filter((uf) => {
    const currentPoint = BRAZIL_STATE_CENTERS[uf];
    if (!currentPoint) {
      return false;
    }

    return haversineDistanceKm(referencePoint, currentPoint) <= input.radiusKm + stateScopeBufferKm;
  });

  if (!scoped.includes(input.uf)) {
    scoped.push(input.uf);
  }

  return scoped;
}

function buildRadarMapWhere(input: z.infer<typeof querySchema>) {
  const now = new Date();
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - input.daysBack);

  const whereClauses: Prisma.RadarOpportunityIndexWhereInput[] = [
    {
      dataPublicacaoPncp: {
        gte: startDate
      }
    },
    {
      uf: {
        not: null
      }
    }
  ];

  const scopedUfs = resolveScopedUfs(input);
  if (scopedUfs && scopedUfs.length > 0) {
    whereClauses.push({
      uf: {
        in: scopedUfs
      }
    });
  }

  if (input.city && !input.uf) {
    whereClauses.push({
      cityNormalized: {
        contains: normalizeText(input.city)
      }
    });
  }

  if (input.query) {
    const normalizedQuery = normalizeText(input.query);
    whereClauses.push({
      OR: [
        {
          queryTextNormalized: {
            contains: normalizedQuery
          }
        },
        {
          agencyNormalized: {
            contains: normalizedQuery
          }
        },
        {
          cityNormalized: {
            contains: normalizedQuery
          }
        },
        {
          modalidadeNormalized: {
            contains: normalizedQuery
          }
        }
      ]
    });
  }

  if (input.somenteAbertas) {
    whereClauses.push({
      OR: [
        {
          dataEncerramentoProposta: {
            gte: now
          }
        },
        {
          dataAberturaProposta: {
            gte: now
          }
        }
      ]
    });
  }

  return {
    AND: whereClauses
  } satisfies Prisma.RadarOpportunityIndexWhereInput;
}

function aggregateMapData(
  rows: RadarMapIndexRow[],
  input: z.infer<typeof querySchema>,
  totalAvailable: number
) {
  const referenceUf = input.uf ?? null;
  const referencePoint = resolveMapReferencePoint(input);
  const cityBuckets = new Map<string, CityBucket>();
  const nowTimestamp = Date.now();
  const soonLimitTimestamp = nowTimestamp + 1000 * 60 * 60 * 48;

  let totalEstimatedValue = 0;
  let openSoon48h = 0;
  let totalCount = 0;

  for (const row of rows) {
    const uf = (row.uf ?? "").trim().toUpperCase();
    if (!/^[A-Z]{2}$/.test(uf)) {
      continue;
    }

    const city = (row.city ?? "").trim() || `Capital ${uf}`;
    const point =
      resolveMunicipalityCoordinates({
        uf,
        city,
        codigoIbge: row.codigoIbge
      }) ?? resolvePointForCity(uf, city);
    if (!point) {
      continue;
    }

    const distanceToReferenceKm = referencePoint
      ? haversineDistanceKm(referencePoint, point)
      : null;
    if (distanceToReferenceKm != null && distanceToReferenceKm > input.radiusKm) {
      continue;
    }

    const bucketKey = `${uf}:${normalizeText(city)}`;
    const existing = cityBuckets.get(bucketKey) ?? {
      key: bucketKey,
      uf,
      city,
      lat: point.lat,
      lng: point.lng,
      count: 0,
      totalEstimatedValue: 0,
      openSoon48h: 0,
      highValueCount: 0,
      nextDeadline: null,
      sampleControl: row.numeroControlePncp,
      sampleObject:
        typeof row.objetoCompra === "string" && row.objetoCompra.trim().length > 0
          ? row.objetoCompra.trim().slice(0, 240)
          : null,
      sampleAgency:
        typeof row.agency === "string" && row.agency.trim().length > 0 ? row.agency.trim() : null,
      agencies: {},
      opportunities: [],
      seenControls: new Set()
    };

    existing.count += 1;
    totalCount += 1;

    if (typeof row.valorTotalEstimado === "number" && Number.isFinite(row.valorTotalEstimado)) {
      existing.totalEstimatedValue += row.valorTotalEstimado;
      totalEstimatedValue += row.valorTotalEstimado;
      if (row.valorTotalEstimado >= 500_000) {
        existing.highValueCount += 1;
      }
    }

    const deadlineDate = row.dataEncerramentoProposta ?? row.dataAberturaProposta;
    const deadlineTimestamp = deadlineDate?.getTime() ?? null;
    if (deadlineTimestamp != null && deadlineTimestamp >= nowTimestamp) {
      if (deadlineTimestamp <= soonLimitTimestamp) {
        existing.openSoon48h += 1;
        openSoon48h += 1;
      }

      if (!existing.nextDeadline || deadlineTimestamp < existing.nextDeadline.getTime()) {
        existing.nextDeadline = deadlineDate;
      }
    }

    const agency = (row.agency ?? "").trim();
    if (agency.length > 0) {
      existing.agencies[agency] = (existing.agencies[agency] ?? 0) + 1;
      if (!existing.sampleAgency) {
        existing.sampleAgency = agency;
      }
    }

    if (!existing.sampleObject) {
      const objectSnippet =
        typeof row.objetoCompra === "string" ? row.objetoCompra.trim().slice(0, 240) : "";
      if (objectSnippet.length > 0) {
        existing.sampleObject = objectSnippet;
      }
    }

    if (!existing.seenControls.has(row.numeroControlePncp) && existing.opportunities.length < 6) {
      existing.seenControls.add(row.numeroControlePncp);
      existing.opportunities.push({
        control: row.numeroControlePncp,
        object:
          typeof row.objetoCompra === "string" && row.objetoCompra.trim().length > 0
            ? row.objetoCompra.trim()
            : null,
        agency: agency.length > 0 ? agency : null,
        openingDate: row.dataAberturaProposta ?? null,
        closingDate: row.dataEncerramentoProposta ?? null,
        estimatedValue:
          typeof row.valorTotalEstimado === "number" && Number.isFinite(row.valorTotalEstimado)
            ? Number(row.valorTotalEstimado.toFixed(2))
            : null
      });
    }

    cityBuckets.set(bucketKey, existing);
  }

  const stateBuckets = new Map<
    string,
    {
      uf: string;
      count: number;
      totalEstimatedValue: number;
      openSoon48h: number;
    }
  >();

  const cities = Array.from(cityBuckets.values())
    .map((city) => {
      const state = stateBuckets.get(city.uf) ?? {
        uf: city.uf,
        count: 0,
        totalEstimatedValue: 0,
        openSoon48h: 0
      };

      state.count += city.count;
      state.totalEstimatedValue += city.totalEstimatedValue;
      state.openSoon48h += city.openSoon48h;
      stateBuckets.set(city.uf, state);

      const topAgency = Object.entries(city.agencies).sort((left, right) => right[1] - left[1])[0]?.[0] ?? null;
      const projected = projectBrazilPoint({
        lat: city.lat,
        lng: city.lng
      });

      return {
        key: city.key,
        uf: city.uf,
        city: city.city,
        count: city.count,
        totalEstimatedValue: Number(city.totalEstimatedValue.toFixed(2)),
        openSoon48h: city.openSoon48h,
        highValueCount: city.highValueCount,
        topAgency,
        nextDeadline: city.nextDeadline ? city.nextDeadline.toISOString() : null,
        sampleControl: city.sampleControl,
        sampleObject: city.sampleObject,
        sampleAgency: city.sampleAgency,
        opportunities: city.opportunities.map((entry) => ({
          control: entry.control,
          object: entry.object,
          agency: entry.agency,
          openingDate: entry.openingDate ? entry.openingDate.toISOString() : null,
          closingDate: entry.closingDate ? entry.closingDate.toISOString() : null,
          estimatedValue: entry.estimatedValue
        })),
        lat: city.lat,
        lng: city.lng,
        x: projected.x,
        y: projected.y,
        distanceToReferenceKm: referencePoint
          ? haversineDistanceKm(referencePoint, {
              lat: city.lat,
              lng: city.lng
            })
          : null
      };
    })
    .sort((left, right) => right.count - left.count || right.totalEstimatedValue - left.totalEstimatedValue);

  const states = Array.from(stateBuckets.values())
    .map((state) => {
      const center = BRAZIL_STATE_CENTERS[state.uf];
      const stateName =
        BRAZIL_STATES.find((item) => item.uf === state.uf)?.name ?? state.uf;
      const projected = center ? projectBrazilPoint(center) : { x: 0, y: 0 };

      return {
        uf: state.uf,
        name: stateName,
        count: state.count,
        totalEstimatedValue: Number(state.totalEstimatedValue.toFixed(2)),
        openSoon48h: state.openSoon48h,
        lat: center?.lat ?? null,
        lng: center?.lng ?? null,
        x: projected.x,
        y: projected.y,
        distanceToReferenceKm: calculateDistanceToStateReference(state.uf, referencePoint)
      };
    })
    .sort((left, right) => right.count - left.count);

  return {
    generatedAt: new Date().toISOString(),
    summary: {
      totalOpportunities: referencePoint ? totalCount : totalAvailable,
      sampledOpportunities: totalCount,
      totalCities: cities.length,
      totalStates: states.length,
      openSoon48h,
      totalEstimatedValue: Number(totalEstimatedValue.toFixed(2)),
      radiusKm: input.radiusKm,
      referenceUf,
      referencePoint
    },
    states,
    cities,
    topCities: cities.slice(0, 15)
  };
}

export async function GET(request: Request) {
  const timer = createRouteTimer();
  try {
    const user = await requireCurrentUserForApi(request);
    timer.mark("auth");

    const { searchParams } = new URL(request.url);
    const parsed = querySchema.parse({
      query: searchParams.get("query") ?? undefined,
      uf: (searchParams.get("uf") ?? "").trim().toUpperCase() || undefined,
      city: searchParams.get("city") ?? undefined,
      daysBack: searchParams.get("daysBack") ?? undefined,
      radiusKm: searchParams.get("radiusKm") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      somenteAbertas: parseBooleanQuery(searchParams.get("somenteAbertas")) ?? true
    });
    timer.mark("parse");

    const routeCacheKey = createRequestCacheKey({
      scope: "radar-map",
      userId: user.id,
      url: request.url
    });
    const cachedResponse = await getSharedRouteCache({
      memoryCache: radarMapRouteCache,
      key: routeCacheKey
    });
    if (cachedResponse) {
      logSlowApiRoute("GET /api/radar/map", timer.startedAt, {
        cacheHit: true,
        cacheLayer: cachedResponse.layer,
        timing: timer.snapshot()
      });

      return NextResponse.json(cachedResponse.value, {
        headers: {
          "Cache-Control": "private, max-age=120, stale-while-revalidate=300",
          "X-LicitaCheck-Cache": cachedResponse.layer === "redis" ? "shared-hit" : "hit"
        }
      });
    }

    const where = buildRadarMapWhere(parsed);
    timer.mark("where");
    const [totalAvailable, rows] = await Promise.all([
      prisma.radarOpportunityIndex.count({
        where
      }),
      prisma.radarOpportunityIndex.findMany({
        where,
        select: {
          numeroControlePncp: true,
          uf: true,
          city: true,
          codigoIbge: true,
          agency: true,
          objetoCompra: true,
          valorTotalEstimado: true,
          dataAberturaProposta: true,
          dataEncerramentoProposta: true,
          dataPublicacaoPncp: true
        },
        orderBy: [
          {
            dataPublicacaoPncp: "desc"
          }
        ],
        take: parsed.limit
      })
    ]);
    timer.mark("db");
    const responsePayload = aggregateMapData(rows as RadarMapIndexRow[], parsed, totalAvailable);
    timer.mark("aggregate");
    void setSharedRouteCache({
      memoryCache: radarMapRouteCache,
      key: routeCacheKey,
      value: responsePayload,
      ttlMs: radarMapRouteCacheTtlMs
    });
    logSlowApiRoute("GET /api/radar/map", timer.startedAt, {
      cacheHit: false,
      rowCount: rows.length,
      totalAvailable,
      timing: timer.snapshot()
    });

    return NextResponse.json(responsePayload, {
      headers: {
        "Cache-Control": "private, max-age=120, stale-while-revalidate=300",
        "X-LicitaCheck-Cache": "miss"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/map",
      fallbackMessage: "Falha ao carregar o mapa de licitacoes."
    });
  }
}
