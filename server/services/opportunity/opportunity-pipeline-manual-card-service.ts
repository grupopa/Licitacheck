import type { OpportunityPipelineStage } from "@prisma/client";

import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";

export type OpportunityPipelineManualCardRecord = {
  id: string;
  title: string;
  description: string | null;
  stage: OpportunityPipelineStage;
  createdAt: string;
  updatedAt: string;
};

function toRecord(input: {
  id: string;
  title: string;
  description: string | null;
  stage: OpportunityPipelineStage;
  createdAt: Date;
  updatedAt: Date;
}): OpportunityPipelineManualCardRecord {
  return {
    id: input.id,
    title: input.title,
    description: input.description,
    stage: input.stage,
    createdAt: input.createdAt.toISOString(),
    updatedAt: input.updatedAt.toISOString()
  };
}

export async function listOpportunityPipelineManualCards(userId: string) {
  const rows = await prisma.opportunityPipelineManualCard.findMany({
    where: {
      userId
    },
    orderBy: [
      {
        updatedAt: "desc"
      }
    ],
    select: {
      id: true,
      title: true,
      description: true,
      stage: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return rows.map(toRecord);
}

export async function createOpportunityPipelineManualCard(input: {
  userId: string;
  title: string;
  description?: string | null;
  stage: OpportunityPipelineStage;
}) {
  const created = await prisma.opportunityPipelineManualCard.create({
    data: {
      userId: input.userId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      stage: input.stage
    },
    select: {
      id: true,
      title: true,
      description: true,
      stage: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return toRecord(created);
}

export async function updateOpportunityPipelineManualCard(input: {
  userId: string;
  cardId: string;
  title?: string;
  description?: string | null;
  stage?: OpportunityPipelineStage;
}) {
  const existing = await prisma.opportunityPipelineManualCard.findFirst({
    where: {
      id: input.cardId,
      userId: input.userId
    },
    select: {
      id: true
    }
  });

  if (!existing) {
    throw new AppError({
      message: "Card manual do pipeline não encontrado.",
      code: "OPPORTUNITY_MANUAL_CARD_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const updated = await prisma.opportunityPipelineManualCard.update({
    where: {
      id: existing.id
    },
    data: {
      title: input.title === undefined ? undefined : input.title.trim(),
      description:
        input.description === undefined ? undefined : input.description?.trim() || null,
      stage: input.stage ?? undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      stage: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return toRecord(updated);
}

export async function deleteOpportunityPipelineManualCard(input: {
  userId: string;
  cardId: string;
}) {
  const existing = await prisma.opportunityPipelineManualCard.findFirst({
    where: {
      id: input.cardId,
      userId: input.userId
    },
    select: {
      id: true
    }
  });

  if (!existing) {
    throw new AppError({
      message: "Card manual do pipeline não encontrado.",
      code: "OPPORTUNITY_MANUAL_CARD_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  await prisma.opportunityPipelineManualCard.delete({
    where: {
      id: existing.id
    }
  });
}
