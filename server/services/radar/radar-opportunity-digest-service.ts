import { Prisma } from "@prisma/client";

import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { sendEmail } from "@/server/notifications/email/email-service";

const digestLogger = logger.child({
  scope: "radar-opportunity-digest-service"
});

const digestDefaultMaxUsers = 200;
const digestDefaultMaxItems = 15;
const digestDefaultCandidatePool = 260;
const terminalStatusTokens = [
  "encerrad",
  "finalizad",
  "homologad",
  "cancelad",
  "revogad",
  "anulad",
  "fracassad",
  "desert"
];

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

export type WeeklyDigestDispatchResult = {
  processedUsers: number;
  sentUsers: number;
  skippedUsers: number;
  failedUsers: number;
  weekKey: string;
};

export async function dispatchWeeklyOpportunityDigests(input?: {
  userId?: string;
  force?: boolean;
  dryRun?: boolean;
  maxUsers?: number;
}) {
  const maxUsers = clampInt(input?.maxUsers, 1, 2_000, digestDefaultMaxUsers);
  const weekKey = buildWeekKey(new Date());
  const targetProfiles = await prisma.userBusinessProfile.findMany({
    where: {
      opportunityDigestEnabled: true,
      cnpj: {
        not: ""
      },
      userId: input?.userId ? input.userId : undefined,
      user: {
        emailVerifiedAt: {
          not: null
        }
      }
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
          email: true,
          emailVerifiedAt: true
        }
      }
    }
  });

  if (!profile?.user || !profile.user.emailVerifiedAt || !profile.opportunityDigestEnabled) {
    return {
      sent: false,
      reason: "profile-disabled"
    };
  }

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
    if (input.force && !input.dryRun) {
      await prisma.radarOpportunityDigestLog.upsert({
        where: {
          userId_weekKey: {
            userId: input.userId,
            weekKey
          }
        },
        update: {
          recipientEmail: profile.opportunityDigestEmail ?? profile.user.email,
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
          recipientEmail: profile.opportunityDigestEmail ?? profile.user.email,
          itemCount: 0,
          opportunityControlNumbers: [],
          sourceSnapshot: {
            reason: "empty-recommendation"
          } as Prisma.InputJsonValue,
          sentAt: new Date()
        }
      });
    }

    return {
      sent: false,
      reason: "empty-recommendation"
    };
  }

  const recipient = profile.opportunityDigestEmail ?? profile.user.email;
  const emailPayload = buildWeeklyDigestEmail({
    recipientName: profile.user.name,
    weekKey,
    topKeywords: recommendation.topKeywords,
    items: recommendation.items
  });

  if (!input.dryRun) {
    await sendEmail({
      to: recipient,
      subject: emailPayload.subject,
      html: emailPayload.html,
      text: emailPayload.text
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
            cnae: recommendation.cnaeSummary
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
            cnae: recommendation.cnaeSummary
          } as Prisma.InputJsonValue,
          sentAt: new Date()
        }
      }),
      prisma.userBusinessProfile.update({
        where: {
          id: profile.id
        },
        data: {
          lastDigestSentAt: new Date()
        }
      })
    ]);
  }

  return {
    sent: true,
    recipient,
    itemCount: recommendation.items.length
  };
}

