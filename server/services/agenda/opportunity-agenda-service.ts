import { type OpportunityAgendaStatus } from "@prisma/client";

import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { serverEnv } from "@/server/config/env";
import { resolvePublicBiddingIdentity } from "@/src/lib/bidding/resolve-public-bidding-identity";

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";

export async function addOpportunityToAgenda(input: {
  userId: string;
  opportunityId: string;
  createdFrom?: string;
}) {
  const opportunity = await prisma.radarOpportunityIndex.findUnique({
    where: {
      numeroControlePncp: input.opportunityId
    },
    select: {
      numeroControlePncp: true,
      procurementNumber: true,
      publicBiddingLabel: true,
      publicBiddingNumber: true,
      publicBiddingYear: true,
      publicBiddingModality: true,
      publicBiddingIdentitySource: true,
      publicBiddingIdentityConfidence: true,
      pncpControlNumber: true,
      objetoCompra: true,
      queryTextNormalized: true,
      agency: true,
      city: true,
      uf: true,
      modalidadeNome: true,
      valorTotalEstimado: true,
      dataAberturaProposta: true,
      dataEncerramentoProposta: true,
      linkProcessoEletronico: true,
      linkSistemaOrigem: true
    }
  });

  if (!opportunity) {
    throw new AppError({
      message: "Oportunidade nao encontrada no Radar.",
      code: "AGENDA_OPPORTUNITY_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const eventDate = opportunity.dataEncerramentoProposta ?? opportunity.dataAberturaProposta;
  if (!eventDate) {
    throw new AppError({
      message: "Esta oportunidade ainda nao tem data-chave para entrar na agenda.",
      code: "AGENDA_OPPORTUNITY_DATE_MISSING",
      statusCode: 422,
      exposeMessage: true
    });
  }

  const item = await prisma.opportunityAgendaItem.upsert({
    where: {
      userId_opportunityId: {
        userId: input.userId,
        opportunityId: opportunity.numeroControlePncp
      }
    },
    update: {
      eventDate,
      title: buildOpportunityTitle(opportunity),
      agency: opportunity.agency,
      modality: opportunity.modalidadeNome,
      location: [opportunity.city, opportunity.uf].filter(Boolean).join("/") || null,
      estimatedValue: opportunity.valorTotalEstimado,
      radarUrl: buildRadarUrl(opportunity.numeroControlePncp),
      officialUrl: opportunity.linkProcessoEletronico ?? opportunity.linkSistemaOrigem,
      status: "PLANNED"
    },
    create: {
      userId: input.userId,
      opportunityId: opportunity.numeroControlePncp,
      eventDate,
      title: buildOpportunityTitle(opportunity),
      agency: opportunity.agency,
      modality: opportunity.modalidadeNome,
      location: [opportunity.city, opportunity.uf].filter(Boolean).join("/") || null,
      estimatedValue: opportunity.valorTotalEstimado,
      radarUrl: buildRadarUrl(opportunity.numeroControlePncp),
      officialUrl: opportunity.linkProcessoEletronico ?? opportunity.linkSistemaOrigem,
      createdFrom: input.createdFrom ?? "manual"
    }
  });

  return serializeAgendaItem(item);
}

export async function listOpportunityAgenda(input: {
  userId: string;
  start?: Date;
  end?: Date;
}) {
  const window = resolveAgendaWindow(input.start, input.end);
  const items = await prisma.opportunityAgendaItem.findMany({
    where: {
      userId: input.userId,
      eventDate: {
        gte: window.start,
        lt: window.end
      },
      status: {
        notIn: ["DISMISSED", "DONE"]
      }
    },
    orderBy: [
      {
        eventDate: "asc"
      },
      {
        createdAt: "asc"
      }
    ],
    include: {
      opportunity: {
        select: {
          dataAberturaProposta: true,
          dataEncerramentoProposta: true,
          dataPublicacaoPncp: true
        }
      }
    }
  });

  return {
    start: window.start.toISOString(),
    end: window.end.toISOString(),
    items: items.map((item) =>
      serializeAgendaItem(item, {
        deadlineType: inferAgendaDeadlineType({
          eventDate: item.eventDate,
          openingAt: item.opportunity.dataAberturaProposta,
          closingAt: item.opportunity.dataEncerramentoProposta,
          publishedAt: item.opportunity.dataPublicacaoPncp
        })
      })
    )
  };
}

export async function updateOpportunityAgendaItem(input: {
  userId: string;
  id: string;
  status?: OpportunityAgendaStatus;
  notes?: string | null;
  eventDate?: Date;
}) {
  const existing = await prisma.opportunityAgendaItem.findFirst({
    where: {
      id: input.id,
      userId: input.userId
    },
    select: {
      id: true
    }
  });

  if (!existing) {
    throw new AppError({
      message: "Item de agenda nao encontrado.",
      code: "AGENDA_ITEM_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const item = await prisma.opportunityAgendaItem.update({
    where: {
      id: existing.id
    },
    data: {
      status: input.status,
      notes: input.notes === undefined ? undefined : input.notes,
      eventDate: input.eventDate
    }
  });

  return serializeAgendaItem(item);
}

export async function removeOpportunityAgendaItem(input: {
  userId: string;
  id: string;
}) {
  const existing = await prisma.opportunityAgendaItem.findFirst({
    where: {
      id: input.id,
      userId: input.userId
    },
    select: { id: true }
  });

  if (!existing) {
    throw new AppError({
      message: "Item de agenda nao encontrado.",
      code: "AGENDA_ITEM_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await prisma.opportunityAgendaItem.delete({
    where: { id: existing.id }
  });
}

export async function removeAgendaItemByOpportunityId(input: {
  userId: string;
  opportunityId: string;
}) {
  await prisma.opportunityAgendaItem.deleteMany({
    where: {
      userId: input.userId,
      opportunityId: input.opportunityId
    }
  });
}

function resolveAgendaWindow(start?: Date, end?: Date) {
  if (start && end && start < end) {
    return { start, end };
  }

  const now = new Date();
  const localDateKey = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);
  const localStart = new Date(`${localDateKey}T03:00:00.000Z`);
  const weekday = getSaoPauloWeekday(now);
  const monday = addDays(localStart, -(weekday - 1));
  return {
    start: monday,
    end: addDays(monday, 7)
  };
}

function buildOpportunityTitle(opportunity: {
  procurementNumber: string | null;
  publicBiddingLabel?: string | null;
  publicBiddingNumber?: string | null;
  publicBiddingYear?: string | null;
  publicBiddingModality?: string | null;
  publicBiddingIdentitySource?: string | null;
  publicBiddingIdentityConfidence?: string | null;
  pncpControlNumber?: string | null;
  numeroControlePncp: string;
  objetoCompra: string | null;
  queryTextNormalized: string | null;
}) {
  const identity = resolvePublicBiddingIdentity({
    title: opportunity.publicBiddingLabel,
    numeroCompra: opportunity.procurementNumber,
    numeroControlePncp: opportunity.pncpControlNumber ?? opportunity.numeroControlePncp
  });
  const edital = identity.publicLabel ?? `ID PNCP ${opportunity.numeroControlePncp}`;
  const object = (opportunity.objetoCompra ?? opportunity.queryTextNormalized ?? "").trim();
  return object ? `${edital} - ${truncate(object, 90)}` : edital;
}

function buildRadarUrl(opportunityId: string) {
  return `${serverEnv.APP_BASE_URL.replace(/\/+$/, "")}/radar/detalhe?controle=${encodeURIComponent(opportunityId)}`;
}

function serializeAgendaItem(item: {
  id: string;
  opportunityId: string;
  status: OpportunityAgendaStatus;
  eventDate: Date;
  title: string;
  agency: string | null;
  modality: string | null;
  location: string | null;
  estimatedValue: number | null;
  radarUrl: string | null;
  officialUrl: string | null;
  notes: string | null;
  createdFrom: string;
}, extras?: { deadlineType?: string | null }) {
  return {
    id: item.id,
    opportunityId: item.opportunityId,
    status: item.status,
    eventDate: item.eventDate.toISOString(),
    title: item.title,
    agency: item.agency,
    modality: item.modality,
    location: item.location,
    estimatedValue: item.estimatedValue,
    radarUrl: item.radarUrl,
    officialUrl: item.officialUrl,
    notes: item.notes,
    createdFrom: item.createdFrom,
    deadlineType: extras?.deadlineType ?? null
  };
}

function inferAgendaDeadlineType(input: {
  eventDate: Date;
  openingAt: Date | null;
  closingAt: Date | null;
  publishedAt: Date | null;
}) {
  const eventTime = input.eventDate.getTime();
  if (input.closingAt && Math.abs(input.closingAt.getTime() - eventTime) <= 60_000) {
    return "PROPOSAL_DEADLINE";
  }

  if (input.openingAt && Math.abs(input.openingAt.getTime() - eventTime) <= 60_000) {
    return "PUBLIC_SESSION";
  }

  if (input.publishedAt && Math.abs(input.publishedAt.getTime() - eventTime) <= 60_000) {
    return "PUBLICATION";
  }

  if (input.closingAt && eventTime < input.closingAt.getTime()) {
    return "PROPOSAL_WINDOW";
  }

  return "KEY_DATE";
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setUTCDate(copy.getUTCDate() + days);
  return copy;
}

function getSaoPauloWeekday(date: Date) {
  const label = new Intl.DateTimeFormat("en-US", {
    timeZone: SAO_PAULO_TIME_ZONE,
    weekday: "short"
  }).format(date);
  return ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].indexOf(label) + 1 || 1;
}

function truncate(value: string, maxLength: number) {
  const normalized = value.replace(/\s+/g, " ").trim();
  return normalized.length <= maxLength ? normalized : `${normalized.slice(0, maxLength - 1)}...`;
}
