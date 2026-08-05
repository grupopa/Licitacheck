/**
 * Cron: Elmar Tecnologia Ingestion
 *
 * Fetches licitations from all ~174 Elmar Technology portals
 * (prefeituras, câmaras) across Brazil and inserts into
 * RadarOpportunityIndex via the state portal ingestion pipeline.
 *
 * This route runs ASYNCHRONOUSLY (fire-and-forget) via spawn().
 * The child process handles all ingestion work and logs its own results.
 * The route returns immediately with a job reference.
 *
 * Schedule: Twice a week (Monday and Thursday at 7am BRT)
 * URL: POST https://app.licitacheck.com.br/api/cron/elmar-sync
 * Header: X-Cron-Secret: <CRON_SECRET>
 *
 * Body (optional):
 *   { "dryRun": true }  — count results without persisting
 */

import { spawn } from "node:child_process";
import path from "node:path";
import { NextResponse } from "next/server";
import { logger } from "@/server/infra/logging/logger";
import { assertCronAuthorized } from "@/server/infra/security/cron-auth";

const log = logger.child({ scope: "cron-elmar-sync" });

export const dynamic = "force-dynamic";
export const maxDuration = 300; // 5 min for route itself (spawned process runs longer)

const SCRIPT_PATH = "scripts/cron-elmar-sync-inner.ts";

export async function POST(request: Request) {
  const auth = assertCronAuthorized(request as any);
  if (!auth.ok) {
    return auth.response;
  }

  const startedAt = new Date();
  const jobId = `elmar-${startedAt.toISOString().replace(/[:.]/g, "-")}`;

  let body: { dryRun?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    // no body — use defaults
  }

  log.info("Elmar sync cron triggered (async)", {
    jobId,
    dryRun: body.dryRun ?? false,
  });

  const child = spawn(
    "npx",
    [
      "tsx",
      path.join(process.cwd()!, "scripts", "cron-elmar-sync-inner.ts"),
      ...(body.dryRun ? ["--dry-run"] : [])
    ],
    {
      cwd: process.cwd()!,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    }
  );

  const outputLines: string[] = [];
  const stderrLines: string[] = [];

  child.stdout?.on("data", (chunk) => {
    const line = chunk.toString().trim();
    if (line) outputLines.push(line);
    if (outputLines.length <= 10) log.info("[elmar-sync:stdout]", { line });
  });

  child.stderr?.on("data", (chunk) => {
    const line = chunk.toString().trim();
    if (line) stderrLines.push(line);
    if (stderrLines.length <= 10) log.warn("[elmar-sync:stderr]", { line });
  });

  child.on("close", (code) => {
    log.info("Elmar sync background job exited", {
      jobId,
      exitCode: code,
      stdoutLines: outputLines.length,
      stderrLines: stderrLines.length,
    });
  });

  child.on("error", (err) => {
    log.error("Elmar sync background job error", { jobId, error: String(err) });
  });

  child.unref();

  return NextResponse.json(
    {
      ok: true,
      source: "elmar",
      jobId,
      status: "RUNNING",
      message: "Job started in background. Check systemd logs for progress.",
      startedAt: startedAt.toISOString(),
      dryRun: body.dryRun ?? false,
    },
    {
      headers: {
        "Cache-Control": "no-store",
        "X-Cron-Triggered": startedAt.toISOString(),
        "X-Background-Job": jobId,
      },
    }
  );
}
