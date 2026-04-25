import type { OpportunityPipelineStage } from "@prisma/client";

import { OPPORTUNITY_PIPELINE_COLUMNS } from "@/lib/opportunity-pipeline";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";

const SYSTEM_VISIBLE_STAGES = new Set<OpportunityPipelineStage>([
  "EM_ANALISE",
  "APROVADA",
  "DESCARTADA",
  "ACOMPANHAMENTO"
]);

export type OpportunityPipelineColumnRecord = {
  id: string;
  title: string;
  description: string | null;
  linkedStage: OpportunityPipelineStage | null;
  isSystem: boolean;
  displayOrder: number;
};

function defaultSystemColumns() {
  return OPPORTUNITY_PIPELINE_COLUMNS.filter((column) =>
    SYSTEM_VISIBLE_STAGES.has(column.id)
  ).map((column, index) => ({
    title: column.label,
    description: column.hint,
    linkedStage: column.id,
    displayOrder: index
  }));
}

function toRecord(input: {
  id: string;
  title: string;
  description: string | null;
  linkedStage: OpportunityPipelineStage | null;
  displayOrder: number;
}): OpportunityPipelineColumnRecord {
  return {
    id: input.id,
    title: input.title,
    description: input.description,
    linkedStage: input.linkedStage,
    isSystem: input.linkedStage !== null,
    displayOrder: input.displayOrder
  };
}

async function ensureSystemColumns(userId: string) {
  const existing = await prisma.opportunityPipelineColumn.findMany({
    where: {
      userId
    },
    select: {
      id: true,
      title: true,
      description: true,
      linkedStage: true,
      displayOrder: true
    },
    orderBy: {
      displayOrder: "asc"
    }
  });

  const duplicateSystemColumns = new Map<
    OpportunityPipelineStage,
    Array<{
      id: string;
      title: string;
      description: string | null;
      linkedStage: OpportunityPipelineStage | null;
      displayOrder: number;
    }>
  >();

  for (const row of existing) {
    if (!row.linkedStage) {
      continue;
    }

    const current = duplicateSystemColumns.get(row.linkedStage) ?? [];
    current.push(row);
    duplicateSystemColumns.set(row.linkedStage, current);
  }

  const duplicateCleanupOps = Array.from(duplicateSystemColumns.values()).flatMap((rows) => {
    if (rows.length <= 1) {
      return [];
    }

    const [keeper, ...duplicates] = rows.sort((left, right) => {
      if (left.displayOrder !== right.displayOrder) {
        return left.displayOrder - right.displayOrder;
      }

      return left.id.localeCompare(right.id);
    });

    if (!keeper) {
      return [];
    }

    return duplicates.flatMap((duplicate) => [
      prisma.opportunityPipelineManualCard.updateMany({
        where: {
          userId,
          columnId: duplicate.id
        },
        data: {
          columnId: keeper.id,
          stage: keeper.linkedStage
        }
      }),
      prisma.opportunityPipelineColumn.delete({
        where: {
          id: duplicate.id
        }
      })
    ]);
  });

  if (duplicateCleanupOps.length > 0) {
    await prisma.$transaction(duplicateCleanupOps);
  }

  const dedupedExisting =
    duplicateCleanupOps.length > 0
      ? await prisma.opportunityPipelineColumn.findMany({
          where: {
            userId
          },
          select: {
            id: true,
            title: true,
            description: true,
            linkedStage: true,
            displayOrder: true
          },
          orderBy: {
            displayOrder: "asc"
          }
        })
      : existing;

  const defaults = defaultSystemColumns();
  const byStage = new Map(dedupedExisting.map((row) => [row.linkedStage, row]));
  const missing = defaults.filter((column) => !byStage.has(column.linkedStage));

  if (missing.length > 0) {
    for (const column of missing) {
      await prisma.opportunityPipelineColumn.create({
        data: {
          userId,
          title: column.title,
          description: column.description,
          linkedStage: column.linkedStage,
          displayOrder: column.displayOrder
        }
      });
    }
  }

  const syncedRows = await prisma.opportunityPipelineColumn.findMany({
    where: {
      userId
    },
    select: {
      id: true,
      title: true,
      description: true,
      linkedStage: true,
      displayOrder: true
    },
    orderBy: {
      displayOrder: "asc"
    }
  });

  const normalizedRows = sortColumnsForStorage(syncedRows);
  const reorderingOps = normalizedRows.flatMap((row, index) =>
    row.displayOrder === index
      ? []
      : [
          prisma.opportunityPipelineColumn.update({
            where: {
              id: row.id
            },
            data: {
              displayOrder: index
            }
          })
        ]
  );

  if (reorderingOps.length > 0) {
    await prisma.$transaction(reorderingOps);
  }

  const finalRows =
    reorderingOps.length > 0
      ? await prisma.opportunityPipelineColumn.findMany({
          where: {
            userId
          },
          select: {
            id: true,
            title: true,
            description: true,
            linkedStage: true,
            displayOrder: true
          },
          orderBy: {
            displayOrder: "asc"
          }
        })
      : syncedRows;

  const systemRows = finalRows.filter((row) => row.linkedStage !== null);
  const manualCardsWithoutColumn = await prisma.opportunityPipelineManualCard.findMany({
    where: {
      userId,
      columnId: null
    },
    select: {
      id: true,
      stage: true
    }
  });

  if (manualCardsWithoutColumn.length > 0) {
    for (const card of manualCardsWithoutColumn) {
      const normalizedStage =
        card.stage === "NOVA_OPORTUNIDADE" || card.stage === "EM_TRIAGEM"
          ? "EM_ANALISE"
          : card.stage;
      const targetColumn = systemRows.find((column) => column.linkedStage === normalizedStage);
      if (!targetColumn) {
        continue;
      }

      await prisma.opportunityPipelineManualCard.update({
        where: {
          id: card.id
        },
        data: {
          columnId: targetColumn.id
        }
      });
    }
  }

  return finalRows.map(toRecord);
}

