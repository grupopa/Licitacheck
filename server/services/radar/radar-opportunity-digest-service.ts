import { Prisma } from "@prisma/client";

import { normalizeEmailAddress } from "@/server/auth/email-address";
import { getEmailIntegrationStatus } from "@/server/config/integrations";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { sendEmail } from "@/server/notifications/email/email-service";
import {
  buildRadarOpportunityDecision,
  type RadarOpportunityDecisionAction
} from "@/server/services/radar/radar-opportunity-fit-service";
import {
  applyRadarPersonalizationToOpportunities,
  resolveRadarPersonalizationContext
} from "@/server/services/radar/radar-personalization-service";
import { isTerminalRadarOpportunityStatus } from "@/server/services/radar/radar-opportunity-status-service";

const digestLogger = logger.child({
  scope: "radar-opportunity-digest-service"
});

const digestDefaultMaxUsers = 200;
const digestDefaultMaxItems = 15;
const digestDefaultCandidatePool = 260;
const digestEmailMaxAttempts = Math.min(
  Math.max(Number(process.env.RADAR_DIGEST_EMAIL_MAX_ATTEMPTS ?? "3"), 1),
  5
);
const digestEmailRetryDelayMs = Math.min(
  Math.max(Number(process.env.RADAR_DIGEST_EMAIL_RETRY_DELAY_MS ?? "1500"), 200),
  15_000
);

type DigestCandidate = {
  numeroControlePncp: string;
  procurementNumber: string | null;
  objetoCompra: string | null;
  agency: string | null;
  uf: string | null;
  city: string | null;
  modalidadeNome: string | null;
  valorTotalEstimado: number | null;
  dataPublicacaoPncp: Date | null;
  dataAberturaProposta: Date | null;
  dataEncerramentoProposta: Date | null;
  linkProcessoEletronico: string | null;
  linkSistemaOrigem: string | null;
  queryTextNormalized: string | null;
  situacaoNormalized: string | null;
};

function shouldRetryDigestEmailError(error: unknown) {
  if (!(error instanceof AppError)) {
    return true;
  }

  if (error.code === "EMAIL_DELIVERY_NOT_CONFIGURED") {
    return false;
  }

  return (
    error.code === "EMAIL_SMTP_DELIVERY_FAILED" ||
    error.code === "EMAIL_BREVO_DELIVERY_FAILED" ||
    error.statusCode >= 500
  );
}

function wait(ms: number) {
  return new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });
}

async function sendDigestEmailWithRetry(input: {
  to: string;
  subject: string;
  html: string;
  text: string;
  userId: string;
  weekKey: string;
}) {
  let lastError: unknown = null;

  for (let attempt = 1; attempt <= digestEmailMaxAttempts; attempt += 1) {
    try {
      await sendEmail({
        to: input.to,
        subject: input.subject,
        html: input.html,
        text: input.text
      });
      return;
    } catch (error) {
      lastError = error;
      const retryable = shouldRetryDigestEmailError(error);
      if (!retryable || attempt >= digestEmailMaxAttempts) {
        throw error;
      }

      const delayMs = digestEmailRetryDelayMs * 2 ** (attempt - 1);
      digestLogger.warn("Retrying weekly digest email delivery.", {
        userId: input.userId,
        weekKey: input.weekKey,
        recipient: input.to,
        attempt,
        maxAttempts: digestEmailMaxAttempts,
        delayMs,
        error
      });
      await wait(delayMs);
    }
  }

  throw lastError;
}

function buildDigestErrorDetails(error: unknown) {
  if (error instanceof AppError) {
    return {
      code: error.code,
      message: normalizeDigestErrorMessage(error.message)
    };
  }

  if (error instanceof Error) {
    return {
      code: "DIGEST_SEND_FAILED",
      message: normalizeDigestErrorMessage(error.message)
    };
  }

  return {
    code: "DIGEST_SEND_FAILED",
    message: "Falha nao identificada durante envio do digest."
  };
}

