import { spawn } from "node:child_process";
import { mkdir } from "node:fs/promises";
import path from "node:path";

const isWindows = process.platform === "win32";
const npxCommand = isWindows ? "npx.cmd" : "npx";
const port = process.env.PORT || "3000";
const appRole = process.env.APP_ROLE?.trim().toLowerCase() || "web";
const datasourceUrl = process.env.DATABASE_URL?.trim() ?? "";
const hasPrismaProxyProtocol =
  datasourceUrl.startsWith("prisma://") || datasourceUrl.startsWith("prisma+postgres://");
const configuredPrismaClientEngineType = process.env.PRISMA_CLIENT_ENGINE_TYPE?.trim().toLowerCase();
const shouldPushSchema =
  process.env.NODE_ENV === "production"
    ? true
    : process.env.RUN_DB_PUSH_ON_START !== "false";
const runBackgroundJobsInWeb =
  process.env.RUN_BACKGROUND_JOBS_IN_WEB === undefined
    ? process.env.NODE_ENV === "production"
    : process.env.RUN_BACKGROUND_JOBS_IN_WEB === "true";
const shouldRunBackgroundJobs = appRole === "worker" || (appRole === "web" && runBackgroundJobsInWeb);
const shouldRadarPrewarmOnStart = process.env.RADAR_PREWARM_ON_START === "true";
const radarPrewarmIntervalMinutesRaw = Number(process.env.RADAR_PREWARM_INTERVAL_MINUTES ?? "720");
const radarPrewarmIntervalMinutes =
  Number.isFinite(radarPrewarmIntervalMinutesRaw) &&
  radarPrewarmIntervalMinutesRaw >= 5 &&
  radarPrewarmIntervalMinutesRaw <= 24 * 60
    ? Math.trunc(radarPrewarmIntervalMinutesRaw)
    : 20;
const radarPrewarmIntervalMs = radarPrewarmIntervalMinutes * 60 * 1000;
const radarPrewarmMaxPagesRaw = Number(
  process.env.RADAR_PREWARM_MAX_PAGES ?? process.env.RADAR_INDEX_SYNC_MAX_PAGES ?? "120"
);
const radarPrewarmMaxPages =
  Number.isFinite(radarPrewarmMaxPagesRaw) &&
  radarPrewarmMaxPagesRaw >= 10 &&
  radarPrewarmMaxPagesRaw <= 3_000
    ? Math.trunc(radarPrewarmMaxPagesRaw)
    : undefined;
const shouldRadarDigestScheduler = process.env.RADAR_DIGEST_SCHEDULER_ENABLED === "true";
const shouldRadarDigestRunOnStart = process.env.RADAR_DIGEST_RUN_ON_START === "true";
const radarDigestDryRun = process.env.RADAR_DIGEST_DRY_RUN === "true";
const radarDigestIntervalMinutesRaw = Number(process.env.RADAR_DIGEST_INTERVAL_MINUTES ?? "720");
const radarDigestIntervalMinutes =
  Number.isFinite(radarDigestIntervalMinutesRaw) &&
  radarDigestIntervalMinutesRaw >= 30 &&
  radarDigestIntervalMinutesRaw <= 7 * 24 * 60
    ? Math.trunc(radarDigestIntervalMinutesRaw)
    : 720;
const radarDigestIntervalMs = radarDigestIntervalMinutes * 60 * 1000;
const radarDigestMaxUsersRaw = Number(process.env.RADAR_DIGEST_MAX_USERS ?? "200");
const radarDigestMaxUsers =
  Number.isFinite(radarDigestMaxUsersRaw) &&
  radarDigestMaxUsersRaw >= 1 &&
  radarDigestMaxUsersRaw <= 2_000
    ? Math.trunc(radarDigestMaxUsersRaw)
    : 200;
const shouldMonitoringScheduler =
  process.env.MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED === undefined
    ? process.env.NODE_ENV === "production"
    : process.env.MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED === "true";
