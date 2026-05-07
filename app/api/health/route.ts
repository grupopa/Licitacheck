import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import { getIntegrationsHealthSnapshot } from "@/server/config/integrations";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { isSharedRouteCacheConfigured } from "@/server/http/route-cache";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  const since24h = new Date(Date.now() - 24 * 60 * 60 * 1000);
  const checks = {
    database: false,
    storage: {
      uploads: false,
      ocrCache: false,
      emailOutbox: false
    },
    runtime: {
      documentQueueBacklog: 0,
      failedDocumentJobs24h: 0,
      monitoringFresh: true,
      monitoringLastRunAt: null as string | null
    }
  };

  try {
    await prisma.$queryRaw`SELECT 1`;
    checks.database = true;
  } catch {
    checks.database = false;
  }

  checks.storage.uploads = await ensureWritableDirectory(serverEnv.localStorageRoot);
  checks.storage.ocrCache = await ensureWritableDirectory(serverEnv.ocrCacheRoot);
  checks.storage.emailOutbox = await ensureWritableDirectory(serverEnv.emailFileRoot);

  const [documentQueueBacklog, failedDocumentJobs24h, latestMonitoringRun] = await Promise.all([
    prisma.documentIngestionJob.count({
      where: {
        status: {
          in: ["QUEUED", "RETRY", "PROCESSING"]
        }
      }
    }),
    prisma.documentIngestionJob.count({
      where: {
        status: "FAILED",
        updatedAt: {
          gte: since24h
        }
      }
    }),
    prisma.monitoringRunLog.findFirst({
      orderBy: {
        createdAt: "desc"
      },
      select: {
        createdAt: true
      }
    })
  ]).catch(() => [0, 0, null] as const);

  checks.runtime.documentQueueBacklog = documentQueueBacklog;
  checks.runtime.failedDocumentJobs24h = failedDocumentJobs24h;
  checks.runtime.monitoringLastRunAt = latestMonitoringRun?.createdAt.toISOString() ?? null;
  checks.runtime.monitoringFresh = latestMonitoringRun
    ? Date.now() - latestMonitoringRun.createdAt.getTime() <= 2 * 60 * 60 * 1000
    : true;

  const ok = checks.database && checks.storage.uploads && checks.storage.ocrCache;
  const status = ok ? "ok" : "degraded";
  const warnings: string[] = [];

  if (!checks.runtime.monitoringFresh && serverEnv.MONITORING_V2_ENABLED) {
    warnings.push("monitoring_stale");
  }

  if (checks.runtime.documentQueueBacklog >= 40) {
    warnings.push("document_queue_backlog_high");
  }

  if (checks.runtime.failedDocumentJobs24h >= 10) {
    warnings.push("document_queue_failures_high_24h");
  }

  return NextResponse.json(
    {
      ok,
      status,
      service: "LicitaCheck",
      env: serverEnv.NODE_ENV,
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime()),
      responseTimeMs: Date.now() - startedAt,
      checks,
      performance: {
        sharedRouteCacheConfigured: isSharedRouteCacheConfigured()
      },
      warnings,
      privacy: {
        termsVersion: serverEnv.LGPD_TERMS_VERSION,
        privacyPolicyVersion: serverEnv.LGPD_PRIVACY_POLICY_VERSION,
        dsrSlaDays: serverEnv.LGPD_DSR_SLA_DAYS,
        cleanupEnabled: serverEnv.LGPD_CLEANUP_ENABLED
      },
      integrations: getIntegrationsHealthSnapshot()
    },
    {
      status: ok ? 200 : 503,
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}

async function ensureWritableDirectory(relativeOrAbsolutePath: string) {
  try {
    const targetPath = path.resolve(process.cwd(), relativeOrAbsolutePath);
    await mkdir(targetPath, { recursive: true });
    const probePath = path.join(targetPath, `.health-write-probe-${process.pid}`);
    await writeFile(probePath, "ok", "utf8");
    await rm(probePath, { force: true });
    return true;
  } catch {
    return false;
  }
}
