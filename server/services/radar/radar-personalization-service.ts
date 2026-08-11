import { BRAZIL_STATE_CENTERS, haversineDistanceKm } from "@/lib/brazil-state-centers";
import { resolvePublicBiddingIdentity } from "@/server/domain/bidding/resolve-bidding-identity";
import { resolveMunicipalityCoordinates } from "@/lib/municipality-coordinates";
import { prisma } from "@/server/infra/database/db";
import { resolveBusinessProfileSnapshotByCnpj } from "@/server/services/account/user-business-profile-service";
import {
  buildRadarOpportunityDecision,
  buildRadarOpportunityFitContext,
  extractRadarFitTokens,
  normalizeRadarLooseText,
  evaluateRadarOpportunityFit,
  type RadarOpportunityFitContext
} from "@/server/services/radar/radar-opportunity-fit-service";
import {
  computeCnaeScore,
  inferCnaeFromText,
  type CnaeProfile
} from "@/server/services/radar/cnae-scoring-service";
import { isTerminalRadarOpportunityStatus } from "@/server/services/radar/radar-opportunity-status-service";

type GeoPoint = {
  lat: number;
  lng: number;
};

type RadarPreferenceSnapshot = {
  keywords: string | null;
  ufs: string[];
  city: string | null;
  modalities: string[];
  daysBack: number;
} | null;

type UserBusinessHints = {
  keywordHints: string[];
  cnpj: string;
  additionalCnpjs: string[];
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeCodes: string[];
  secondaryCnaeDescriptions: string[];
} | null;

type RadarDecisionHistoryContext = {
  topUfs: string[];
  topCities: string[];
  topModalities: string[];
  topAgencies: string[];
  topicTokens: string[];
  positiveTopicTokens: string[];
  negativeTopicTokens: string[];
  positiveEngagementRate: number | null;
  sampleSize: number;
  hasSignals: boolean;
};

type RadarDecisionHistorySignal = {
  score: number | null;
  reasons: string[];
  matchedSignals: number;
};

export type RadarPersonalizationContext = {
  referencePoint: GeoPoint | null;
  referenceUf: string | null;
  referenceCity: string | null;
  fitContext: RadarOpportunityFitContext;
  historyContext: RadarDecisionHistoryContext;
  cnaeProfile: CnaeProfile | null;
  /** True apenas quando o usuário tem CNPJ cadastrado no perfil de negócio. */
  hasBusinessProfile: boolean;
  daysBack: number;
};

export type RadarPersonalizationSummary = {
  referenceUf: string | null;
  referenceCity: string | null;
  distanceEnabled: boolean;
  fitEnabled: boolean;
  historyEnabled: boolean;
};

export type RadarPersonalizableOpportunityBase = {
  numeroControlePncp: string;
  caseName: string;
  agency?: string | null;
  objectSummary: string;
  modality: string | null;
  uf: string | null;
  city: string | null;
  openingAt: string | null;
  estimatedValue?: number | null;
  distanceFromReferenceKm?: number | null;
  segments?: string[] | null;
};

export type RadarPersonalizedOpportunityFields = {
  distanceFromReferenceKm: number | null;
  profileFitScore: number | null;
  profileFitTier: "HIGH" | "MEDIUM" | "LOW" | null;
  profileFitReasons: string[] | null;
  cnaeFitScore: number | null;
  cnaeFitTier: "HIGH" | "MEDIUM" | "LOW" | "NONE" | null;
  cnaeFitReasons: string[] | null;
  historySignalScore: number | null;
  historySignalReasons: string[] | null;
  historySignalMatched: number | null;
};

type ResolveContextInput = {
  userId: string;
  effectivePayload?: {
    uf?: string;
    ufs?: string[];
    city?: string;
  };
};

type DigestCandidateRow = {
  numeroControlePncp: string;
  procurementNumber: string | null;
  publicBiddingLabel: string | null;
  pncpControlNumber: string | null;
  objetoCompra: string | null;
  agency: string | null;
  uf: string | null;
  city: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataAberturaProposta: Date | null;
  queryTextNormalized: string | null;
  situacaoNormalized: string | null;
};

