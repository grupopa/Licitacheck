import { NextResponse } from "next/server";
import { z } from "zod";

import { isValidCnpj, normalizeCnpj } from "@/lib/cnpj";
import { getPlanLinkedCnpjLimit } from "@/lib/constants";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { syncUserBusinessProfile } from "@/server/services/account/user-business-profile-service";
import {
  buildRadarPreferencesFromBusinessProfile,
  saveRadarPreferencesForUser
} from "@/server/services/radar/radar-preference-personalization-service";
import { searchRadarOpportunities } from "@/server/services/radar/radar-opportunity-service";

const RADAR_DEFAULT_DAYS_BACK = 30;
// ponytail: hard-coded proximity radius for CNPJ-derived location filter.
// Bump to env var once we expose multi-radius to the user (e.g. 50/150/300 km).
const RADAR_PROXIMITY_KM = 150;

function normalizeMagicDaysBack(value: unknown) {
  if (value === "" || value == null) {
    return RADAR_DEFAULT_DAYS_BACK;
  }

  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return RADAR_DEFAULT_DAYS_BACK;
  }

  return Math.min(365, Math.max(1, Math.trunc(parsed)));
}

const magicPreferencesSchema = z.object({
  cnpj: z.preprocess(
    (value) => (value == null ? "" : String(value)),
    z.string().trim().max(32).optional().or(z.literal(""))
  ),
  apply: z.coerce.boolean().default(true),
  daysBack: z.preprocess(
    normalizeMagicDaysBack,
    z.number().int().min(1).max(365).default(RADAR_DEFAULT_DAYS_BACK)
  )
});

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const rawBody = (await request.json().catch(() => ({}))) as unknown;
    const parsedPayload = magicPreferencesSchema.safeParse(rawBody);

    if (!parsedPayload.success) {
      throw new AppError({
        code: "INVALID_MAGIC_PREFERENCES_PAYLOAD",
        message: "Dados invalidos para gerar preferencias automaticas. Verifique CNPJ e janela (dias).",
        statusCode: 400,
        exposeMessage: true,
        details: parsedPayload.error.flatten()
      });
    }
    const payload = parsedPayload.data;

    const [existingProfile, existingPreferences] = await Promise.all([
      prisma.userBusinessProfile.findUnique({
        where: {
          userId: user.id
        },
        select: {
          cnpj: true,
          opportunityDigestEnabled: true,
          opportunityDigestEmail: true,
          weeklyOpportunityDigestEnabled: true,
          dailyOpportunityDigestEnabled: true,
          agendaReminderEnabled: true
        }
      }),
      prisma.radarPreference.findUnique({
        where: {
          userId: user.id
        },
        select: {
          keywords: true,
          ufs: true,
          modalities: true,
          city: true,
          daysBack: true
        }
      })
    ]);

    const fallbackCnpj = existingProfile?.cnpj ?? "";
    const normalizedCnpj = normalizeCnpj(payload.cnpj || fallbackCnpj);
    if (normalizedCnpj.length !== 14 || !isValidCnpj(normalizedCnpj)) {
      throw new AppError({
        code: "INVALID_CNPJ",
        message: "Informe um CNPJ valido para gerar preferencias automaticas.",
        statusCode: 400,
        exposeMessage: true
      });
    }

    const snapshot = await syncUserBusinessProfile({
      userId: user.id,
      cnpj: normalizedCnpj,
      digestEnabled:
        existingProfile?.weeklyOpportunityDigestEnabled ??
        existingProfile?.opportunityDigestEnabled ??
        true,
      dailyDigestEnabled: existingProfile?.dailyOpportunityDigestEnabled ?? false,
      agendaReminderEnabled: existingProfile?.agendaReminderEnabled ?? true,
      digestEmail: existingProfile?.opportunityDigestEmail ?? user.email,
      maxLinkedCnpjs: getPlanLinkedCnpjLimit(user.subscription.plan.key)
    });

    const normalizedPreferences = buildRadarPreferencesFromBusinessProfile({
      snapshot,
      additionalSnapshots: snapshot.additionalSnapshots,
      existingPreferences,
      daysBack: payload.daysBack
    });

    if (payload.apply) {
      await saveRadarPreferencesForUser({
        userId: user.id,
        preferences: normalizedPreferences
      });
    }

    const previewQuery = (normalizedPreferences.keywords ?? "")
      .split(",")
      .map((token) => token.trim())
      .filter(Boolean)
      .slice(0, 12)
      .join(" ");
    const preview = await searchRadarOpportunities({
      query: previewQuery || undefined,
      ufs: normalizedPreferences.ufs,
      city: normalizedPreferences.city || undefined,
      modalities: normalizedPreferences.modalities,
      somenteAbertas: true,
      daysBack: normalizedPreferences.daysBack,
      page: 1,
      pageSize: 18
    }).catch(() => ({
      items: [],
      total: 0,
      page: 1,
      pageSize: 18
    }));

    return NextResponse.json(
      {
        ok: true,
        preferences: normalizedPreferences,
        businessProfile: {
          cnpj: snapshot.cnpj,
          companyName: snapshot.companyName,
          tradeName: snapshot.tradeName,
          primaryCnaeCode: snapshot.primaryCnaeCode,
          primaryCnaeDescription: snapshot.primaryCnaeDescription,
          secondaryCnaeCodes: snapshot.secondaryCnaeCodes,
          secondaryCnaeDescriptions: snapshot.secondaryCnaeDescriptions,
          locationCity: snapshot.locationCity,
          locationUf: snapshot.locationUf,
          keywordHints: snapshot.keywordHints,
          cnaeSegments: snapshot.cnaeSegments,
          warning: snapshot.warning
        },
        preview: {
          total: preview.total,
          count: preview.items.length
        },
        proximityKm: RADAR_PROXIMITY_KM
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
      route: "POST /api/radar/preferences/magic",
      fallbackMessage: "Falha ao gerar preferencias automáticas por CNPJ."
    });
  }
}
