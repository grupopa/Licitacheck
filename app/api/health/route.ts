import { mkdir } from "node:fs/promises";
import path from "node:path";

import { NextResponse } from "next/server";

import { getIntegrationsHealthSnapshot } from "@/server/config/integrations";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  const checks = {
    database: false,
    storage: {
      uploads: false,
      ocrCache: false,
      emailOutbox: false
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

  const ok = checks.database && checks.storage.uploads && checks.storage.ocrCache;
  const status = ok ? "ok" : "degraded";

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
      privacy: {
        termsVersion: serverEnv.LGPD_TERMS_VERSION,
        privacyPolicyVersion: serverEnv.LGPD_PRIVACY_POLICY_VERSION,
        dsrSlaDays: serverEnv.LGPD_DSR_SLA_DAYS,
        cleanupEnabled: serverEnv.LGPD_CLEANUP_ENABLED
      },
      integrations: getIntegrationsHealthSnapshot()
    },
    {
      status: 200,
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
    return true;
  } catch {
    return false;
  }
}
