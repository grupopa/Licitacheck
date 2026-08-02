import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";

const radarSearchLogLogger = logger.child({
  scope: "radar-search-log-service"
});

export type RadarSearchLogInput = {
  userId?: string | null;
  query?: string | null;
  ufScope?: string | null;
  city?: string | null;
  modalityScope?: string | null;
  daysBack?: number | null;
  page?: number | null;
  pageSize?: number | null;
  onlyOpen?: boolean;
  source: string;
  success: boolean;
  totalResults?: number | null;
  returnedResults?: number | null;
  durationMs?: number | null;
  errorCode?: string | null;
  errorMessage?: string | null;
};

function normalizeText(value: string | null | undefined, maxLength: number) {
  if (!value) {
    return null;
  }

  const normalized = value.trim();
  if (!normalized) {
    return null;
  }

  return normalized.slice(0, maxLength);
}

function normalizeInteger(value: number | null | undefined, min: number, max: number) {
  if (!Number.isFinite(value)) {
    return null;
  }

  const normalized = Math.trunc(value as number);
  if (normalized < min || normalized > max) {
    return null;
  }

  return normalized;
}

export async function createRadarSearchLog(input: RadarSearchLogInput) {
  try {
    await prisma.radarSearchLog.create({
      data: {
        userId: normalizeText(input.userId, 64),
        query: normalizeText(input.query, 220),
        ufScope: normalizeText(input.ufScope, 120),
        city: normalizeText(input.city, 120),
        modalityScope: normalizeText(input.modalityScope, 220),
        daysBack: normalizeInteger(input.daysBack, 1, 3650),
        page: normalizeInteger(input.page, 1, 10000),
        pageSize: normalizeInteger(input.pageSize, 1, 200),
        onlyOpen: input.onlyOpen !== false,
        source: normalizeText(input.source, 80) ?? "unknown",
        success: input.success === true,
        totalResults: normalizeInteger(input.totalResults, 0, 5_000_000),
        returnedResults: normalizeInteger(input.returnedResults, 0, 5000),
        durationMs: normalizeInteger(input.durationMs, 0, 600_000),
        errorCode: normalizeText(input.errorCode, 120),
        errorMessage: normalizeText(input.errorMessage, 320)
      }
    });
  } catch (error) {
    radarSearchLogLogger.warn("Failed to persist radar search log.", {
      error,
      source: input.source,
      success: input.success
    });
  }
}

export async function listRadarSearchLogs(input?: {
  limit?: number;
  source?: string;
  success?: boolean;
  userId?: string;
}) {
  const takeRaw = Number(input?.limit);
  const take = Number.isFinite(takeRaw)
    ? Math.min(Math.max(Math.trunc(takeRaw), 1), 200)
    : 50;
  const source = normalizeText(input?.source, 80);
  const userId = normalizeText(input?.userId, 64);
  const success =
    typeof input?.success === "boolean" ? input.success : undefined;

  try {
    return await prisma.radarSearchLog.findMany({
      where: {
        source: source ?? undefined,
        userId: userId ?? undefined,
        success
      },
      orderBy: {
        createdAt: "desc"
      },
      take
    });
  } catch (error) {
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      (error.code === "P2021" || error.code === "P2022")
    ) {
      radarSearchLogLogger.warn("Radar search log table unavailable while listing logs.", {
        error
      });
      return [];
    }

    throw error;
  }
}
