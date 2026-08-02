import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  monitorTerms,
  simpleHash,
  type MonitorTermsParams,
  type MonitorTermsResult,
  type QueridoDiarioPublication,
  type PublicationType
} from "@/server/services/radar/querido-diario-connector";
import type { OfficialGazetteClippingSource } from "@prisma/client";

const clipLogger = logger.child({ scope: "official-gazette-clipping" });

export type CreateMonitorInput = {
  userId?: string | null;
  name: string;
  source?: OfficialGazetteClippingSource;
  terms: string[];
  territoryIds?: string[];
  publicationTypes?: string[];
  startDate?: string;
  endDate?: string;
};

export type UpdateMonitorInput = Partial<CreateMonitorInput> & {
  isActive?: boolean;
};

export type RunMonitorResult = {
  monitorId: string;
  termsSearched: string[];
  totalPublicationsFetched: number;
  newPublicationsSaved: number;
  duplicatesSkipped: number;
  alertsCreated: number;
  byPublicationType: Record<string, number>;
  byTerm: Record<string, number>;
  errors: string[];
  executionTimeMs: number;
};

export type ManualSearchInput = {
  query?: string;
  terms?: string[];
  startDate?: string;
  endDate?: string;
  territoryIds?: string[];
  publicationTypes?: string[];
  limit?: number;
  source?: string;
  save?: boolean;
};

export function computeContentHash(rawId: string | null, date: string | null, city: string | null, text: string): string {
  const input = [
    rawId ?? "",
    date ?? "",
    city ?? "",
    text.slice(0, 500).toLowerCase().trim()
  ].join("|");
  return simpleHash(input);
}

export async function createMonitor(input: CreateMonitorInput) {
  const monitor = await prisma.officialGazetteMonitor.create({
    data: {
      userId: input.userId ?? null,
      name: input.name,
      source: input.source ?? "QUERIDO_DIARIO",
      terms: input.terms as any,
      territoryIds: input.territoryIds as any,
      publicationTypes: input.publicationTypes as any,
      startDate: input.startDate ?? null,
      endDate: input.endDate ?? null,
      isActive: true
    }
  });

  clipLogger.info("Official gazette monitor created.", {
    monitorId: monitor.id,
    name: monitor.name,
    terms: input.terms
  });

  return monitor;
}

export async function listMonitors(userId?: string) {
  return prisma.officialGazetteMonitor.findMany({
    where: userId ? { userId } : {},
    orderBy: { createdAt: "desc" }
  });
}

export async function updateMonitor(id: string, input: UpdateMonitorInput) {
  const data: Record<string, unknown> = {};
  if (input.name !== undefined) data.name = input.name;
  if (input.terms !== undefined) data.terms = input.terms;
  if (input.territoryIds !== undefined) data.territoryIds = input.territoryIds;
  if (input.publicationTypes !== undefined) data.publicationTypes = input.publicationTypes;
  if (input.startDate !== undefined) data.startDate = input.startDate;
  if (input.endDate !== undefined) data.endDate = input.endDate;
  if (input.isActive !== undefined) data.isActive = input.isActive;

  return prisma.officialGazetteMonitor.update({ where: { id }, data });
}

export async function disableMonitor(id: string) {
  return prisma.officialGazetteMonitor.update({
    where: { id },
    data: { isActive: false }
  });
}

export async function getMonitor(id: string) {
  return prisma.officialGazetteMonitor.findUnique({ where: { id } });
}

export async function runMonitor(monitorId: string): Promise<RunMonitorResult> {
  const startTime = Date.now();
  const errors: string[] = [];

  const monitor = await prisma.officialGazetteMonitor.findUnique({ where: { id: monitorId } });

  if (!monitor || !monitor.isActive) {
    throw new Error("Monitor not found or inactive.");
  }

  const terms = monitor.terms as string[];
  if (!terms || terms.length === 0) {
    throw new Error("Monitor has no terms configured.");
  }

  const monitorParams: MonitorTermsParams = {
    terms,
    startDate: monitor.startDate ?? undefined,
    endDate: monitor.endDate ?? undefined,
    territoryIds: monitor.territoryIds as string[] | undefined,
    publicationTypes: monitor.publicationTypes as string[] | undefined,
    limitPerTerm: 10
  };

  clipLogger.info("Running official gazette monitor.", {
    monitorId,
    name: monitor.name,
    terms
  });

  let result: MonitorTermsResult;
  try {
    result = await monitorTerms(monitorParams);
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    errors.push(msg);
    clipLogger.warn("Monitor run failed.", { monitorId, error: msg });

    return {
      monitorId,
      termsSearched: terms,
      totalPublicationsFetched: 0,
      newPublicationsSaved: 0,
      duplicatesSkipped: 0,
      alertsCreated: 0,
      byPublicationType: {},
      byTerm: {},
      errors,
      executionTimeMs: Date.now() - startTime
    };
  }

  if (result.publications.length === 0) {
    await updateMonitorLastRun(monitorId, startTime);
    return {
      monitorId,
      termsSearched: terms,
      totalPublicationsFetched: 0,
      newPublicationsSaved: 0,
      duplicatesSkipped: 0,
      alertsCreated: 0,
      byPublicationType: result.byType,
      byTerm: result.byTerm,
      errors,
      executionTimeMs: Date.now() - startTime
    };
  }

  const { saved, skipped } = await savePublications(
    result.publications,
    monitor.source
  );

  const { created } = await createAlerts(monitorId, result.publications, monitor.userId);

  await updateMonitorLastRun(monitorId, startTime);

  clipLogger.info("Official gazette monitor run completed.", {
    monitorId,
    saved,
    skipped,
    alertsCreated: created,
    executionMs: Date.now() - startTime
  });

  return {
    monitorId,
    termsSearched: terms,
    totalPublicationsFetched: result.publications.length,
    newPublicationsSaved: saved,
    duplicatesSkipped: skipped,
    alertsCreated: created,
    byPublicationType: result.byType,
    byTerm: result.byTerm,
    errors,
    executionTimeMs: Date.now() - startTime
  };
}