export type RadarDashboardOpportunity = {
  numeroControlePncp: string;
  caseName: string;
  agency: string;
  location: string;
  modality: string | null;
  openingAt: string | null;
  estimatedValue: number | null;
  distanceFromReferenceKm: number | null;
  profileFitScore: number;
  profileFitTier: "HIGH" | "MEDIUM" | "LOW";
  profileFitReasons: string[];
  historySignalScore: number | null;
  historySignalReasons: string[];
  decisionConfidence: number;
  decisionAction: "PRIORIZAR" | "ANALISAR" | "MONITORAR" | "SEM_PERFIL";
  decisionReasons: string[];
  detailUrl: string;
};

const historyContextTtlMs = 5 * 60 * 1000;
// Cap at 500 entries to prevent unbounded memory growth with many concurrent users.
// Uses LRU eviction: delete + re-insert on read moves entry to end of Map iteration order.
const HISTORY_CONTEXT_CACHE_MAX_ENTRIES = 500;
const historyContextCache = new Map<
  string,
  {
    expiresAt: number;
    value: RadarDecisionHistoryContext;
  }
>();
const historyContextInflight = new Map<string, Promise<RadarDecisionHistoryContext>>();
const historyContextFailureCooldown = new Map<string, number>(); // key → cooldownUntil timestamp
const HISTORY_CONTEXT_FAILURE_COOLDOWN_MS = 30_000;

const EMPTY_HISTORY_CONTEXT: RadarDecisionHistoryContext = {
  topUfs: [],
  topCities: [],
  topModalities: [],
  topAgencies: [],
  topicTokens: [],
  positiveTopicTokens: [],
  negativeTopicTokens: [],
  positiveEngagementRate: null,
  sampleSize: 0,
  hasSignals: false,
};

function pruneHistoryContextCache() {
  const now = Date.now();
  for (const [key, entry] of historyContextCache) {
    if (entry.expiresAt <= now) {
      historyContextCache.delete(key);
    }
  }
  // Evict oldest entries (FIFO by insertion order) if still over limit.
  while (historyContextCache.size > HISTORY_CONTEXT_CACHE_MAX_ENTRIES) {
    const oldestKey = historyContextCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    historyContextCache.delete(oldestKey);
  }
}

const positivePipelineStages = new Set([
  "APROVADA",
  "EM_ANALISE",
  "EM_TRIAGEM",
  "ACOMPANHAMENTO",
  "GANHA"
]);

const negativePipelineStages = new Set(["DESCARTADA"]);

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function toRatio(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }
  return Number(clamp(value, 0, 1).toFixed(2));
}

function parseCommaValues(value: string | null | undefined) {
  return String(value ?? "")
    .split(",")
    .map((item) => item.trim())
    .filter(Boolean);
}

function pickTopValues(counter: Map<string, number>, limit: number) {
  return [...counter.entries()]
    .sort((left, right) => {
      if (right[1] !== left[1]) {
        return right[1] - left[1];
      }
      return left[0].localeCompare(right[0]);
    })
    .slice(0, limit)
    .map((entry) => entry[0]);
}

function hasTextIntersection(haystack: string, needles: string[]) {
  if (!haystack || needles.length === 0) {
    return false;
  }

  return needles.some((needle) => {
    if (!needle) {
      return false;
    }
    return haystack.includes(needle) || needle.includes(haystack);
  });
}