function normalizeDigestErrorMessage(value: string) {
  const normalized = String(value ?? "").trim().replace(/\s+/g, " ");
  if (!normalized) {
    return "Falha nao identificada durante envio do digest.";
  }

  return normalized.length <= 280 ? normalized : `${normalized.slice(0, 279)}...`;
}

async function markDigestAttemptFailure(input: {
  profileId: string;
  attemptAt: Date;
  recipient: string | null;
  weekKey: string;
  errorCode: string;
  errorMessage: string;
}) {
  await prisma.userBusinessProfile
    .update({
      where: {
        id: input.profileId
      },
      data: {
        lastDigestAttemptAt: input.attemptAt,
        lastDigestFailureAt: input.attemptAt,
        lastDigestErrorCode: input.errorCode,
        lastDigestErrorMessage: input.errorMessage,
        lastDigestRecipient: input.recipient,
        lastDigestWeekKey: input.weekKey,
        lastDigestItemCount: null
      }
    })
    .catch((error) => {
      digestLogger.warn("Failed to record digest failure status.", {
        profileId: input.profileId,
        weekKey: input.weekKey,
        error
      });
    });
}

export type WeeklyDigestDispatchResult = {
  processedUsers: number;
  sentUsers: number;
  skippedUsers: number;
  failedUsers: number;
  weekKey: string;
};

type WeeklyDigestRecommendationItem = {
  numeroControlePncp: string;
  titulo: string;
  orgao: string;
  local: string;
  modalidade: string;
  abertura: string | null;
  valor: number | null;
  resumo: string;
  fitScore: number;
  fitTier: "HIGH" | "MEDIUM" | "LOW";
  fitReasons: string[];
  distanceFromReferenceKm: number | null;
  decisionConfidence: number;
  decisionAction: RadarOpportunityDecisionAction;
  decisionReasons: string[];
  pncpUrl: string;
  processUrl: string | null;
  radarUrl: string;
};

type WeeklyDigestRecommendation = {
  items: WeeklyDigestRecommendationItem[];
  topKeywords: string[];
  cnaeSummary: {
    primary: string | null;
    secondaryCount: number;
  };
};

const digestRecommendationCacheTtlMs = 1000 * 60 * 5;
const digestRecommendationCacheMaxEntries = 300;
const digestRecommendationCache = new Map<
  string,
  {
    expiresAt: number;
    value: WeeklyDigestRecommendation;
  }
>();
const digestRecommendationInFlight = new Map<string, Promise<WeeklyDigestRecommendation>>();

function pruneDigestRecommendationCache(now = Date.now()) {
  for (const [key, entry] of digestRecommendationCache.entries()) {
    if (entry.expiresAt <= now) {
      digestRecommendationCache.delete(key);
    }
  }

  while (digestRecommendationCache.size > digestRecommendationCacheMaxEntries) {
    const oldestKey = digestRecommendationCache.keys().next().value;
    if (!oldestKey) {
      break;
    }

    digestRecommendationCache.delete(oldestKey);
  }
}

function readDigestRecommendationCache(key: string) {
  const now = Date.now();
  const entry = digestRecommendationCache.get(key);
  if (!entry) {
    return null;
  }

  if (entry.expiresAt <= now) {
    digestRecommendationCache.delete(key);
    return null;
  }

  digestRecommendationCache.delete(key);
  digestRecommendationCache.set(key, entry);
  return entry.value;
}

function writeDigestRecommendationCache(key: string, value: WeeklyDigestRecommendation) {
  digestRecommendationCache.set(key, {
    value,
    expiresAt: Date.now() + digestRecommendationCacheTtlMs
  });
  pruneDigestRecommendationCache();
}

