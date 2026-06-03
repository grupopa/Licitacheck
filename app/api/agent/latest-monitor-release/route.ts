/**
 * GET /api/agent/latest-monitor-release
 *
 * Public endpoint that returns the current LicitaCheck Monitor release
 * (Electron desktop app) by reading the public Cloudflare R2 manifest.
 *
 * Used by the agent download page (components/monitoring/agent-download-page.tsx)
 * to display the current version and download links.
 *
 * Response shape:
 *   {
 *     ok: true,
 *     version: "1.0.2",
 *     releaseDate: "2026-05-20T19:23:53.685Z" | null,
 *     generatedAt: "...",
 *     source: "r2" | "fallback",
 *     files: {
 *       macArm64: { url, sha512, size } | null,
 *       macX64:   { url, sha512, size } | null,
 *       winX64:   { url, sha512, size } | null,
 *     }
 *   }
 *
 * Cached server-side for 5 minutes (configurable via MONITOR_R2_CACHE_TTL_MS).
 */

import { NextResponse } from "next/server";

import { handleApiRouteError } from "@/server/http/api-response";
import {
  FALLBACK_RELEASE,
  getLatestMonitorRelease,
  pickFile,
  type MonitorReleaseFile,
} from "@/server/services/monitor-release-service";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  try {
    let release;
    let source: "r2" | "fallback" = "r2";

    try {
      release = await getLatestMonitorRelease();
    } catch {
      release = FALLBACK_RELEASE;
      source = "fallback";
    }

    const fileOrNull = (f: MonitorReleaseFile | null) =>
      f
        ? { url: f.url, sha512: f.sha512, size: f.size }
        : null;

    return NextResponse.json({
      ok: true,
      version: release.version,
      releaseDate: release.releaseDate,
      generatedAt: release.generatedAt,
      source,
      files: {
        macArm64: fileOrNull(pickFile(release, "mac-arm64")),
        macX64: fileOrNull(pickFile(release, "mac-x64")),
        winX64: fileOrNull(pickFile(release, "windows")),
      },
    });
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "/api/agent/latest-monitor-release",
      fallbackMessage: "Nao foi possivel obter a versao atual do monitor.",
    });
  }
}