async function resolveRadarDecisionHistoryContext(userId: string): Promise<RadarDecisionHistoryContext> {
  const cacheKey = userId.trim();
  if (!cacheKey) {
    return {
      topUfs: [],
      topCities: [],
      topModalities: [],
      topAgencies: [],
      topicTokens: [],
      positiveTopicTokens: [],
      negativeTopicTokens: [],
      positiveEngagementRate: null,
      sampleSize: 0,
      hasSignals: false
    };
  }

  const now = Date.now();
  const cached = historyContextCache.get(cacheKey);
  if (cached && cached.expiresAt > now) {
    // Move to end to approximate LRU eviction order.
    historyContextCache.delete(cacheKey);
    historyContextCache.set(cacheKey, cached);
    return cached.value;
  }

  const inflight = historyContextInflight.get(cacheKey);
  if (inflight) {
    return inflight;
  }

  // Reject requests during failure cooldown to prevent thundering herd on DB.
  const cooldownUntil = historyContextFailureCooldown.get(cacheKey) ?? 0;
  if (now < cooldownUntil) {
    return EMPTY_HISTORY_CONTEXT; // return empty context during cooldown
  }

  const promise = (async () => {
    const sinceLogs = new Date();
    sinceLogs.setDate(sinceLogs.getDate() - 180);

    const sinceAnalyses = new Date();
    sinceAnalyses.setDate(sinceAnalyses.getDate() - 365);

    const [logs, analyses] = await Promise.all([
      prisma.radarSearchLog.findMany({
        where: {
          userId: cacheKey,
          success: true,
          createdAt: {
            gte: sinceLogs
          }
        },
        orderBy: {
          createdAt: "desc"
        },
        take: 450,
        select: {
          query: true,
          ufScope: true,
          city: true,
          modalityScope: true
        }
      }),
      prisma.analysis.findMany({
        where: {
          userId: cacheKey,
          kind: "OPPORTUNITY_SCOUT",
          createdAt: {
            gte: sinceAnalyses
          }
        },
        orderBy: {
          createdAt: "desc"
        },
        take: 220,
        select: {
          agency: true,
          caseName: true,
          opportunityPipelineStage: true,
          opportunityAssessment: {
            select: {
              procurementObject: true
            }
          }
        }
      })
    ]);

    const ufCounter = new Map<string, number>();
    const cityCounter = new Map<string, number>();
    const modalityCounter = new Map<string, number>();
    const agencyCounter = new Map<string, number>();
    const topicCounter = new Map<string, number>();
    const positiveTopicCounter = new Map<string, number>();
    const negativeTopicCounter = new Map<string, number>();
    let positiveCount = 0;
    let negativeCount = 0;

    for (const log of logs) {
      for (const ufRaw of parseCommaValues(log.ufScope)) {
        const uf = ufRaw.toUpperCase();
        if (/^[A-Z]{2}$/.test(uf)) {
          ufCounter.set(uf, (ufCounter.get(uf) ?? 0) + 1);
        }
      }

      const city = normalizeRadarLooseText(log.city);
      if (city) {
        cityCounter.set(city, (cityCounter.get(city) ?? 0) + 1);
      }

      for (const modalityRaw of parseCommaValues(log.modalityScope)) {
        const modality = normalizeRadarLooseText(modalityRaw);
        if (modality) {
          modalityCounter.set(modality, (modalityCounter.get(modality) ?? 0) + 1);
        }
      }

      const queryTokens = extractRadarFitTokens(log.query, 10);
      for (const token of queryTokens) {
        topicCounter.set(token, (topicCounter.get(token) ?? 0) + 1);
      }
    }

    for (const analysis of analyses) {
      const normalizedAgency = normalizeRadarLooseText(analysis.agency);
      if (normalizedAgency) {
        agencyCounter.set(normalizedAgency, (agencyCounter.get(normalizedAgency) ?? 0) + 1);
      }

      const contentTokens = extractRadarFitTokens(
        `${analysis.caseName ?? ""} ${analysis.opportunityAssessment?.procurementObject ?? ""}`,
        12
      );
      for (const token of contentTokens) {
        topicCounter.set(token, (topicCounter.get(token) ?? 0) + 1);
      }

      const stage = analysis.opportunityPipelineStage ?? "";
      if (positivePipelineStages.has(stage)) {
        positiveCount += 1;
        for (const token of contentTokens) {
          positiveTopicCounter.set(token, (positiveTopicCounter.get(token) ?? 0) + 1);
        }
      } else if (negativePipelineStages.has(stage)) {
        negativeCount += 1;
        for (const token of contentTokens) {
          negativeTopicCounter.set(token, (negativeTopicCounter.get(token) ?? 0) + 1);
        }
      }
    }

    const stageSample = positiveCount + negativeCount;
    const positiveEngagementRate =
      stageSample > 0 ? toRatio(positiveCount / stageSample) : null;
    const topUfs = pickTopValues(ufCounter, 6);
    const topCities = pickTopValues(cityCounter, 8);
    const topModalities = pickTopValues(modalityCounter, 8);
    const topAgencies = pickTopValues(agencyCounter, 10);
    const topicTokens = pickTopValues(topicCounter, 18);
    const positiveTopicTokens = pickTopValues(positiveTopicCounter, 14);
    const negativeTopicTokens = pickTopValues(negativeTopicCounter, 14);
    const sampleSize = logs.length + analyses.length;
    const hasSignals =
      topUfs.length > 0 ||
      topCities.length > 0 ||
      topModalities.length > 0 ||
      topAgencies.length > 0 ||
      topicTokens.length > 0;

    const resolved: RadarDecisionHistoryContext = {
      topUfs,
      topCities,
      topModalities,
      topAgencies,
      topicTokens,
      positiveTopicTokens,
      negativeTopicTokens,
      positiveEngagementRate,
      sampleSize,
      hasSignals
    };

    historyContextCache.set(cacheKey, {
      value: resolved,
      expiresAt: Date.now() + historyContextTtlMs
    });
    pruneHistoryContextCache();

    historyContextFailureCooldown.delete(cacheKey);
    return resolved;
  })()
    .catch((err) => {
      // On failure, start cooldown to prevent repeated failing DB queries.
      historyContextFailureCooldown.set(cacheKey, Date.now() + HISTORY_CONTEXT_FAILURE_COOLDOWN_MS);
      throw err;
    })
    .finally(() => {
      historyContextInflight.delete(cacheKey);
    });

  historyContextInflight.set(cacheKey, promise);
  return promise;
}