export async function dispatchWeeklyOpportunityDigests(input?: {
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
}) {
  if (input?.dryRun !== true) {
    const emailStatus = getEmailIntegrationStatus();
    if (!emailStatus.configured) {
      throw new AppError({
        message:
          emailStatus.reason ??
          "Entrega de e-mail nao configurada para envio de digest semanal.",
        code: "EMAIL_DELIVERY_NOT_CONFIGURED",
        statusCode: 503,
        exposeMessage: true,
        details: {
          mode: emailStatus.mode ?? "unknown"
        }
      });
    }
  }

  const maxUsers = clampInt(input?.maxUsers, 1, 2_000, digestDefaultMaxUsers);
  const weekKey = buildWeekKey(new Date());
  const targetProfiles = await prisma.userBusinessProfile.findMany({
    where: {
      opportunityDigestEnabled: true,
      cnpj: {
        not: ""
      },
      userId: input?.userId ? input.userId : undefined
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    },
    take: maxUsers,
    orderBy: {
      updatedAt: "desc"
    }
  });

  let processedUsers = 0;
  let sentUsers = 0;
  let skippedUsers = 0;
  let failedUsers = 0;

  for (const profile of targetProfiles) {
    processedUsers += 1;

    try {
      const result = await sendWeeklyOpportunityDigestForUser({
        userId: profile.userId,
        force: input?.force === true,
        dryRun: input?.dryRun === true,
        weekKey
      });

      if (result.sent) {
        sentUsers += 1;
      } else {
        skippedUsers += 1;
      }
    } catch (error) {
      failedUsers += 1;
      digestLogger.error("Weekly digest user dispatch failed.", {
        userId: profile.userId,
        error
      });
    }
  }

  return {
    processedUsers,
    sentUsers,
    skippedUsers,
    failedUsers,
    weekKey
  } satisfies WeeklyDigestDispatchResult;
}

