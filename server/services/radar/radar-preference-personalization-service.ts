import { radarPreferencesSchema } from "@/lib/validators";
import { prisma } from "@/server/infra/database/db";
import type { BusinessProfileSnapshot } from "@/server/services/account/user-business-profile-service";

const RADAR_KEYWORDS_MAX_LENGTH = 600;
const RADAR_KEYWORDS_MAX_ITEMS = 80;

type ExistingRadarPreferenceSeed = {
  keywords?: string | null;
  ufs?: string[];
  modalities?: string[];
  city?: string | null;
  daysBack?: number | null;
} | null;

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
    .split(/[,\n;]+/)
    .map((segment) => segment.trim())
    .filter((segment) => segment.length >= 4)
    .slice(0, RADAR_KEYWORDS_MAX_ITEMS);
}

function buildDefaultModalities() {
  return ["Pregao Eletronico", "Dispensa", "Concorrencia"];
}

function joinKeywordsWithinLimit(values: string[], maxLength = RADAR_KEYWORDS_MAX_LENGTH) {
  const output: string[] = [];
  let currentLength = 0;

  for (const value of values) {
    const keyword = value.trim();
    if (!keyword) {
      continue;
    }

    const separatorLength = output.length > 0 ? 2 : 0;
    const nextLength = currentLength + separatorLength + keyword.length;
    if (nextLength > maxLength) {
      continue;
    }

    output.push(keyword);
    currentLength = nextLength;
  }

  return output.join(", ");
}

function normalizeDaysBack(value: number | null | undefined) {
  const parsed = Number(value);
  if (!Number.isFinite(parsed)) {
    return 7;
  }

  return Math.min(365, Math.max(1, Math.trunc(parsed)));
}

export function buildRadarPreferencesFromBusinessProfile(input: {
  snapshot: BusinessProfileSnapshot;
  additionalSnapshots?: BusinessProfileSnapshot[];
  existingPreferences?: ExistingRadarPreferenceSeed;
  daysBack?: number;
}) {
  const existing = input.existingPreferences ?? null;
  const snapshots = [input.snapshot, ...(input.additionalSnapshots ?? [])];
  // Prefere segmentos canônicos (curtos, organizados) sobre keywords concatenadas
  // das descrições de CNAE. User pode editar/refinar manualmente.
  const segmentKeywords = unique(
    snapshots.flatMap((snapshot) => snapshot.cnaeSegments ?? [])
  );
  const mergedKeywords = unique([
    ...extractKeywordTokens(existing?.keywords ?? ""),
    ...segmentKeywords
  ]).slice(0, RADAR_KEYWORDS_MAX_ITEMS);
  const keywords = joinKeywordsWithinLimit(mergedKeywords);

  const recommendedUfs =
    existing?.ufs && existing.ufs.length > 0
      ? unique(existing.ufs.map((uf) => uf.toUpperCase())).slice(0, 27)
      : unique(
          snapshots
            .map((snapshot) => snapshot.locationUf)
            .filter((uf): uf is string => Boolean(uf))
            .map((uf) => uf.toUpperCase())
        ).slice(0, 27);
  const inferredCity =
    snapshots
      .map((snapshot) => (snapshot.locationCity ?? "").trim())
      .find((value) => value.length > 0) ?? "";
  const recommendedCity =
    (existing?.city ?? "").trim() || inferredCity;
  const recommendedModalities =
    existing?.modalities && existing.modalities.length > 0
      ? unique(existing.modalities).slice(0, 20)
      : buildDefaultModalities();
  const recommendedDaysBack = normalizeDaysBack(input.daysBack ?? existing?.daysBack ?? 7);

  const recommendedSegments = unique(
    snapshots.flatMap((snapshot) => snapshot.cnaeSegments ?? [])
  ).slice(0, 40);

  return radarPreferencesSchema.parse({
    keywords,
    cnaeSegments: recommendedSegments,
    ufs: recommendedUfs,
    modalities: recommendedModalities,
    city: recommendedCity,
    daysBack: recommendedDaysBack
  });
}

export async function saveRadarPreferencesForUser(input: {
  userId: string;
  preferences: ReturnType<typeof buildRadarPreferencesFromBusinessProfile>;
}) {
  const { userId, preferences } = input;
  await prisma.radarPreference.upsert({
    where: {
      userId
    },
    update: {
      keywords: preferences.keywords || null,
      cnaeSegments: preferences.cnaeSegments ?? [],
      ufs: preferences.ufs,
      modalities: preferences.modalities,
      city: preferences.city || null,
      daysBack: preferences.daysBack
    },
    create: {
      userId,
      keywords: preferences.keywords || null,
      cnaeSegments: preferences.cnaeSegments ?? [],
      ufs: preferences.ufs,
      modalities: preferences.modalities,
      city: preferences.city || null,
      daysBack: preferences.daysBack
    }
  });
}
