/**
 * Cron: Instar Tecnologia Ingestion
 *
 * Fetches licitations from all 490 Instar Technology portals
 * (prefeituras, câmaras, autarquias) across 17 Brazilian states
 * and inserts into RadarOpportunityIndex via the state portal ingestion pipeline.
 *
 * This route runs ASYNCHRONOUSLY (fire-and-forget) via spawn().
 * The child process handles all ingestion work and logs its own results.
 * The route returns immediately with a job reference.
 *
 * Schedule: Twice a week (Monday and Thursday at 6am BRT)
 * URL: POST https://app.licitacheck.com.br/api/cron/instar-sync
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

const log = logger.child({ scope: "cron-instar-sync" });

export const dynamic = "force-dynamic";
export const maxDuration = 300; // 5 min for route itself (spawned process runs longer)

const SCRIPT_PATH = "scripts/cron-instar-sync.js";

export async function POST(request: Request) {
  const auth = assertCronAuthorized(request as any);
  if (!auth.ok) {
    return auth.response;
  }

  const startedAt = new Date();
  const jobId = `instar-${startedAt.toISOString().replace(/[:.]/g, "-")}`;

  let body: { dryRun?: boolean } = {};
  try {
    body = await request.json();
  } catch {
    // no body — use defaults
  }

  log.info("Instar sync cron triggered (async)", {
    jobId,
    dryRun: body.dryRun ?? false,
  });

  // Spawn background child process — does NOT block the HTTP response.
  // Logs go to journald via the systemd service.
  const child = spawn(
    "npx",
    [
      "tsx",
      path.join(process.cwd()!, "scripts", "cron-instar-sync-inner.ts"),
      ...(body.dryRun ? ["--dry-run"] : [])
    ],
    {
      cwd: process.cwd()!,
      detached: true,
      stdio: ["ignore", "pipe", "pipe"],
      env: { ...process.env },
    }
  );

  // Non-blocking: collect stdout/stderr for a few seconds, then let the child run detached.
  const outputLines: string[] = [];
  const stderrLines: string[] = [];

  child.stdout?.on("data", (chunk) => {
    const line = chunk.toString().trim();
    if (line) outputLines.push(line);
    if (outputLines.length <= 10) log.info("[instar-sync:stdout]", { line });
  });

  child.stderr?.on("data", (chunk) => {
    const line = chunk.toString().trim();
    if (line) stderrLines.push(line);
    if (stderrLines.length <= 10) log.warn("[instar-sync:stderr]", { line });
  });

  child.on("close", (code) => {
    log.info("Instar sync background job exited", {
      jobId,
      exitCode: code,
      stdoutLines: outputLines.length,
      stderrLines: stderrLines.length,
    });
  });

  child.on("error", (err) => {
    log.error("Instar sync background job error", { jobId, error: String(err) });
  });

  // Unref so the parent (HTTP request) doesn't wait for the child.
  child.unref();

  return NextResponse.json(
    {
      ok: true,
      source: "instar",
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