export async function sendWeeklyOpportunityDigestForUser(input: {
  userId: string;
  weekKey?: string;
  force?: boolean;
  dryRun?: boolean;
}) {
  const weekKey = input.weekKey ?? buildWeekKey(new Date());
  const profile = await prisma.userBusinessProfile.findUnique({
    where: {
      userId: input.userId
    },
    include: {
      user: {
        select: {
          id: true,
          name: true,
          email: true
        }
      }
    }
  });

  if (!profile?.user || !profile.opportunityDigestEnabled) {
    return {
      sent: false,
      reason: "profile-disabled"
    };
  }
  const recipient = resolveDigestRecipient(profile.opportunityDigestEmail, profile.user.email);
  const attemptAt = new Date();
  if (!recipient) {
    if (!input.dryRun) {
      await markDigestAttemptFailure({
        profileId: profile.id,
        attemptAt,
        recipient: null,
        weekKey,
        errorCode: "DIGEST_RECIPIENT_MISSING",
        errorMessage: "Nao foi encontrado um e-mail valido para envio do digest."
      });
    }

    return {
      sent: false,
      reason: "recipient-missing"
    };
  }

  try {
    if (!input.force) {
      const existingLog = await prisma.radarOpportunityDigestLog.findUnique({
        where: {
          userId_weekKey: {
            userId: input.userId,
            weekKey
          }
        },
        select: {
          id: true
        }
      });

      if (existingLog) {
        return {
          sent: false,
          reason: "already-sent"
        };
      }
    }

    const recommendation = await buildWeeklyDigestRecommendation({
      userId: input.userId
    });

    if (recommendation.items.length === 0) {
      const emptyDigestPayload = buildWeeklyDigestNoItemsEmail({
        recipientName: profile.user.name,
        weekKey
      });

      if (!input.dryRun) {
        await sendDigestEmailWithRetry({
          to: recipient,
          subject: emptyDigestPayload.subject,
          html: emptyDigestPayload.html,
          text: emptyDigestPayload.text,
          userId: input.userId,
          weekKey
        });
      }

      if (!input.dryRun) {
        await prisma.$transaction([
          prisma.radarOpportunityDigestLog.upsert({
            where: {
              userId_weekKey: {
                userId: input.userId,
                weekKey
              }
            },
            update: {
              recipientEmail: recipient,
              itemCount: 0,
              opportunityControlNumbers: [],
              sourceSnapshot: {
                reason: "empty-recommendation"
              } as Prisma.InputJsonValue,
              sentAt: new Date()
            },
            create: {
              userId: input.userId,
              businessProfileId: profile.id,
              weekKey,
              recipientEmail: recipient,
              itemCount: 0,
              opportunityControlNumbers: [],
              sourceSnapshot: {
                reason: "empty-recommendation"
              } as Prisma.InputJsonValue,
              sentAt: new Date()
            }
          }),
          prisma.userBusinessProfile.update({
            where: {
              id: profile.id
            },
            data: {
              lastDigestAttemptAt: attemptAt,
              lastDigestSentAt: new Date(),
              lastDigestFailureAt: null,
              lastDigestErrorCode: null,
              lastDigestErrorMessage: null,
              lastDigestRecipient: recipient,
              lastDigestWeekKey: weekKey,
              lastDigestItemCount: 0
            }
          })
        ]);
      }

      return {
        sent: !input.dryRun,
        reason: "empty-recommendation"
      };
    }

    const emailPayload = buildWeeklyDigestEmail({
      recipientName: profile.user.name,
      weekKey,
      topKeywords: recommendation.topKeywords,
      items: recommendation.items
    });

    if (!input.dryRun) {
      await sendDigestEmailWithRetry({
        to: recipient,
        subject: emailPayload.subject,
        html: emailPayload.html,
        text: emailPayload.text,
        userId: input.userId,
        weekKey
      });

      await prisma.$transaction([
        prisma.radarOpportunityDigestLog.upsert({
          where: {
            userId_weekKey: {
              userId: input.userId,
              weekKey
            }
          },
          update: {
            recipientEmail: recipient,
            itemCount: recommendation.items.length,
            opportunityControlNumbers: recommendation.items.map((item) => item.numeroControlePncp),
            sourceSnapshot: {
              topKeywords: recommendation.topKeywords,
              cnae: recommendation.cnaeSummary,
              scoring: "decision-v2"
            } as Prisma.InputJsonValue,
            sentAt: new Date()
          },
          create: {
            userId: input.userId,
            businessProfileId: profile.id,
            weekKey,
            recipientEmail: recipient,
            itemCount: recommendation.items.length,
            opportunityControlNumbers: recommendation.items.map((item) => item.numeroControlePncp),
            sourceSnapshot: {
              topKeywords: recommendation.topKeywords,
              cnae: recommendation.cnaeSummary,
              scoring: "decision-v2"
            } as Prisma.InputJsonValue,
            sentAt: new Date()
          }
        }),
        prisma.userBusinessProfile.update({
          where: {
            id: profile.id
          },
          data: {
            lastDigestAttemptAt: attemptAt,
            lastDigestSentAt: new Date(),
            lastDigestFailureAt: null,
            lastDigestErrorCode: null,
            lastDigestErrorMessage: null,
            lastDigestRecipient: recipient,
            lastDigestWeekKey: weekKey,
            lastDigestItemCount: recommendation.items.length
          }
        })
      ]);
    }

    return {
      sent: !input.dryRun,
      recipient,
      itemCount: recommendation.items.length
    };
  } catch (error) {
    if (!input.dryRun) {
      const details = buildDigestErrorDetails(error);
      await markDigestAttemptFailure({
        profileId: profile.id,
        attemptAt,
        recipient,
        weekKey,
        errorCode: details.code,
        errorMessage: details.message
      });
    }

    throw error;
  }
}

function resolveDigestRecipient(
  preferredEmail: string | null | undefined,
  fallbackEmail: string | null | undefined
) {
  const preferred = normalizeEmailAddress(preferredEmail ?? "");
  if (isLikelyEmailAddress(preferred)) {
    return preferred;
  }

  const fallback = normalizeEmailAddress(fallbackEmail ?? "");
  return isLikelyEmailAddress(fallback) ? fallback : null;
}

function isLikelyEmailAddress(value: string) {
  if (!value) {
    return false;
  }

  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
}

async function buildWeeklyDigestRecommendation(
  input: {
    userId: string;
  }
): Promise<WeeklyDigestRecommendation> {
  const weekKey = buildWeekKey(new Date());
  const cacheKey = `${input.userId}:${weekKey}`;
  const cached = readDigestRecommendationCache(cacheKey);
  if (cached) {
    return cached;
  }

  const existingInFlight = digestRecommendationInFlight.get(cacheKey);
  if (existingInFlight) {
    return existingInFlight;
  }

  const pending = buildWeeklyDigestRecommendationFresh(input)
    .then((result) => {
      writeDigestRecommendationCache(cacheKey, result);
      return result;
    })
    .finally(() => {
      digestRecommendationInFlight.delete(cacheKey);
    });

  digestRecommendationInFlight.set(cacheKey, pending);
  return pending;
}

