import { NextResponse } from "next/server";

import { radarPreferencesSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { resolveSegmentsFromCnaes } from "@/server/services/account/cnae-segment-catalog";

function unique(values: string[]) {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const value of values) {
    const key = value.trim().toLowerCase();
    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    output.push(value.trim());
  }

  return output;
}

const RADAR_DEFAULT_DAYS_BACK = 30;

export async function GET(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);

    const [preference, businessProfile] = await Promise.all([
      prisma.radarPreference.findUnique({
        where: {
          userId: user.id
        }
      }),
      prisma.userBusinessProfile.findUnique({
        where: {
          userId: user.id
        },
        select: {
          cnpj: true,
          additionalCnpjs: true,
          companyName: true,
          tradeName: true,
          primaryCnaeCode: true,
          primaryCnaeDescription: true,
          secondaryCnaeCodes: true,
          secondaryCnaeDescriptions: true,
          keywordHints: true,
          areasOfExpertise: true,
          averageTicketValueCents: true,
          avoidedKeywords: true,
          lastCnpjSyncAt: true
        }
      })
    ]);

    return NextResponse.json(
      {
        preferences: {
          keywords: preference?.keywords ?? "",
          cnaeSegments: preference?.cnaeSegments ?? [],
          ufs: preference?.ufs ?? [],
          modalities: preference?.modalities ?? [],
          city: preference?.city ?? "",
          daysBack: preference?.daysBack ?? RADAR_DEFAULT_DAYS_BACK
        },
        businessProfile: businessProfile
          ? {
              cnpj: businessProfile.cnpj,
              additionalCnpjs: businessProfile.additionalCnpjs,
              companyName: businessProfile.companyName,
              tradeName: businessProfile.tradeName,
              primaryCnaeCode: businessProfile.primaryCnaeCode,
              primaryCnaeDescription: businessProfile.primaryCnaeDescription,
              secondaryCnaeCodes: businessProfile.secondaryCnaeCodes,
              secondaryCnaeDescriptions: businessProfile.secondaryCnaeDescriptions,
              keywordHints: businessProfile.keywordHints,
              areasOfExpertise: businessProfile.areasOfExpertise,
              cnaeSegments: resolveSegmentsFromCnaes([
                businessProfile.primaryCnaeCode,
                ...businessProfile.secondaryCnaeCodes
              ]),
              averageTicketValueCents: businessProfile.averageTicketValueCents,
              avoidedKeywords: businessProfile.avoidedKeywords,
              lastCnpjSyncAt: businessProfile.lastCnpjSyncAt
                ? businessProfile.lastCnpjSyncAt.toISOString()
                : null
            }
          : null
      },
      {
        headers: {
          "Cache-Control": "private, max-age=30, stale-while-revalidate=120"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/radar/preferences",
      fallbackMessage: "Falha ao carregar preferencias do Radar."
    });
  }
}

export async function PUT(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const payload = radarPreferencesSchema.parse(await request.json());

    const normalizedUfs = unique(payload.ufs.map((uf) => uf.toUpperCase())).slice(0, 27);
    const normalizedModalities = unique(payload.modalities).slice(0, 20);
    const keywords = payload.keywords?.trim() || null;
    const city = payload.city?.trim() || null;

    const preference = await prisma.radarPreference.upsert({
      where: {
        userId: user.id
      },
      update: {
        keywords,
        ufs: normalizedUfs,
        modalities: normalizedModalities,
        city,
        daysBack: payload.daysBack
      },
      create: {
        userId: user.id,
        keywords,
        ufs: normalizedUfs,
        modalities: normalizedModalities,
        city,
        daysBack: payload.daysBack
      }
    });

    return NextResponse.json(
      {
        ok: true,
        preferences: {
          keywords: preference.keywords ?? "",
          ufs: preference.ufs,
          modalities: preference.modalities,
          city: preference.city ?? "",
          daysBack: preference.daysBack
        }
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "PUT /api/radar/preferences",
      fallbackMessage: "Falha ao salvar preferencias do Radar."
    });
  }
}
