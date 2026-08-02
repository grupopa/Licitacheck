import type { Prisma } from "@prisma/client";
import { NextResponse } from "next/server";
import { z } from "zod";

import { normalizeGeoText } from "@/lib/brazil-geo";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  createRequestCacheKey,
  createRouteMemoryCache,
  getSharedRouteCache,
  setSharedRouteCache
} from "@/server/http/route-cache";
import { logSlowApiRoute } from "@/server/http/timing";

const querySchema = z.object({
  uf: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/),
  city: z.string().trim().min(1).max(120),
  daysBack: z.coerce.number().int().min(1).max(3650).default(365),
  limit: z.coerce.number().int().min(1).max(60).default(30),
  somenteAbertas: z.boolean().default(true)
});

const cityDetailCache = createRouteMemoryCache<unknown>({
  maxEntries: 300
});
const cityDetailCacheTtlMs = 1000 * 60 * 5;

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

function buildCityWhere(input: z.infer<typeof querySchema>) {
  const now = new Date();
  const startDate = new Date(now);
  startDate.setDate(startDate.getDate() - input.daysBack);

  const whereClauses: Prisma.RadarOpportunityIndexWhereInput[] = [
    {
      uf: input.uf
    },
    {
      cityNormalized: normalizeGeoText(input.city)
    },
    {
      dataPublicacaoPncp: {
        gte: startDate
      }
    }
  ];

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

export async function GET(request: Request) {
  const startedAt = Date.now();
  try {
    const user = await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const payload = querySchema.parse({
      uf: searchParams.get("uf") ?? "",
      city: searchParams.get("city") ?? "",
      daysBack: searchParams.get("daysBack") ?? undefined,
      limit: searchParams.get("limit") ?? undefined,
      somenteAbertas: parseBooleanQuery(searchParams.get("somenteAbertas")) ?? true
    });
    const routeCacheKey = createRequestCacheKey({
      scope: "radar-map-city",
      userId: user.id,
      url: request.url
    });
    const cachedResponse = await getSharedRouteCache({
      memoryCache: cityDetailCache,
      key: routeCacheKey
    });

    if (cachedResponse) {
      return NextResponse.json(cachedResponse.value, {
        headers: {
          "Cache-Control": "private, max-age=300, stale-while-revalidate=600",
          "X-LicitaCheck-Cache": cachedResponse.layer === "redis" ? "shared-hit" : "hit"
        }
      });
    }

    const where = buildCityWhere(payload);
    const [total, rows] = await Promise.all([
      prisma.radarOpportunityIndex.count({ where }),
      prisma.radarOpportunityIndex.findMany({
        where,
        orderBy: [
          {
            dataEncerramentoProposta: "asc"
          },
          {
            dataPublicacaoPncp: "desc"
          }
        ],
        take: payload.limit,
        select: {
          numeroControlePncp: true,
          agency: true,
          objetoCompra: true,
          valorTotalEstimado: true,
          dataAberturaProposta: true,
          dataEncerramentoProposta: true
        }
      })
    ]);
    const responsePayload = {
      total,
      opportunities: rows.map((row) => ({
        control: row.numeroControlePncp,
        object:
          typeof row.objetoCompra === "string" && row.objetoCompra.trim().length > 0
            ? row.objetoCompra.trim()
            : null,
        agency:
          typeof row.agency === "string" && row.agency.trim().length > 0
            ? row.agency.trim()
            : null,
        openingDate: row.dataAberturaProposta?.toISOString() ?? null,
        closingDate: row.dataEncerramentoProposta?.toISOString() ?? null,
        estimatedValue:
          typeof row.valorTotalEstimado === "number" && Number.isFinite(row.valorTotalEstimado)
            ? Number(row.valorTotalEstimado.toFixed(2))
            : null
      }))
    };

    void setSharedRouteCache({
      memoryCache: cityDetailCache,
      key: routeCacheKey,
      value: responsePayload,
      ttlMs: cityDetailCacheTtlMs
    });

    logSlowApiRoute("GET /api/radar/map/city", startedAt, {
      total,
      returned: rows.length
    });

    return NextResponse.json(responsePayload, {
      headers: {
        "Cache-Control": "private, max-age=300, stale-while-revalidate=600",
        "X-LicitaCheck-Cache": "miss"
      }
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/map/city",
      fallbackMessage: "Falha ao carregar licitacoes da cidade."
    });
  }
}
