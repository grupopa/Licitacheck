import { radarPreferencesSchema } from "@/lib/validators";
import { prisma } from "@/server/db";
import type { BusinessProfileSnapshot } from "@/server/services/account/user-business-profile-service";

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
    .split(/[,\s]+/)
    .map((token) => token.trim())
    .filter((token) => token.length >= 4)
    .slice(0, 36);
}

function buildDefaultModalities() {
  return ["Pregao Eletronico", "Dispensa", "Concorrencia"];
}

export function buildRadarPreferencesFromBusinessProfile(input: {
  snapshot: BusinessProfileSnapshot;
  additionalSnapshots?: BusinessProfileSnapshot[];
  existingPreferences?: ExistingRadarPreferenceSeed;
  daysBack?: number;
}) {
  const existing = input.existingPreferences ?? null;
  const snapshots = [input.snapshot, ...(input.additionalSnapshots ?? [])];
  const mergedKeywords = unique([
    ...extractKeywordTokens(existing?.keywords ?? ""),
    ...snapshots.flatMap((snapshot) => snapshot.keywordHints)
  ]).slice(0, 36);
  const keywords = mergedKeywords.join(", ");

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
  const recommendedDaysBack = input.daysBack ?? existing?.daysBack ?? 180;

  return radarPreferencesSchema.parse({
    keywords,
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
      ufs: preferences.ufs,
      modalities: preferences.modalities,
      city: preferences.city || null,
      daysBack: preferences.daysBack
    },
    create: {
      userId,
      keywords: preferences.keywords || null,
      ufs: preferences.ufs,
      modalities: preferences.modalities,
      city: preferences.city || null,
      daysBack: preferences.daysBack
    }
  });
}