function sortColumnsForStorage(
  rows: Array<{
    id: string;
    title: string;
    description: string | null;
    linkedStage: OpportunityPipelineStage | null;
    displayOrder: number;
  }>
) {
  return [...rows].sort((left, right) => {
    if (left.displayOrder !== right.displayOrder) {
      return left.displayOrder - right.displayOrder;
    }

    if (left.linkedStage && right.linkedStage && left.linkedStage !== right.linkedStage) {
      const defaultOrder = defaultSystemColumns().map((column) => column.linkedStage);
      return defaultOrder.indexOf(left.linkedStage) - defaultOrder.indexOf(right.linkedStage);
    }

    if (left.linkedStage && !right.linkedStage) {
      return -1;
    }

    if (!left.linkedStage && right.linkedStage) {
      return 1;
    }

    return left.id.localeCompare(right.id);
  });
}

export async function listOpportunityPipelineColumns(userId: string) {
  return ensureSystemColumns(userId);
}

export async function createOpportunityPipelineColumn(input: {
  userId: string;
  title: string;
  description?: string | null;
}) {
  const columns = await ensureSystemColumns(input.userId);
  const displayOrder =
    columns.length === 0 ? 0 : Math.max(...columns.map((column) => column.displayOrder)) + 1;

  const created = await prisma.opportunityPipelineColumn.create({
    data: {
      userId: input.userId,
      title: input.title.trim(),
      description: input.description?.trim() || null,
      linkedStage: null,
      displayOrder
    },
    select: {
      id: true,
      title: true,
      description: true,
      linkedStage: true,
      displayOrder: true
    }
  });

  return toRecord(created);
}

export async function updateOpportunityPipelineColumn(input: {
  userId: string;
  columnId: string;
  title?: string;
  description?: string | null;
  direction?: "left" | "right";
}) {
  const columns = await ensureSystemColumns(input.userId);
  const index = columns.findIndex((column) => column.id === input.columnId);

  if (index === -1) {
    throw new AppError({
      message: "Coluna do pipeline não encontrada.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const target = columns[index];
  if (!target) {
    throw new AppError({
      message: "Coluna do pipeline não encontrada.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  if (target.isSystem && (input.title !== undefined || input.description !== undefined)) {
    throw new AppError({
      message: "As colunas padrão do sistema podem ser movidas, mas não renomeadas.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_SYSTEM_IMMUTABLE",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (input.direction) {
    const delta = input.direction === "left" ? -1 : 1;
    const swapIndex = index + delta;
    const swapTarget = columns[swapIndex];

    if (swapTarget) {
      await prisma.$transaction([
        prisma.opportunityPipelineColumn.update({
          where: {
            id: target.id
          },
          data: {
            displayOrder: swapTarget.displayOrder
          }
        }),
        prisma.opportunityPipelineColumn.update({
          where: {
            id: swapTarget.id
          },
          data: {
            displayOrder: target.displayOrder
          }
        })
      ]);
    }
  }

  if (input.title !== undefined || input.description !== undefined) {
    await prisma.opportunityPipelineColumn.update({
      where: {
        id: target.id
      },
      data: {
        title: input.title === undefined ? undefined : input.title.trim(),
        description:
          input.description === undefined ? undefined : input.description?.trim() || null
      }
    });
  }

  const updatedRows = await prisma.opportunityPipelineColumn.findMany({
    where: {
      userId: input.userId
    },
    select: {
      id: true,
      title: true,
      description: true,
      linkedStage: true,
      displayOrder: true
    },
    orderBy: {
      displayOrder: "asc"
    }
  });

  const updated = updatedRows.find((row) => row.id === target.id);
  if (!updated) {
    throw new AppError({
      message: "Coluna do pipeline não encontrada.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  return toRecord(updated);
}

export async function deleteOpportunityPipelineColumn(input: {
  userId: string;
  columnId: string;
}) {
  const columns = await ensureSystemColumns(input.userId);
  const target = columns.find((column) => column.id === input.columnId);

  if (!target) {
    throw new AppError({
      message: "Coluna do pipeline não encontrada.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  if (target.isSystem) {
    throw new AppError({
      message: "As colunas padrão do sistema não podem ser excluídas.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_SYSTEM_DELETE_FORBIDDEN",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const fallbackColumn = columns.find((column) => column.linkedStage === "EM_ANALISE");
  if (!fallbackColumn) {
    throw new AppError({
      message: "Não foi possível localizar a coluna padrão para receber os cards.",
      code: "OPPORTUNITY_PIPELINE_COLUMN_DEFAULT_MISSING",
      statusCode: 500
    });
  }

  await prisma.$transaction([
    prisma.opportunityPipelineManualCard.updateMany({
      where: {
        userId: input.userId,
        columnId: target.id
      },
      data: {
        columnId: fallbackColumn.id,
        stage: fallbackColumn.linkedStage
      }
    }),
    prisma.opportunityPipelineColumn.delete({
      where: {
        id: target.id
      }
    })
  ]);
}