async function updateMonitorLastRun(monitorId: string, startTime: number) {
  await prisma.officialGazetteMonitor.update({
    where: { id: monitorId },
    data: { lastRunAt: new Date(startTime) }
  }).catch((error) => {
    clipLogger.warn("Failed to update monitor lastRunAt.", { monitorId, error });
  });
}

async function savePublications(
  publications: QueridoDiarioPublication[],
  source: OfficialGazetteClippingSource
) {
  let saved = 0;
  let skipped = 0;

  for (const pub of publications) {
    const contentHash = computeContentHash(
      pub.sourceRawId,
      pub.publicationDate,
      pub.city,
      pub.text
    );

    try {
      await prisma.officialGazettePublication.upsert({
        where: {
          source_contentHash: {
            source,
            contentHash
          }
        },
        create: {
          source,
          sourceRawId: pub.sourceRawId,
          sourceUrl: pub.sourceUrl,
          publicationDate: pub.publicationDate,
          diaryName: pub.diaryName,
          city: pub.city,
          state: pub.state,
          title: pub.title,
          text: pub.text.slice(0, 5000),
          publicationType: pub.publicationType,
          matchedTerms: pub.matchedTerms,
          relatedCnpjs: pub.relatedCnpj ? [pub.relatedCnpj] : [],
          relatedCompanyNames: pub.relatedCompanyName ? [pub.relatedCompanyName] : [],
          rawPayload: (pub.rawPayload ?? null) as any,
          contentHash
        },
        update: {
          text: pub.text.slice(0, 5000),
          publicationType: pub.publicationType,
          matchedTerms: pub.matchedTerms,
          relatedCnpjs: pub.relatedCnpj ? [pub.relatedCnpj] : [],
          sourceUrl: pub.sourceUrl
        }
      });
      saved++;
    } catch (error: any) {
      if (error?.code === "P2002") {
        skipped++;
      } else {
        clipLogger.warn("Failed to save publication.", {
          sourceRawId: pub.sourceRawId,
          error
        });
        skipped++;
      }
    }
  }

  return { saved, skipped };
}

async function createAlerts(
  monitorId: string,
  publications: QueridoDiarioPublication[],
  userId: string | null
) {
  let created = 0;
  let duplicates = 0;

  for (const pub of publications) {
    const publication = await findPublicationBySourceAndHash(pub);

    if (!publication) continue;

    for (const term of pub.matchedTerms ?? []) {
      try {
        await prisma.officialGazetteAlert.create({
          data: {
            monitorId,
            publicationId: publication.id,
            userId,
            matchedTerm: term,
            publicationType: pub.publicationType,
            status: "NEW"
          }
        });
        created++;
      } catch (error: any) {
        if (error?.code === "P2002") {
          duplicates++;
        } else {
          clipLogger.warn("Failed to create alert.", { monitorId, term, error });
        }
      }
    }
  }

  return { created, duplicates };
}

async function findPublicationBySourceAndHash(pub: QueridoDiarioPublication) {
  const contentHash = computeContentHash(
    pub.sourceRawId,
    pub.publicationDate,
    pub.city,
    pub.text
  );

  return prisma.officialGazettePublication.findUnique({
    where: {
      source_contentHash: {
        source: "QUERIDO_DIARIO",
        contentHash
      }
    }
  });
}

export async function listPublications(params: {
  source?: string;
  publicationType?: string;
  limit?: number;
  offset?: number;
}) {
  return prisma.officialGazettePublication.findMany({
    where: {
      ...(params.source ? { source: params.source as any } : {}),
      ...(params.publicationType ? { publicationType: params.publicationType } : {})
    },
    orderBy: { createdAt: "desc" },
    take: params.limit ?? 50,
    skip: params.offset ?? 0
  });
}

export async function listAlerts(params: {
  monitorId?: string;
  userId?: string;
  status?: string;
  limit?: number;
  offset?: number;
}) {
  return prisma.officialGazetteAlert.findMany({
    where: {
      ...(params.monitorId ? { monitorId: params.monitorId } : {}),
      ...(params.userId ? { userId: params.userId } : {}),
      ...(params.status ? { status: params.status as any } : {})
    },
    include: {
      publication: true,
      monitor: true
    },
    orderBy: { createdAt: "desc" },
    take: params.limit ?? 50,
    skip: params.offset ?? 0
  });
}

export async function runManualSearch(input: ManualSearchInput) {
  const startTime = Date.now();

  const result = await monitorTerms({
    terms: input.terms ?? (input.query ? [input.query] : []),
    startDate: input.startDate,
    endDate: input.endDate,
    territoryIds: input.territoryIds,
    limitPerTerm: input.limit ?? 10
  });

  let saved = 0;
  let skipped = 0;
  const alertsCreated = 0;

  if (input.save && result.publications.length > 0) {
    const saveResult = await savePublications(
      result.publications,
      (input.source as OfficialGazetteClippingSource) ?? "QUERIDO_DIARIO"
    );
    saved = saveResult.saved;
    skipped = saveResult.skipped;
  }

  return {
    query: input.query,
    saveRequested: input.save ?? false,
    savePerformed: input.save ?? false,
    publicationsSaved: saved,
    duplicatesSkipped: skipped,
    ...result
  };
}