function evaluateRadarOpportunityHistorySignal(input: {
  caseName?: string | null;
  objectSummary?: string | null;
  modality?: string | null;
  uf?: string | null;
  city?: string | null;
  agency?: string | null;
  context: RadarDecisionHistoryContext;
}): RadarDecisionHistorySignal {
  const context = input.context;
  if (!context.hasSignals) {
    return {
      score: null,
      reasons: [],
      matchedSignals: 0
    };
  }

  const reasons: string[] = [];
  let score = 0;
  let matchedSignals = 0;

  const normalizedUf = (input.uf ?? "").trim().toUpperCase();
  if (normalizedUf && context.topUfs.includes(normalizedUf)) {
    score += 0.24;
    matchedSignals += 1;
    reasons.push(`UF ${normalizedUf} recorrente no seu histórico de busca.`);
  }

  const normalizedCity = normalizeRadarLooseText(input.city);
  if (normalizedCity && hasTextIntersection(normalizedCity, context.topCities)) {
    score += 0.22;
    matchedSignals += 1;
    reasons.push("Cidade com recorrência no seu histórico operacional.");
  }

  const normalizedModality = normalizeRadarLooseText(input.modality);
  if (normalizedModality && context.topModalities.includes(normalizedModality)) {
    score += 0.2;
    matchedSignals += 1;
    reasons.push("Modalidade frequente no seu histórico de decisões.");
  }

  const normalizedAgency = normalizeRadarLooseText(input.agency);
  if (normalizedAgency && hasTextIntersection(normalizedAgency, context.topAgencies)) {
    score += 0.18;
    matchedSignals += 1;
    reasons.push("Órgão semelhante a casos já priorizados pela sua equipe.");
  }

  const searchable = normalizeRadarLooseText(`${input.caseName ?? ""} ${input.objectSummary ?? ""}`);
  const positiveTopicMatches = context.positiveTopicTokens.filter((token) => searchable.includes(token));
  const negativeTopicMatches = context.negativeTopicTokens.filter((token) => searchable.includes(token));
  if (positiveTopicMatches.length > 0) {
    score += 0.14;
    matchedSignals += 1;
    reasons.push(`Tema com avanço anterior: ${positiveTopicMatches.slice(0, 2).join(", ")}.`);
  }

  if (negativeTopicMatches.length > 0) {
    score -= 0.12;
    matchedSignals += 1;
    reasons.push(`Tema já descartado antes: ${negativeTopicMatches.slice(0, 2).join(", ")}.`);
  }

  const topicMatches = context.topicTokens.filter((token) => searchable.includes(token));
  if (topicMatches.length > 0) {
    score += 0.1;
    matchedSignals += 1;
    reasons.push(`Tema recorrente no histórico: ${topicMatches.slice(0, 2).join(", ")}.`);
  }

  if (typeof context.positiveEngagementRate === "number") {
    if (context.positiveEngagementRate >= 0.65) {
      score += 0.06;
      reasons.push("Histórico recente com boa taxa de avanço no funil.");
    } else if (context.positiveEngagementRate <= 0.35) {
      score -= 0.04;
      reasons.push("Histórico recente conservador; exigir validação adicional.");
    }
  }

  return {
    score: toRatio(score),
    reasons: reasons.slice(0, 3),
    matchedSignals
  };
}