async function buildWeeklyDigestRecommendationFresh(
  input: {
    userId: string;
  }
): Promise<WeeklyDigestRecommendation> {
  const [profile, personalizationContext] = await Promise.all([
    prisma.userBusinessProfile.findUnique({
      where: {
        userId: input.userId
      },
      select: {
        primaryCnaeDescription: true,
        secondaryCnaeDescriptions: true
      }
    }),
    resolveRadarPersonalizationContext({
      userId: input.userId
    })
  ]);

  if (!profile) {
    return {
      items: [],
      topKeywords: [],
      cnaeSummary: {
        primary: null,
        secondaryCount: 0
      }
    };
  }

  const topKeywords = personalizationContext.fitContext.keywords.slice(0, 20);
  const daysBack = personalizationContext.daysBack;
  const minDate = new Date();
  minDate.setDate(minDate.getDate() - daysBack);
  const preferredUfs = personalizationContext.fitContext.preferredUfs;
  const where: Prisma.RadarOpportunityIndexWhereInput = {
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
  const candidates = await prisma.radarOpportunityIndex.findMany({
    where,
    select: {
      numeroControlePncp: true,
      procurementNumber: true,
      objetoCompra: true,
      agency: true,
      uf: true,
      city: true,
      modalidadeNome: true,
      valorTotalEstimado: true,
      dataPublicacaoPncp: true,
      dataAberturaProposta: true,
      dataEncerramentoProposta: true,
      linkProcessoEletronico: true,
      linkSistemaOrigem: true,
      queryTextNormalized: true,
      situacaoNormalized: true
    },
    orderBy: [
      {
        dataPublicacaoPncp: "desc"
      },
      {
        dataAberturaProposta: "asc"
      }
    ],
    take: digestDefaultCandidatePool
  });

  const scored = applyRadarPersonalizationToOpportunities(
    candidates
      .filter((candidate) => !isTerminalRadarOpportunityStatus(candidate))
      .map((candidate) => ({
        candidate,
        numeroControlePncp: candidate.numeroControlePncp,
        caseName: candidate.procurementNumber
          ? `Edital ${candidate.procurementNumber}`
          : `Controle ${candidate.numeroControlePncp}`,
        objectSummary: candidate.objetoCompra ?? candidate.queryTextNormalized ?? "",
        modality: candidate.modalidadeNome,
        uf: candidate.uf,
        city: candidate.city,
        openingAt: candidate.dataAberturaProposta?.toISOString() ?? null,
        estimatedValue: candidate.valorTotalEstimado ?? null
      })),
    personalizationContext
  )
    .map((entry) => {
      const decision = buildRadarOpportunityDecision({
        fitScore: entry.profileFitScore ?? null,
        fitReasons: entry.profileFitReasons ?? [],
        aiRelevanceScore: null,
        aiJustification: null,
        historyScore: entry.historySignalScore ?? null,
        historyReasons: entry.historySignalReasons ?? [],
        distanceFromReferenceKm: entry.distanceFromReferenceKm ?? null,
        openingAt: entry.openingAt,
        hasProfileSignals: personalizationContext.fitContext.hasSignals
      });

      return {
        ...entry,
        decision
      };
    })
    .filter((entry) => {
      const fitScore = typeof entry.profileFitScore === "number" ? entry.profileFitScore : 0;
      return fitScore >= 25 || entry.decision.confidence >= 0.38;
    })
    .sort((left, right) => {
      if (right.decision.confidence !== left.decision.confidence) {
        return right.decision.confidence - left.decision.confidence;
      }

      const rightFitScore =
        typeof right.profileFitScore === "number" && Number.isFinite(right.profileFitScore)
          ? right.profileFitScore
          : 0;
      const leftFitScore =
        typeof left.profileFitScore === "number" && Number.isFinite(left.profileFitScore)
          ? left.profileFitScore
          : 0;
      if (rightFitScore !== leftFitScore) {
        return rightFitScore - leftFitScore;
      }

      const rightOpening = right.candidate.dataAberturaProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      const leftOpening = left.candidate.dataAberturaProposta?.getTime() ?? Number.MAX_SAFE_INTEGER;
      return leftOpening - rightOpening;
    })
    .slice(0, digestDefaultMaxItems)
    .map((entry) =>
      mapCandidateToDigestItem(entry.candidate, {
        fitScore:
          typeof entry.profileFitScore === "number" && Number.isFinite(entry.profileFitScore)
            ? entry.profileFitScore
            : 0,
        fitTier: entry.profileFitTier ?? "LOW",
        fitReasons: entry.profileFitReasons ?? [],
        distanceFromReferenceKm:
          typeof entry.distanceFromReferenceKm === "number" && Number.isFinite(entry.distanceFromReferenceKm)
            ? entry.distanceFromReferenceKm
            : null,
        decisionConfidence: entry.decision.confidence,
        decisionAction: entry.decision.action,
        decisionReasons: entry.decision.reasons
      })
    );

  return {
    items: scored,
    topKeywords: topKeywords.slice(0, 8),
    cnaeSummary: {
      primary: profile.primaryCnaeDescription ?? null,
      secondaryCount: profile.secondaryCnaeDescriptions.length
    }
  };
}

function mapCandidateToDigestItem(
  candidate: DigestCandidate,
  scored: {
    fitScore: number;
    fitTier: "HIGH" | "MEDIUM" | "LOW";
    fitReasons: string[];
    distanceFromReferenceKm: number | null;
    decisionConfidence: number;
    decisionAction: RadarOpportunityDecisionAction;
    decisionReasons: string[];
  }
): WeeklyDigestRecommendationItem {
  return {
    numeroControlePncp: candidate.numeroControlePncp,
    titulo: candidate.procurementNumber
      ? `Edital ${candidate.procurementNumber}`
      : `Controle ${candidate.numeroControlePncp}`,
    orgao: candidate.agency ?? "Orgao nao informado",
    local: [candidate.city, candidate.uf].filter(Boolean).join("/") || "Sem local",
    modalidade: candidate.modalidadeNome ?? "Modalidade nao informada",
    abertura: candidate.dataAberturaProposta?.toISOString() ?? null,
    valor: candidate.valorTotalEstimado ?? null,
    resumo: (candidate.objetoCompra ?? "").slice(0, 240),
    fitScore: scored.fitScore,
    fitTier: scored.fitTier,
    fitReasons: scored.fitReasons,
    distanceFromReferenceKm: scored.distanceFromReferenceKm,
    decisionConfidence: scored.decisionConfidence,
    decisionAction: scored.decisionAction,
    decisionReasons: scored.decisionReasons,
    pncpUrl: buildPncpOpportunityUrl(candidate.numeroControlePncp),
    processUrl: candidate.linkProcessoEletronico ?? candidate.linkSistemaOrigem ?? null,
    radarUrl: `${serverEnv.APP_BASE_URL}/radar`
  };
}

function formatDecisionActionLabel(value: RadarOpportunityDecisionAction) {
  if (value === "PRIORIZAR") {
    return "Priorizar";
  }

  if (value === "ANALISAR") {
    return "Analisar";
  }

  return "Monitorar";
}

function formatDistanceKm(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) {
    return null;
  }

  return `${value.toLocaleString("pt-BR", {
    minimumFractionDigits: value < 10 ? 1 : 0,
    maximumFractionDigits: value < 10 ? 1 : 0
  })} km`;
}