const shouldMonitoringRunOnStart =
  process.env.MONITORING_ORCHESTRATOR_RUN_ON_START === undefined
    ? process.env.NODE_ENV === "production"
    : process.env.MONITORING_ORCHESTRATOR_RUN_ON_START === "true";
const monitoringIntervalSecondsRaw = Number(
  process.env.MONITORING_ORCHESTRATOR_INTERVAL_SECONDS ?? "120"
);
const monitoringIntervalSeconds =
  Number.isFinite(monitoringIntervalSecondsRaw) &&
  monitoringIntervalSecondsRaw >= 20 &&
  monitoringIntervalSecondsRaw <= 3600
    ? Math.trunc(monitoringIntervalSecondsRaw)
    : 120;
const monitoringIntervalMs = monitoringIntervalSeconds * 1000;
const monitoringMaxUsersRaw = Number(process.env.MONITORING_ORCHESTRATOR_MAX_USERS ?? "200");
const monitoringMaxUsers =
  Number.isFinite(monitoringMaxUsersRaw) &&
  monitoringMaxUsersRaw >= 1 &&
  monitoringMaxUsersRaw <= 5_000
    ? Math.trunc(monitoringMaxUsersRaw)
    : 200;
const monitoringMaxEventsRaw = Number(process.env.MONITORING_ORCHESTRATOR_MAX_EVENTS ?? "");
const monitoringMaxEvents =
  Number.isFinite(monitoringMaxEventsRaw) &&
  monitoringMaxEventsRaw >= 1 &&
  monitoringMaxEventsRaw <= 500
    ? Math.trunc(monitoringMaxEventsRaw)
    : undefined;
const monitoringPortal = process.env.MONITORING_ORCHESTRATOR_PORTAL?.trim().toLowerCase() || "";
const shouldBootstrapAdmin =
  Boolean(process.env.ADMIN_BOOTSTRAP_EMAIL?.trim()) &&
  Boolean(process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim());
const failOnAdminBootstrapError = process.env.ADMIN_BOOTSTRAP_FAIL_ON_ERROR === "true";
let radarPrewarmInFlight = false;
let radarDigestInFlight = false;
let monitoringSweepInFlight = false;
const railwayVolumeMountPath = process.env.RAILWAY_VOLUME_MOUNT_PATH?.trim() || undefined;
const defaultLocalStorageDir = railwayVolumeMountPath
  ? `${railwayVolumeMountPath}/uploads`
  : "./storage/uploads";
const defaultOcrCacheDir = railwayVolumeMountPath
  ? `${railwayVolumeMountPath}/ocr-cache`
  : "./storage/ocr-cache";
const defaultEmailFileDir = railwayVolumeMountPath
  ? `${railwayVolumeMountPath}/emails`
  : "./storage/emails";

if (!hasPrismaProxyProtocol && configuredPrismaClientEngineType !== "library") {
  process.env.PRISMA_CLIENT_ENGINE_TYPE = "library";

  console.warn(
    "[railway-start] Forcing PRISMA_CLIENT_ENGINE_TYPE=library for non-proxy DATABASE_URL."
  );
}

if (process.env.PRISMA_GENERATE_NO_ENGINE !== undefined) {
  delete process.env.PRISMA_GENERATE_NO_ENGINE;

  console.warn(
    "[railway-start] Ignoring PRISMA_GENERATE_NO_ENGINE to avoid generating Prisma client with engine=none."
  );
}

function delay(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function run(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, {
      stdio: "inherit",
      env: process.env,
      ...options
    });

    child.on("exit", (code) => {
      if (code === 0) {
        resolve();
        return;
      }

      reject(new Error(`${command} ${args.join(" ")} exited with code ${code ?? "unknown"}`));
    });

    child.on("error", reject);
  });
}

async function pushSchemaWithRetry() {
  const maxAttempts = 10;

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      console.log(`[railway-start] Running Prisma db push (attempt ${attempt}/${maxAttempts}).`);
      await run(npxCommand, ["prisma", "db", "push", "--skip-generate"]);
      console.log("[railway-start] Prisma schema is synchronized.");
      return;
    } catch (error) {
      console.error("[railway-start] Prisma db push failed.", error);

      if (attempt === maxAttempts) {
        throw error;
      }

      await delay(4000);
    }
  }
}

