import type { OpportunityPipelineStage } from "@prisma/client";

import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { listOpportunityPipelineColumns } from "@/server/services/opportunity/opportunity-pipeline-column-service";

export type OpportunityPipelineManualCardRecord = {
  id: string;
  title: string;
  description: string | null;
  columnId: string;
  stage: OpportunityPipelineStage | null;
  createdAt: string;
  updatedAt: string;
};

function toRecord(input: {
  id: string;
  title: string;
  description: string | null;
  columnId: string;
  stage: OpportunityPipelineStage | null;
  createdAt: Date;
  updatedAt: Date;
}): OpportunityPipelineManualCardRecord {
  return {
    id: input.id,
    title: input.title,
    description: input.description,
    columnId: input.columnId,
    stage: input.stage,
    createdAt: input.createdAt.toISOString(),
    updatedAt: input.updatedAt.toISOString()
  };
}

async function assertColumnOwnership(userId: string, columnId: string) {
  const column = await prisma.opportunityPipelineColumn.findFirst({
    where: {
      id: columnId,
      userId
    },
    select: {
      id: true,
      linkedStage: true
    }
  });

  if (!column) {
    throw new AppError({
      message: "Coluna do pipeline não encontrada para sua conta.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return column;
}

export async function listOpportunityPipelineManualCards(userId: string) {
  await listOpportunityPipelineColumns(userId);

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
      columnId: true,
      stage: true,
      createdAt: true,
      updatedAt: true
    }
  });

  return rows
    .filter((row): row is typeof row & { columnId: string } => typeof row.columnId === "string")
    .map(toRecord);
}

export async function createOpportunityPipelineManualCard(input: {
  userId: string;
  title: string;
  description?: string | null;
  columnId: string;
}) {
  const column = await assertColumnOwnership(input.userId, input.columnId);

  const created = await prisma.opportunityPipelineManualCard.create({
    data: {
      userId: input.userId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      columnId: column.id,
      stage: column.linkedStage ?? null
    },
    select: {
      id: true,
      title: true,
      description: true,
      columnId: true,
      stage: true,
      createdAt: true,
      updatedAt: true
    }
  });

  if (!created.columnId) {
    throw new AppError({
      message: "Falha ao associar o card à coluna do pipeline.",
      code: "OPPORTUNITY_MANUAL_CARD_COLUMN_MISSING",
      statusCode: 500
    });
  }

  return toRecord({
    ...created,
    columnId: created.columnId
  });
}

export async function updateOpportunityPipelineManualCard(input: {
  userId: string;
  cardId: string;
  title?: string;
  description?: string | null;
  columnId?: string;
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

  const nextColumn = input.columnId
    ? await assertColumnOwnership(input.userId, input.columnId)
    : null;

  const updated = await prisma.opportunityPipelineManualCard.update({
    where: {
      id: existing.id
    },
    data: {
      title: input.title === undefined ? undefined : input.title.trim(),
      description:
        input.description === undefined ? undefined : input.description?.trim() || null,
      columnId: nextColumn?.id ?? undefined,
      stage: nextColumn ? nextColumn.linkedStage ?? null : undefined
    },
    select: {
      id: true,
      title: true,
      description: true,
      columnId: true,
      stage: true,
      createdAt: true,
      updatedAt: true
    }
  });

  if (!updated.columnId) {
    throw new AppError({
      message: "Falha ao associar o card à coluna do pipeline.",
      code: "OPPORTUNITY_MANUAL_CARD_COLUMN_MISSING",
      statusCode: 500
    });
  }

  return toRecord({
    ...updated,
    columnId: updated.columnId
  });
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
