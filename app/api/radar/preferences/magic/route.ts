import { NextResponse } from "next/server";
import { z } from "zod";

import { isValidCnpj, normalizeCnpj } from "@/lib/cnpj";
import { radarPreferencesSchema } from "@/lib/validators";
import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { syncUserBusinessProfile } from "@/server/services/account/user-business-profile-service";
import { searchRadarOpportunities } from "@/server/services/radar/radar-opportunity-service";

const magicPreferencesSchema = z.object({
  cnpj: z.preprocess(
    (value) => (value == null ? "" : String(value)),
    z.string().trim().max(32).optional().or(z.literal(""))
  ),
  apply: z.coerce.boolean().default(true),
  daysBack: z.preprocess(
    (value) => (value === "" || value == null ? undefined : value),
    z.coerce.number().int().min(1).max(365).optional()
  )
});

function unique(values: string[]) {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const value of values) {
    const normalized = value.trim().toLowerCase();
    if (!normalized || seen.has(normalized)) {
      continue;
    }

    seen.add(normalized);
    output.push(value.trim());
  }

  return output;
}

function normalizeLooseText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9,\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

function extractKeywordTokens(value: string) {
  const normalized = normalizeLooseText(value);
  if (!normalized) {
    return [] as string[];
  }

  return normalized
    .split(/[,\s]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 4)
    .slice(0, 36);
}

function buildDefaultModalities() {
  return ["Pregao Eletronico", "Dispensa", "Concorrencia"];
}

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
          opportunityDigestEmail: true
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
      digestEnabled: existingProfile?.opportunityDigestEnabled ?? false,
      digestEmail: existingProfile?.opportunityDigestEmail ?? user.email
    });

    const mergedKeywords = unique([
      ...extractKeywordTokens(existingPreferences?.keywords ?? ""),
      ...snapshot.keywordHints
    ]).slice(0, 36);
    const keywords = mergedKeywords.join(", ");

    const recommendedUfs =
      existingPreferences?.ufs && existingPreferences.ufs.length > 0
        ? unique(existingPreferences.ufs.map((uf) => uf.toUpperCase())).slice(0, 27)
        : snapshot.locationUf
          ? [snapshot.locationUf]
          : [];
    const recommendedCity =
      (existingPreferences?.city ?? "").trim() ||
      (snapshot.locationCity ?? "").trim() ||
      "";
    const recommendedModalities =
      existingPreferences?.modalities && existingPreferences.modalities.length > 0
        ? unique(existingPreferences.modalities).slice(0, 20)
        : buildDefaultModalities();
    const recommendedDaysBack =
      payload.daysBack ?? existingPreferences?.daysBack ?? 180;

    const normalizedPreferences = radarPreferencesSchema.parse({
      keywords,
      ufs: recommendedUfs,
      modalities: recommendedModalities,
      city: recommendedCity,
      daysBack: recommendedDaysBack
    });

    if (payload.apply) {
      await prisma.radarPreference.upsert({
        where: {
          userId: user.id
        },
        update: {
          keywords: normalizedPreferences.keywords || null,
          ufs: normalizedPreferences.ufs,
          modalities: normalizedPreferences.modalities,
          city: normalizedPreferences.city || null,
          daysBack: normalizedPreferences.daysBack
        },
        create: {
          userId: user.id,
          keywords: normalizedPreferences.keywords || null,
          ufs: normalizedPreferences.ufs,
          modalities: normalizedPreferences.modalities,
          city: normalizedPreferences.city || null,
          daysBack: normalizedPreferences.daysBack
        }
      });
    }

    const previewQuery = mergedKeywords.slice(0, 12).join(" ");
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
          secondaryCnaeDescriptions: snapshot.secondaryCnaeDescriptions,
          locationCity: snapshot.locationCity,
          locationUf: snapshot.locationUf,
          keywordHints: snapshot.keywordHints,
          warning: snapshot.warning
        },
        preview: {
          total: preview.total,
          count: preview.items.length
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
      route: "POST /api/radar/preferences/magic",
      fallbackMessage: "Falha ao gerar preferencias automáticas por CNPJ."
    });
  }
}