async function generatePrismaClientForRuntime() {
  console.log("[railway-start] Generating Prisma client for runtime (engine=library).");
  await run(npxCommand, ["prisma", "generate"], {
    env: {
      ...process.env,
      PRISMA_CLIENT_ENGINE_TYPE: "library"
    }
  });
  console.log("[railway-start] Prisma client generated for runtime.");
}

async function bootstrapAdminIfConfigured() {
  if (!shouldBootstrapAdmin) {
    console.log("[railway-start] Admin bootstrap skipped because credentials were not provided.");
    return;
  }

  console.log("[railway-start] Bootstrapping admin user from environment variables.");
  try {
    await run(npxCommand, ["tsx", "scripts/bootstrap-admin.ts"], {
      env: {
        ...process.env,
        PRISMA_CLIENT_ENGINE_TYPE: "library"
      }
    });
    console.log("[railway-start] Admin bootstrap completed.");
  } catch (error) {
    console.error("[railway-start] Admin bootstrap failed.", error);

    if (failOnAdminBootstrapError) {
      throw error;
    }

    console.warn(
      "[railway-start] Continuing startup without admin bootstrap. Set ADMIN_BOOTSTRAP_FAIL_ON_ERROR=true to make this fatal."
    );
  }
}

async function ensureRuntimeDirectories() {
  const targets = [
    process.env.LOCAL_STORAGE_DIR?.trim() || defaultLocalStorageDir,
    process.env.OCR_CACHE_DIR?.trim() || defaultOcrCacheDir,
    process.env.EMAIL_FILE_DIR?.trim() || defaultEmailFileDir
  ];

  for (const directory of targets) {
    const absolutePath = path.resolve(process.cwd(), directory);
    await mkdir(absolutePath, { recursive: true });
    console.log(`[railway-start] Ensured runtime directory: ${absolutePath}`);
  }
}

async function runRadarPrewarm(reason) {
  if (radarPrewarmInFlight) {
    console.log(`[railway-start] Radar prewarm skipped (${reason}): already running.`);
    return;
  }

  radarPrewarmInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  const maxPagesText = radarPrewarmMaxPages ?? "default";
  console.log(
    `[railway-start] Radar prewarm started (${reason}) maxPages=${maxPagesText} at=${startedAtIso}.`
  );

  try {
    await run(npxCommand, ["tsx", "scripts/radar-prewarm-cache.ts"], {
      env: {
        ...process.env,
        ...(radarPrewarmMaxPages
          ? {
              RADAR_INDEX_SYNC_MAX_PAGES: String(radarPrewarmMaxPages)
            }
          : {})
      }
    });

    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(
      `[railway-start] Radar prewarm completed (${reason}) elapsedMs=${elapsedMs}.`
    );
  } catch (error) {
    console.error(`[railway-start] Radar prewarm failed (${reason}).`, error);
  } finally {
    radarPrewarmInFlight = false;
  }
}