function formatDecisionConfidence(value: number) {
  const normalized = Math.max(0, Math.min(1, value));
  return Math.round(normalized * 100);
}

function resolveDigestPrimaryReason(item: {
  decisionReasons: string[];
  fitReasons: string[];
}) {
  return (
    item.decisionReasons.find((reason) => reason.trim().length > 0) ??
    item.fitReasons.find((reason) => reason.trim().length > 0) ??
    "Compatibilidade baseada no seu perfil."
  );
}

function buildWeeklyDigestEmail(input: {
  recipientName: string;
  weekKey: string;
  topKeywords: string[];
  items: WeeklyDigestRecommendationItem[];
}) {
  const safeName = escapeHtml(input.recipientName.split(/\s+/)[0] || "Cliente");
  const weekText = formatDatePtBr(input.weekKey);
  const keywordLine =
    input.topKeywords.length > 0
      ? `Baseado em CNAE e preferencias: ${input.topKeywords.join(", ")}.`
      : "Baseado no seu perfil cadastrado no LicitaCheck.";

  const htmlItems = input.items
    .map((item) => {
      const valueText = formatCurrency(item.valor);
      const openingText = item.abertura ? formatDatePtBr(item.abertura) : "Sem data";
      const fitText = `Fit ${Math.max(0, Math.min(100, Math.round(item.fitScore)))}% (${formatFitTierLabel(item.fitTier)})`;
      const decisionText = `${formatDecisionActionLabel(item.decisionAction)} (${formatDecisionConfidence(item.decisionConfidence)}%)`;
      const decisionReason = resolveDigestPrimaryReason(item);
      const distanceText = formatDistanceKm(item.distanceFromReferenceKm);

      return `
        <li style="margin-bottom:16px;padding:14px;border:1px solid #d6dee8;border-radius:10px;">
          <p style="margin:0 0 6px 0;font-weight:700;color:#0f172a;">${escapeHtml(item.titulo)}</p>
          <p style="margin:0 0 6px 0;color:#334155;">${escapeHtml(item.orgao)} • ${escapeHtml(item.local)}</p>
          <p style="margin:0 0 6px 0;color:#334155;">${escapeHtml(item.modalidade)} • Abertura: ${escapeHtml(openingText)} • ${escapeHtml(valueText)}${distanceText ? ` • Distancia: ${escapeHtml(distanceText)}` : ""}</p>
          <p style="margin:0 0 6px 0;color:#1d4ed8;font-weight:700;">Acao sugerida: ${escapeHtml(decisionText)}</p>
          <p style="margin:0 0 6px 0;color:#0f766e;font-weight:600;">${escapeHtml(fitText)}</p>
          <p style="margin:0 0 6px 0;color:#0f766e;">${escapeHtml(decisionReason)}</p>
          <p style="margin:0 0 8px 0;color:#475569;">${escapeHtml(item.resumo || "Resumo nao informado.")}</p>
          <p style="margin:0;">
            <a href="${escapeHtml(item.radarUrl)}" style="color:#0369a1;font-weight:600;">Ver no LicitaCheck</a>
            &nbsp;|&nbsp;
            <a href="${escapeHtml(item.pncpUrl)}" style="color:#0369a1;">Portal oficial</a>${item.processUrl ? `&nbsp;|&nbsp;<a href="${escapeHtml(item.processUrl)}" style="color:#0369a1;">Sistema do processo</a>` : ""}
          </p>
        </li>
      `;
    })
    .join("");

  const textItems = input.items
    .map(
      (item, index) =>
        `${index + 1}. ${item.titulo}\n` +
        `Orgao: ${item.orgao}\n` +
        `Local: ${item.local}\n` +
        `Modalidade: ${item.modalidade}\n` +
        `Abertura: ${item.abertura ? formatDatePtBr(item.abertura) : "Sem data"}\n` +
        `Acao sugerida: ${formatDecisionActionLabel(item.decisionAction)} (${formatDecisionConfidence(item.decisionConfidence)}%)\n` +
        `Fit: ${Math.max(0, Math.min(100, Math.round(item.fitScore)))}% (${formatFitTierLabel(item.fitTier)})\n` +
        `Sinal principal: ${resolveDigestPrimaryReason(item)}\n` +
        `Distancia: ${formatDistanceKm(item.distanceFromReferenceKm) ?? "Nao informada"}\n` +
        `Valor: ${formatCurrency(item.valor)}\n` +
        `Resumo: ${item.resumo || "Resumo nao informado."}\n` +
        `LicitaCheck: ${item.radarUrl}\n` +
        `Portal oficial: ${item.pncpUrl}\n` +
        `${item.processUrl ? `Sistema do processo: ${item.processUrl}\n` : ""}`
    )
    .join("\n");

  return {
    subject: `Radar semanal de licitacoes - ${weekText}`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:780px;margin:0 auto;padding:20px;">
        <h2 style="margin:0 0 10px 0;color:#0f172a;">Radar semanal de licitacoes</h2>
        <p style="margin:0 0 12px 0;color:#334155;">Olá, ${safeName}.</p>
        <p style="margin:0 0 12px 0;color:#334155;">${escapeHtml(keywordLine)}</p>
        <p style="margin:0 0 18px 0;color:#334155;">Selecionamos ${input.items.length} licitacoes para sua revisao esta semana.</p>
        <ol style="padding-left:18px;margin:0 0 14px 0;">${htmlItems}</ol>
        <p style="margin:12px 0 0 0;color:#64748b;font-size:12px;">
          Este e-mail foi gerado automaticamente com base no CNPJ e preferências da conta.
        </p>
      </div>
    `,
    text:
      `Radar semanal de licitacoes (${weekText})\n\n` +
      `${keywordLine}\n\n` +
      textItems +
      `\nEste e-mail foi gerado automaticamente com base no CNPJ e preferencias da conta.`
  };
}

function buildWeeklyDigestNoItemsEmail(input: {
  recipientName: string;
  weekKey: string;
}) {
  const safeName = escapeHtml(input.recipientName.split(/\s+/)[0] || "Cliente");
  const weekText = formatDatePtBr(input.weekKey);
  const radarUrl = `${serverEnv.APP_BASE_URL}/radar`;

  return {
    subject: `Radar semanal de licitacoes - ${weekText}`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:780px;margin:0 auto;padding:20px;">
        <h2 style="margin:0 0 10px 0;color:#0f172a;">Radar semanal de licitacoes</h2>
        <p style="margin:0 0 12px 0;color:#334155;">Olá, ${safeName}.</p>
        <p style="margin:0 0 12px 0;color:#334155;">Nesta semana nao encontramos novas licitacoes compativeis com o seu perfil atual.</p>
        <p style="margin:0 0 12px 0;color:#334155;">Você pode ajustar palavras-chave, cidade e modalidades para ampliar o alcance.</p>
        <p style="margin:0;">
          <a href="${escapeHtml(radarUrl)}" style="color:#0369a1;font-weight:600;">Abrir Radar no LicitaCheck</a>
        </p>
      </div>
    `,
    text:
      `Radar semanal de licitacoes (${weekText})\n\n` +
      "Nesta semana nao encontramos novas licitacoes compativeis com o seu perfil atual.\n" +
      "Ajuste palavras-chave, cidade e modalidades para ampliar o alcance.\n\n" +
      `Abrir Radar: ${radarUrl}`
  };
}

function buildWeekKey(date: Date) {
  const utc = new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate()));
  const weekday = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - weekday);
  return utc.toISOString().slice(0, 10);
}

function formatDatePtBr(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || Number.isNaN(value)) {
    return "Sem valor";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatFitTierLabel(value: "HIGH" | "MEDIUM" | "LOW") {
  if (value === "HIGH") {
    return "alto";
  }

  if (value === "MEDIUM") {
    return "medio";
  }

  return "baixo";
}

function buildPncpOpportunityUrl(numeroControlePncp: string) {
  const match = numeroControlePncp.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!match) {
    return "https://pncp.gov.br/app/editais";
  }

  const cnpj = match[1];
  const sequencial = Number(match[2]);
  const ano = match[3];
  return `https://pncp.gov.br/app/editais/${cnpj}/${ano}/${sequencial}`;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function clampInt(
  value: number | undefined | null,
  min: number,
  max: number,
  fallback: number
) {
  const numeric = Number(value);
  if (!Number.isFinite(numeric)) {
    return fallback;
  }

  return Math.max(min, Math.min(max, Math.trunc(numeric)));
}