async function buildWeeklyDigestRecommendation(input: { userId: string }) {
  const [profile, preferences] = await Promise.all([
    prisma.userBusinessProfile.findUnique({
      where: {
        userId: input.userId
      },
      select: {
        cnpj: true,
        companyName: true,
        primaryCnaeCode: true,
        primaryCnaeDescription: true,
        secondaryCnaeDescriptions: true,
        keywordHints: true
      }
    }),
    prisma.radarPreference.findUnique({
      where: {
        userId: input.userId
      },
      select: {
        keywords: true,
        ufs: true,
        city: true,
        daysBack: true
      }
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

  const keywordSet = new Set<string>();
  for (const hint of profile.keywordHints ?? []) {
    const normalized = normalizeLooseText(hint);
    if (normalized.length >= 4) {
      keywordSet.add(normalized);
    }
  }

  for (const token of extractSearchTokens(preferences?.keywords ?? "")) {
    keywordSet.add(token);
  }

  const topKeywords = [...keywordSet].slice(0, 20);
  const daysBack = clampInt(preferences?.daysBack, 1, 365, 45);
  const minDate = new Date();
  minDate.setDate(minDate.getDate() - daysBack);
  const preferredUfs =
    preferences?.ufs?.map((value: string) => value.trim().toUpperCase()).filter(Boolean) ?? [];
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

  const cityPreference = normalizeLooseText(preferences?.city ?? "");
  const scored = candidates
    .filter((candidate) => !isTerminalStatusCandidate(candidate))
    .map((candidate) => ({
      candidate,
      score: scoreOpportunityCandidate(candidate, {
        keywords: topKeywords,
        cityPreference
      })
    }))
    .filter((entry) => entry.score > 0)
    .sort((left, right) => right.score - left.score)
    .slice(0, digestDefaultMaxItems)
    .map((entry) => mapCandidateToDigestItem(entry.candidate));

  return {
    items: scored,
    topKeywords: topKeywords.slice(0, 8),
    cnaeSummary: {
      primary: profile.primaryCnaeDescription ?? null,
      secondaryCount: profile.secondaryCnaeDescriptions.length
    }
  };
}

function scoreOpportunityCandidate(
  candidate: DigestCandidate,
  context: {
    keywords: string[];
    cityPreference: string;
  }
) {
  let score = 0;
  const searchable = candidate.queryTextNormalized ?? "";

  for (const keyword of context.keywords) {
    if (searchable.includes(keyword)) {
      score += keyword.length >= 8 ? 5 : 3;
    }
  }

  const city = normalizeLooseText(candidate.city ?? "");
  if (context.cityPreference && city.includes(context.cityPreference)) {
    score += 6;
  }

  const openingDate = candidate.dataAberturaProposta;
  if (openingDate && openingDate > new Date()) {
    score += 3;
  }

  if (typeof candidate.valorTotalEstimado === "number" && candidate.valorTotalEstimado > 0) {
    score += 1;
  }

  return score;
}

function mapCandidateToDigestItem(candidate: DigestCandidate) {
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
    pncpUrl: buildPncpOpportunityUrl(candidate.numeroControlePncp),
    processUrl: candidate.linkProcessoEletronico ?? candidate.linkSistemaOrigem ?? null,
    radarUrl: `${serverEnv.APP_BASE_URL}/radar`
  };
}

function buildWeeklyDigestEmail(input: {
  recipientName: string;
  weekKey: string;
  topKeywords: string[];
  items: Array<{
    numeroControlePncp: string;
    titulo: string;
    orgao: string;
    local: string;
    modalidade: string;
    abertura: string | null;
    valor: number | null;
    resumo: string;
    pncpUrl: string;
    processUrl: string | null;
    radarUrl: string;
  }>;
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

      return `
        <li style="margin-bottom:16px;padding:14px;border:1px solid #d6dee8;border-radius:10px;">
          <p style="margin:0 0 6px 0;font-weight:700;color:#0f172a;">${escapeHtml(item.titulo)}</p>
          <p style="margin:0 0 6px 0;color:#334155;">${escapeHtml(item.orgao)} • ${escapeHtml(item.local)}</p>
          <p style="margin:0 0 6px 0;color:#334155;">${escapeHtml(item.modalidade)} • Abertura: ${escapeHtml(openingText)} • ${escapeHtml(valueText)}</p>
          <p style="margin:0 0 8px 0;color:#475569;">${escapeHtml(item.resumo || "Resumo nao informado.")}</p>
          <p style="margin:0;">
            <a href="${escapeHtml(item.radarUrl)}" style="color:#0369a1;font-weight:600;">Ver no LicitaCheck</a>
            &nbsp;|&nbsp;
            <a href="${escapeHtml(item.pncpUrl)}" style="color:#0369a1;">Portal oficial</a>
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
        `Valor: ${formatCurrency(item.valor)}\n` +
        `Resumo: ${item.resumo || "Resumo nao informado."}\n` +
        `LicitaCheck: ${item.radarUrl}\n` +
        `Portal oficial: ${item.pncpUrl}\n`
    )
    .join("\n");

  return {
    subject: `Radar semanal de oportunidades - ${weekText}`,
    html: `
      <div style="font-family:Arial,Helvetica,sans-serif;max-width:780px;margin:0 auto;padding:20px;">
        <h2 style="margin:0 0 10px 0;color:#0f172a;">Radar semanal de oportunidades</h2>
        <p style="margin:0 0 12px 0;color:#334155;">Olá, ${safeName}.</p>
        <p style="margin:0 0 12px 0;color:#334155;">${escapeHtml(keywordLine)}</p>
        <p style="margin:0 0 18px 0;color:#334155;">Selecionamos ${input.items.length} oportunidades para sua revisão esta semana.</p>
        <ol style="padding-left:18px;margin:0 0 14px 0;">${htmlItems}</ol>
        <p style="margin:12px 0 0 0;color:#64748b;font-size:12px;">
          Este e-mail foi gerado automaticamente com base no CNPJ e preferências da conta.
        </p>
      </div>
    `,
    text:
      `Radar semanal de oportunidades (${weekText})\n\n` +
      `${keywordLine}\n\n` +
      textItems +
      `\nEste e-mail foi gerado automaticamente com base no CNPJ e preferencias da conta.`
  };
}

function extractSearchTokens(value: string) {
  const normalized = normalizeLooseText(value);
  if (!normalized) {
    return [] as string[];
  }

  return normalized
    .split(" ")
    .map((token) => token.trim())
    .filter((token) => token.length >= 4)
    .slice(0, 24);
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

function isTerminalStatusCandidate(candidate: DigestCandidate) {
  const searchable = `${candidate.queryTextNormalized ?? ""} ${candidate.situacaoNormalized ?? ""}`;
  return terminalStatusTokens.some((token) => searchable.includes(token));
}

function normalizeLooseText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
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