function setupRadarPrewarmScheduler() {
  if (appRole === "web" && runBackgroundJobsInWeb) {
    console.warn(
      "[railway-start] Background schedulers are running in WEB role. Prefer APP_ROLE=worker or set RUN_BACKGROUND_JOBS_IN_WEB=false to disable on web."
    );
  }

  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Radar prewarm scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldRadarPrewarmOnStart) {
    console.log("[railway-start] Radar prewarm scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Radar prewarm scheduler enabled: startup + every ${radarPrewarmIntervalMinutes} minute(s).`
  );

  void runRadarPrewarm("startup");

  const timer = setInterval(() => {
    void runRadarPrewarm("interval");
  }, radarPrewarmIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

async function runRadarDigest(reason) {
  if (radarDigestInFlight) {
    console.log(`[railway-start] Radar digest skipped (${reason}): already running.`);
    return;
  }

  radarDigestInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  console.log(
    `[railway-start] Radar digest started (${reason}) dryRun=${radarDigestDryRun} maxUsers=${radarDigestMaxUsers} at=${startedAtIso}.`
  );

  const digestArgs = [
    "tsx",
    "scripts/send-weekly-opportunity-digest.ts",
    `--max-users=${radarDigestMaxUsers}`
  ];

  if (radarDigestDryRun) {
    digestArgs.push("--dry-run");
  }

  try {
    await run(npxCommand, digestArgs);
    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(`[railway-start] Radar digest completed (${reason}) elapsedMs=${elapsedMs}.`);
  } catch (error) {
    console.error(`[railway-start] Radar digest failed (${reason}).`, error);
  } finally {
    radarDigestInFlight = false;
  }
}

function setupRadarDigestScheduler() {
  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Radar digest scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldRadarDigestScheduler) {
    console.log("[railway-start] Radar digest scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Radar digest scheduler enabled: every ${radarDigestIntervalMinutes} minute(s), maxUsers=${radarDigestMaxUsers}.`
  );

  if (shouldRadarDigestRunOnStart) {
    void runRadarDigest("startup");
  }

  const timer = setInterval(() => {
    void runRadarDigest("interval");
  }, radarDigestIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

async function runMonitoringSweep(reason) {
  if (monitoringSweepInFlight) {
    console.log(`[railway-start] Monitoring sweep skipped (${reason}): already running.`);
    return;
  }

  monitoringSweepInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  console.log(
    `[railway-start] Monitoring sweep started (${reason}) maxUsers=${monitoringMaxUsers} intervalSeconds=${monitoringIntervalSeconds} at=${startedAtIso}.`
  );

  const args = [
    "tsx",
    "scripts/run-monitoring-orchestrator.ts",
    `--max-users=${monitoringMaxUsers}`
  ];

  if (monitoringMaxEvents) {
    args.push(`--max-events=${monitoringMaxEvents}`);
  }

  if (monitoringPortal) {
    args.push(`--portal=${monitoringPortal}`);
  }

  try {
    await run(npxCommand, args);
    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(`[railway-start] Monitoring sweep completed (${reason}) elapsedMs=${elapsedMs}.`);
  } catch (error) {
    console.error(`[railway-start] Monitoring sweep failed (${reason}).`, error);
  } finally {
    monitoringSweepInFlight = false;
  }
}

function setupMonitoringScheduler() {
  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Monitoring scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldMonitoringScheduler) {
    console.log("[railway-start] Monitoring scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Monitoring scheduler enabled: every ${monitoringIntervalSeconds} second(s), maxUsers=${monitoringMaxUsers}${monitoringPortal ? `, portal=${monitoringPortal}` : ""}.`
  );

  if (shouldMonitoringRunOnStart) {
    void runMonitoringSweep("startup");
  }

  const timer = setInterval(() => {
    void runMonitoringSweep("interval");
  }, monitoringIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

async function main() {
  await ensureRuntimeDirectories();
  await generatePrismaClientForRuntime();

  if (shouldPushSchema) {
    await pushSchemaWithRetry();
  }

  await bootstrapAdminIfConfigured();

  console.log(`[railway-start] Starting Next.js on 0.0.0.0:${port}.`);

  const nextServer = spawn(
    npxCommand,
    ["next", "start", "-H", "0.0.0.0", "-p", port],
    {
      stdio: "inherit",
      env: process.env
    }
  );

  setupRadarPrewarmScheduler();
  setupRadarDigestScheduler();
  setupMonitoringScheduler();

  nextServer.on("exit", (code) => {
    process.exit(code ?? 1);
  });

  nextServer.on("error", (error) => {
    console.error("[railway-start] Failed to start Next.js.", error);
    process.exit(1);
  });
}

main().catch((error) => {
  console.error("[railway-start] Fatal startup error.", error);
  process.exit(1);
});