export async function resolveRadarPersonalizationContext(
  input: ResolveContextInput
): Promise<RadarPersonalizationContext> {
  const [preference, businessHints, historyContext] = await Promise.all([
    prisma.radarPreference.findUnique({
      where: {
        userId: input.userId
      },
      select: {
        keywords: true,
        cnaeSegments: true,
        ufs: true,
        city: true,
        modalities: true,
        daysBack: true
      }
    }),
    prisma.userBusinessProfile.findUnique({
      where: {
        userId: input.userId
      },
      select: {
        keywordHints: true,
        cnpj: true,
        additionalCnpjs: true,
        primaryCnaeCode: true,
        primaryCnaeDescription: true,
        secondaryCnaeCodes: true,
        secondaryCnaeDescriptions: true
      }
    }),
    resolveRadarDecisionHistoryContext(input.userId)
  ]);
  const businessLocationSnapshot = businessHints?.cnpj
    ? await resolveBusinessProfileSnapshotByCnpj(businessHints.cnpj).catch(() => null)
    : null;
  const additionalBusinessSnapshots = await Promise.all(
    (businessHints?.additionalCnpjs ?? []).map((cnpj) =>
      resolveBusinessProfileSnapshotByCnpj(cnpj).catch(() => null)
    )
  );
  const validAdditionalBusinessSnapshots = additionalBusinessSnapshots.filter(
    (snapshot): snapshot is NonNullable<typeof snapshot> => Boolean(snapshot)
  );

  const reference = resolveReferenceGeo({
    effectivePayload: input.effectivePayload,
    preference,
    businessLocation: businessLocationSnapshot
      ? {
          uf: businessLocationSnapshot.locationUf,
          city: businessLocationSnapshot.locationCity
        }
      : null
  });
  const fitContext = buildRadarOpportunityFitContext({
    preferenceKeywords: preference?.keywords ?? null,
    keywordHints: [
      ...(businessHints?.keywordHints ?? []),
      ...validAdditionalBusinessSnapshots.flatMap((snapshot) => snapshot.keywordHints)
    ],
    primaryCnaeDescription: [
      businessHints?.primaryCnaeDescription ?? null,
      ...validAdditionalBusinessSnapshots.map((snapshot) => snapshot.primaryCnaeDescription)
    ]
      .filter((value): value is string => Boolean(value))
      .join(" "),
    secondaryCnaeDescriptions: [
      ...(businessHints?.secondaryCnaeDescriptions ?? []),
      ...validAdditionalBusinessSnapshots.flatMap((snapshot) => snapshot.secondaryCnaeDescriptions)
    ],
    ufs: preference?.ufs ?? [],
    city: preference?.city ?? null,
    modalities: preference?.modalities ?? [],
    cnaeSegments: [
      ...(businessLocationSnapshot?.cnaeSegments ?? []),
      ...validAdditionalBusinessSnapshots.flatMap((snapshot) => snapshot.cnaeSegments)
    ]
  });
  const daysBack = clampInt(preference?.daysBack, 1, 365, 7);

  // Construir CNAE profile para scoring numérico
  const primaryCnaeCode = businessHints?.primaryCnaeCode ?? null;
  const secondaryCnaeCodes = [
    ...(businessHints?.secondaryCnaeCodes ?? []),
    ...validAdditionalBusinessSnapshots.flatMap((snapshot) => snapshot.secondaryCnaeCodes)
  ];
  const cnaeProfile: CnaeProfile | null = primaryCnaeCode
    ? { primaryCode: primaryCnaeCode, secondaryCodes: secondaryCnaeCodes }
    : null;

  return {
    referencePoint: reference.point,
    referenceUf: reference.uf,
    referenceCity: reference.city,
    fitContext,
    historyContext,
    cnaeProfile,
    hasBusinessProfile: Boolean(businessHints?.cnpj),
    daysBack
  };
}

export function buildRadarPersonalizationSummary(
  context: RadarPersonalizationContext
): RadarPersonalizationSummary | null {
  if (!context.referencePoint && !context.fitContext.hasSignals) {
    return null;
  }

  return {
    referenceUf: context.referenceUf,
    referenceCity: context.referenceCity,
    distanceEnabled: Boolean(context.referencePoint),
    fitEnabled: context.fitContext.hasSignals,
    historyEnabled: context.historyContext.hasSignals
  };
}

export function applyRadarPersonalizationToOpportunities<
  TItem extends RadarPersonalizableOpportunityBase
>(
  items: TItem[],
  context: RadarPersonalizationContext
): Array<TItem & RadarPersonalizedOpportunityFields> {
  return items.map((item) => {
    const distance = resolveOpportunityDistanceKm(item, context.referencePoint);
    // Análise de aderência ao perfil só faz sentido com CNPJ cadastrado.
    // Preferências de busca (keywords/UF) não são perfil de negócio.
    const fit = context.hasBusinessProfile && context.fitContext.hasSignals
      ? evaluateRadarOpportunityFit(
          {
            caseName: item.caseName,
            objectSummary: item.objectSummary,
            modality: item.modality,
            uf: item.uf,
            city: item.city,
            openingAt: item.openingAt,
            estimatedValue: item.estimatedValue ?? null,
            distanceFromReferenceKm: distance,
            opportunitySegments: item.segments ?? null
          },
          context.fitContext
        )
      : null;
    const historySignal = evaluateRadarOpportunityHistorySignal({
      caseName: item.caseName,
      objectSummary: item.objectSummary,
      modality: item.modality,
      uf: item.uf,
      city: item.city,
      agency: "agency" in item && typeof item.agency === "string" ? item.agency : null,
      context: context.historyContext
    });

    // CNAE scoring numérico — complementa o fit por texto
    const cnaeResult = context.cnaeProfile
      ? computeCnaeScore(context.cnaeProfile, {
          editalCnaeCodes: [],
          objectText: `${item.caseName} ${item.objectSummary}`
        })
      : null;

    return {
      ...item,
      distanceFromReferenceKm: distance,
      profileFitScore: fit?.score ?? null,
      profileFitTier: fit?.tier ?? null,
      profileFitReasons: fit?.reasons ?? null,
      cnaeFitScore: cnaeResult?.score ?? null,
      cnaeFitTier: cnaeResult?.tier ?? null,
      cnaeFitReasons: cnaeResult?.reasons ?? null,
      historySignalScore: historySignal.score,
      historySignalReasons: historySignal.reasons,
      historySignalMatched: historySignal.matchedSignals
    };
  });
}

export async function listRadarDashboardTopOpportunities(input: {
  userId: string;
  limit?: number;
}) {
  const limit = clampInt(input.limit, 1, 12, 5);
  const context = await resolveRadarPersonalizationContext({
    userId: input.userId
  });
  const personalization = buildRadarPersonalizationSummary(context);
  if (!context.fitContext.hasSignals) {
    return {
      items: [],
      personalization
    } as const;
  }

  const minDate = new Date();
  minDate.setDate(minDate.getDate() - context.daysBack);
  const preferredUfs = context.fitContext.preferredUfs;
  const where = {
    OR: [
      {
        dataPublicacaoPncp: {
          gte: minDate
        }
      },
      {
        dataAberturaProposta: {
          gte: minDate
        }
      }
    ],
    uf:
      preferredUfs.length > 0
        ? {
            in: preferredUfs
          }
        : undefined
  };
  const candidatePool = Math.max(limit * 24, 180);
  const rows = await prisma.radarOpportunityIndex.findMany({
    where,
    select: {
      numeroControlePncp: true,
      procurementNumber: true,
      publicBiddingLabel: true,
      pncpControlNumber: true,
      objetoCompra: true,
      agency: true,
      uf: true,
      city: true,
      modalidadeNome: true,
      valorTotalEstimado: true,
      dataAberturaProposta: true,
      queryTextNormalized: true,
      situacaoNormalized: true
    },
    orderBy: [
      {
        dataAberturaProposta: "asc"
      },
      {
        dataPublicacaoPncp: "desc"
      }
    ],
    take: candidatePool
  });
  const enriched = rows
    .filter((row) => !isTerminalRadarOpportunityStatus(row))
    .map((row) => mapDashboardCandidate(row, context))
    .filter((item) => item.profileFitScore >= 35 || item.decisionConfidence >= 0.5)
    .sort((left, right) => {
      if (right.decisionConfidence !== left.decisionConfidence) {
        return right.decisionConfidence - left.decisionConfidence;
      }

      if (right.profileFitScore !== left.profileFitScore) {
        return right.profileFitScore - left.profileFitScore;
      }

      const byDistance = compareNullableNumbersAsc(
        left.distanceFromReferenceKm,
        right.distanceFromReferenceKm
      );
      if (byDistance !== 0) {
        return byDistance;
      }

      const leftOpening = left.openingAt ? new Date(left.openingAt).getTime() : Number.MAX_SAFE_INTEGER;
      const rightOpening = right.openingAt ? new Date(right.openingAt).getTime() : Number.MAX_SAFE_INTEGER;
      return leftOpening - rightOpening;
    })
    .slice(0, limit);

  return {
    items: enriched,
    personalization
  } as const;
}

function mapDashboardCandidate(
  row: DigestCandidateRow,
  context: RadarPersonalizationContext
): RadarDashboardOpportunity {
  const publicIdentity = resolvePublicBiddingIdentity({
    title: row.publicBiddingLabel,
    numeroCompra: row.procurementNumber,
    modalidade: row.modalidadeNome,
    numeroControlePncp: row.pncpControlNumber ?? row.numeroControlePncp
  });
  const caseName = publicIdentity.publicLabel ?? `ID PNCP ${row.pncpControlNumber ?? row.numeroControlePncp}`;
  const objectSummary = row.objetoCompra ?? row.queryTextNormalized ?? "";
  const openingAt = row.dataAberturaProposta?.toISOString() ?? null;
  const distanceFromReferenceKm = resolveOpportunityDistanceKm(
    {
      uf: row.uf,
      city: row.city
    },
    context.referencePoint
  );
  const fit = evaluateRadarOpportunityFit(
    {
      caseName,
      objectSummary,
      modality: row.modalidadeNome,
      uf: row.uf,
      city: row.city,
      openingAt,
      estimatedValue: row.valorTotalEstimado,
      distanceFromReferenceKm
    },
    context.fitContext
  );
  const historySignal = evaluateRadarOpportunityHistorySignal({
    caseName,
    objectSummary,
    modality: row.modalidadeNome,
    uf: row.uf,
    city: row.city,
    agency: row.agency,
    context: context.historyContext
  });
  const decision = buildRadarOpportunityDecision({
    fitScore: fit.score,
    fitReasons: fit.reasons,
    aiRelevanceScore: null,
    aiJustification: null,
    historyScore: historySignal.score,
    historyReasons: historySignal.reasons,
    distanceFromReferenceKm,
    openingAt,
    hasProfileSignals: context.fitContext.hasSignals
  });

  return {
    numeroControlePncp: row.numeroControlePncp,
    caseName,
    agency: row.agency ?? "Orgao nao informado",
    location: [row.city, row.uf].filter(Boolean).join("/") || "Sem local",
    modality: row.modalidadeNome ?? null,
    openingAt,
    estimatedValue: row.valorTotalEstimado ?? null,
    distanceFromReferenceKm,
    profileFitScore: fit.score,
    profileFitTier: fit.tier,
    profileFitReasons: fit.reasons,
    historySignalScore: historySignal.score,
    historySignalReasons: historySignal.reasons,
    decisionConfidence: decision.confidence,
    decisionAction: decision.action,
    decisionReasons: decision.reasons,
    detailUrl: `/radar/detalhe?controle=${encodeURIComponent(row.numeroControlePncp)}`
  };
}

function resolveReferenceGeo(input: {
  effectivePayload?: {
    uf?: string;
    ufs?: string[];
    city?: string;
  };
  preference: RadarPreferenceSnapshot;
  businessLocation: {
    uf: string | null;
    city: string | null;
  } | null;
}) {
  const explicitUf =
    normalizeUf(input.effectivePayload?.uf) ??
    (input.effectivePayload?.ufs?.length === 1 ? normalizeUf(input.effectivePayload.ufs[0]) : null);
  const explicitCity = normalizeCity(input.effectivePayload?.city);
  if (explicitUf) {
    const explicitCityPoint = explicitCity
      ? resolveMunicipalityCoordinates({
          uf: explicitUf,
          city: explicitCity,
          codigoIbge: null
        })
      : null;
    const explicitStatePoint = BRAZIL_STATE_CENTERS[explicitUf] ?? null;
    return {
      point: explicitCityPoint ?? explicitStatePoint ?? null,
      uf: explicitUf,
      city: explicitCityPoint ? explicitCity : null
    };
  }

  const preferenceUf =
    input.preference?.ufs?.length === 1 ? normalizeUf(input.preference.ufs[0]) : null;
  const preferenceCity = normalizeCity(input.preference?.city ?? null);
  if (!preferenceUf) {
    const businessUf = normalizeUf(input.businessLocation?.uf);
    const businessCity = normalizeCity(input.businessLocation?.city ?? null);

    if (!businessUf) {
      return {
        point: null,
        uf: null,
        city: null
      };
    }

    const businessCityPoint = businessCity
      ? resolveMunicipalityCoordinates({
          uf: businessUf,
          city: businessCity,
          codigoIbge: null
        })
      : null;
    const businessStatePoint = BRAZIL_STATE_CENTERS[businessUf] ?? null;

    return {
      point: businessCityPoint ?? businessStatePoint ?? null,
      uf: businessUf,
      city: businessCityPoint ? businessCity : null
    };
  }

  const preferenceCityPoint = preferenceCity
    ? resolveMunicipalityCoordinates({
        uf: preferenceUf,
        city: preferenceCity,
        codigoIbge: null
      })
    : null;
  const preferenceStatePoint = BRAZIL_STATE_CENTERS[preferenceUf] ?? null;
  return {
    point: preferenceCityPoint ?? preferenceStatePoint ?? null,
    uf: preferenceUf,
    city: preferenceCityPoint ? preferenceCity : null
  };
}

function normalizeUf(value: string | null | undefined) {
  const normalized = (value ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(normalized) ? normalized : null;
}

function normalizeCity(value: string | null | undefined) {
  const normalized = (value ?? "").trim();
  return normalized.length > 0 ? normalized.slice(0, 120) : null;
}

function resolveOpportunityDistanceKm(
  item: {
    uf: string | null;
    city: string | null;
  },
  referencePoint: GeoPoint | null
) {
  if (!referencePoint) {
    return null;
  }

  const uf = normalizeUf(item.uf);
  if (!uf) {
    return null;
  }

  const cityPoint = item.city
    ? resolveMunicipalityCoordinates({
        uf,
        city: item.city,
        codigoIbge: null
      })
    : null;
  const statePoint = BRAZIL_STATE_CENTERS[uf] ?? null;
  const targetPoint = cityPoint ?? statePoint;
  if (!targetPoint) {
    return null;
  }

  return haversineDistanceKm(referencePoint, targetPoint);
}

function compareNullableNumbersAsc(left: number | null, right: number | null) {
  if (left == null && right == null) {
    return 0;
  }

  if (left == null) {
    return 1;
  }

  if (right == null) {
    return -1;
  }

  return left - right;
}

function clampInt(value: number | undefined | null, min: number, max: number, fallback: number) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, Math.trunc(numeric)));
}
