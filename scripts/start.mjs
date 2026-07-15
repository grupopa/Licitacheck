import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const isWindows = process.platform === "win32";
const npxCommand = isWindows ? "npx.cmd" : "npx";
const port = process.env.PORT || "3000";
const appRole = process.env.APP_ROLE?.trim().toLowerCase() || "web";
const datasourceUrl = process.env.DATABASE_URL?.trim() ?? "";
const hasPrismaProxyProtocol =
  datasourceUrl.startsWith("prisma://") || datasourceUrl.startsWith("prisma+postgres://");
const configuredPrismaClientEngineType = process.env.PRISMA_CLIENT_ENGINE_TYPE?.trim().toLowerCase();
const shouldRunMigrations = process.env.RUN_DB_MIGRATE_ON_START !== "false";
const shouldDedupeMonitoringAlertDeliveriesOnStart =
  process.env.DEDUPE_MONITORING_ALERT_DELIVERIES_ON_START === "true";
const shouldEnforceUserEmailIdentityOnStart =
  process.env.ENFORCE_USER_EMAIL_IDENTITY_ON_START === "true";
const failOnUserEmailIdentityEnforceError =
  process.env.ENFORCE_USER_EMAIL_IDENTITY_FAIL_ON_ERROR === "true";
const runBackgroundJobsInWeb =
  process.env.RUN_BACKGROUND_JOBS_IN_WEB === "true";
const shouldRunBackgroundJobs = appRole === "worker" || (appRole === "web" && runBackgroundJobsInWeb);
const shouldRunWhatsAppDaemon =
  process.env.MONITORING_WHATSAPP_ENABLED === "true" &&
  (appRole === "worker" || (appRole === "web" && runBackgroundJobsInWeb));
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
const shouldRadarDigestScheduler =
  process.env.RADAR_DIGEST_SCHEDULER_ENABLED === undefined
    ? appRole === "worker"
    : process.env.RADAR_DIGEST_SCHEDULER_ENABLED === "true";
const shouldRadarDigestRunOnStart =
  process.env.RADAR_DIGEST_RUN_ON_START === "true";
const radarDigestDryRun = process.env.RADAR_DIGEST_DRY_RUN === "true";
const radarDigestIntervalMinutesRaw = Number(process.env.RADAR_DIGEST_INTERVAL_MINUTES ?? "30");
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
const opportunityEmailExternalCronEnabled =
  process.env.OPPORTUNITY_EMAIL_EXTERNAL_CRON_ENABLED === "true";
const shouldDocumentValidityAlertScheduler =
  process.env.DOCUMENT_VALIDITY_ALERT_SCHEDULER_ENABLED === "true";
const shouldDocumentValidityAlertRunOnStart =
  process.env.DOCUMENT_VALIDITY_ALERT_RUN_ON_START === "true";
const documentValidityAlertDryRun = process.env.DOCUMENT_VALIDITY_ALERT_DRY_RUN === "true";
const documentValidityAlertIntervalMinutesRaw = Number(
  process.env.DOCUMENT_VALIDITY_ALERT_INTERVAL_MINUTES ?? "720"
);
const documentValidityAlertIntervalMinutes =
  Number.isFinite(documentValidityAlertIntervalMinutesRaw) &&
  documentValidityAlertIntervalMinutesRaw >= 10 &&
  documentValidityAlertIntervalMinutesRaw <= 7 * 24 * 60
    ? Math.trunc(documentValidityAlertIntervalMinutesRaw)
    : 720;
const documentValidityAlertIntervalMs = documentValidityAlertIntervalMinutes * 60 * 1000;
const documentValidityAlertMaxUsersRaw = Number(process.env.DOCUMENT_VALIDITY_ALERT_MAX_USERS ?? "300");
const documentValidityAlertMaxUsers =
  Number.isFinite(documentValidityAlertMaxUsersRaw) &&
  documentValidityAlertMaxUsersRaw >= 1 &&
  documentValidityAlertMaxUsersRaw <= 5_000
    ? Math.trunc(documentValidityAlertMaxUsersRaw)
    : 300;
const shouldCertidoesExpirationScheduler =
  process.env.CERTIDOES_EXPIRATION_SCHEDULER_ENABLED === undefined
    ? appRole === "worker"
    : process.env.CERTIDOES_EXPIRATION_SCHEDULER_ENABLED === "true";
const shouldCertidoesExpirationRunOnStart =
  process.env.CERTIDOES_EXPIRATION_RUN_ON_START === "true";
const certidoesExpirationIntervalMinutesRaw = Number(
  process.env.CERTIDOES_EXPIRATION_INTERVAL_MINUTES ?? "720"
);
const certidoesExpirationIntervalMinutes =
  Number.isFinite(certidoesExpirationIntervalMinutesRaw) &&
  certidoesExpirationIntervalMinutesRaw >= 30 &&
  certidoesExpirationIntervalMinutesRaw <= 7 * 24 * 60
    ? Math.trunc(certidoesExpirationIntervalMinutesRaw)
    : 720;
const certidoesExpirationIntervalMs = certidoesExpirationIntervalMinutes * 60 * 1000;
const shouldBidAutomationScheduler =
  process.env.BID_AUTOMATION_SCHEDULER_ENABLED === "true";
const shouldBidAutomationRunOnStart = process.env.BID_AUTOMATION_RUN_ON_START === "true";
const bidAutomationDryRun = process.env.BID_AUTOMATION_DRY_RUN === "true";
const bidAutomationIntervalMinutesRaw = Number(process.env.BID_AUTOMATION_INTERVAL_MINUTES ?? "180");
const bidAutomationIntervalMinutes =
  Number.isFinite(bidAutomationIntervalMinutesRaw) &&
  bidAutomationIntervalMinutesRaw >= 10 &&
  bidAutomationIntervalMinutesRaw <= 7 * 24 * 60
    ? Math.trunc(bidAutomationIntervalMinutesRaw)
    : 180;
const bidAutomationIntervalMs = bidAutomationIntervalMinutes * 60 * 1000;
const bidAutomationMaxProfilesRaw = Number(process.env.BID_AUTOMATION_MAX_PROFILES ?? "200");
const bidAutomationMaxProfiles =
  Number.isFinite(bidAutomationMaxProfilesRaw) &&
  bidAutomationMaxProfilesRaw >= 1 &&
  bidAutomationMaxProfilesRaw <= 2_000
    ? Math.trunc(bidAutomationMaxProfilesRaw)
    : 200;
const shouldMonitoringScheduler =
  process.env.MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED === "true";
const shouldMonitoringRunOnStart =
  process.env.MONITORING_ORCHESTRATOR_RUN_ON_START === "true";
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
const shouldDocumentIngestionQueueScheduler =
  process.env.DOCUMENT_INGESTION_QUEUE_SCHEDULER_ENABLED === undefined
    ? appRole === "worker"
    : process.env.DOCUMENT_INGESTION_QUEUE_SCHEDULER_ENABLED === "true";
const shouldDocumentIngestionQueueRunOnStart =
  process.env.DOCUMENT_INGESTION_QUEUE_RUN_ON_START === "true";
const documentIngestionQueueIntervalSecondsRaw = Number(
  process.env.DOCUMENT_INGESTION_QUEUE_INTERVAL_SECONDS ?? "20"
);
const documentIngestionQueueIntervalSeconds =
  Number.isFinite(documentIngestionQueueIntervalSecondsRaw) &&
  documentIngestionQueueIntervalSecondsRaw >= 5 &&
  documentIngestionQueueIntervalSecondsRaw <= 900
    ? Math.trunc(documentIngestionQueueIntervalSecondsRaw)
    : 20;
const documentIngestionQueueIntervalMs = documentIngestionQueueIntervalSeconds * 1000;
const documentIngestionQueueMaxJobsRaw = Number(process.env.DOCUMENT_INGESTION_QUEUE_BATCH_SIZE ?? "8");
const documentIngestionQueueMaxJobs =
  Number.isFinite(documentIngestionQueueMaxJobsRaw) &&
  documentIngestionQueueMaxJobsRaw >= 1 &&
  documentIngestionQueueMaxJobsRaw <= 50
    ? Math.trunc(documentIngestionQueueMaxJobsRaw)
    : 8;
const documentIngestionQueueConcurrencyRaw = Number(
  process.env.DOCUMENT_INGESTION_QUEUE_WORKER_CONCURRENCY ?? "2"
);
const documentIngestionQueueConcurrency =
  Number.isFinite(documentIngestionQueueConcurrencyRaw) &&
  documentIngestionQueueConcurrencyRaw >= 1 &&
  documentIngestionQueueConcurrencyRaw <= 6
    ? Math.trunc(documentIngestionQueueConcurrencyRaw)
    : 2;
const shouldPricingWorkerScheduler =
  process.env.PRICING_WORKER_ENABLED === undefined
    ? appRole === "worker"
    : process.env.PRICING_WORKER_ENABLED === "true";
const shouldPricingWorkerRunOnStart =
  process.env.PRICING_WORKER_RUN_ON_START === "true";
const pricingWorkerIntervalMsRaw = Number(process.env.PRICING_WORKER_INTERVAL_MS ?? "60000");
const pricingWorkerIntervalMs =
  Number.isFinite(pricingWorkerIntervalMsRaw) &&
  pricingWorkerIntervalMsRaw >= 10000 &&
  pricingWorkerIntervalMsRaw <= 30 * 60 * 1000
    ? Math.trunc(pricingWorkerIntervalMsRaw)
    : 60000;
const pricingWorkerMaxJobsRaw = Number(process.env.PRICING_WORKER_BATCH_SIZE ?? "4");
const pricingWorkerMaxJobs =
  Number.isFinite(pricingWorkerMaxJobsRaw) &&
  pricingWorkerMaxJobsRaw >= 1 &&
  pricingWorkerMaxJobsRaw <= 20
    ? Math.trunc(pricingWorkerMaxJobsRaw)
    : 4;
const shouldRunGinIndexes = process.env.RUN_GIN_INDEXES_ON_START === "true";
const shouldBootstrapAdmin =
  Boolean(process.env.ADMIN_BOOTSTRAP_EMAIL?.trim()) &&
  Boolean(process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim());
const failOnAdminBootstrapError = process.env.ADMIN_BOOTSTRAP_FAIL_ON_ERROR === "true";
const cloudStorageMountPath = process.env.CLOUD_STORAGE_MOUNT_PATH?.trim() || "/data";
const defaultLocalStorageDir = process.env.LOCAL_STORAGE_DIR || `${cloudStorageMountPath}/uploads`;
const defaultOcrCacheDir = process.env.OCR_CACHE_DIR || `${cloudStorageMountPath}/ocr-cache`;
const defaultEmailFileDir = process.env.EMAIL_FILE_DIR || `${cloudStorageMountPath}/emails`;

let radarPrewarmInFlight = false;
let radarDigestInFlight = false;
let documentValidityAlertInFlight = false;
let certidoesExpirationInFlight = false;
let bidAutomationInFlight = false;
let monitoringSweepInFlight = false;
let documentIngestionQueueInFlight = false;
let pricingWorkerInFlight = false;
let whatsappDaemonInFlight = false;

if (!hasPrismaProxyProtocol && configuredPrismaClientEngineType !== "library") {
  process.env.PRISMA_CLIENT_ENGINE_TYPE = "library";
  console.warn("[start] Forcing PRISMA_CLIENT_ENGINE_TYPE=library for non-proxy DATABASE_URL.");
}

if (process.env.PRISMA_GENERATE_NO_ENGINE !== undefined) {
  delete process.env.PRISMA_GENERATE_NO_ENGINE;
  console.warn("[start] Ignoring PRISMA_GENERATE_NO_ENGINE.");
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

async function deployMigrationsWithRetry() {
  const maxAttempts = 10;
  const migrateArgs = ["prisma", "migrate", "deploy"];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      console.log(`[start] Running Prisma migrate deploy (attempt ${attempt}/${maxAttempts}).`);
      await run(npxCommand, migrateArgs);
      console.log("[start] Prisma migrations are applied.");
      return;
    } catch (error) {
      console.error("[start] Prisma migrate deploy failed.", error);
      if (attempt === maxAttempts) {
        throw error;
      }
      await delay(4000);
    }
  }
}

async function generatePrismaClientForRuntime() {
  const { existsSync } = await import("node:fs");
  const clientDir = "node_modules/.prisma/client";
  if (existsSync(clientDir)) {
    console.log("[start] Prisma client already present, skipping generation.");
    return;
  }
  console.log("[start] Generating Prisma client for runtime (engine=library).");
  await run(npxCommand, ["prisma", "generate", "--schema", "prisma/schema.prisma"], {
    env: {
      ...process.env,
      PRISMA_CLIENT_ENGINE_TYPE: "library"
    }
  });
  console.log("[start] Prisma client generated for runtime.");
}

async function bootstrapAdminIfConfigured() {
  if (!shouldBootstrapAdmin) {
    console.log("[start] Admin bootstrap skipped.");
    return;
  }

  console.log("[start] Bootstrapping admin user from environment variables.");
  try {
    await run(npxCommand, ["tsx", "scripts/bootstrap-admin.ts"], {
      env: {
        ...process.env,
        PRISMA_CLIENT_ENGINE_TYPE: "library"
      }
    });
    console.log("[start] Admin bootstrap completed.");
  } catch (error) {
    console.error("[start] Admin bootstrap failed.", error);
    if (failOnAdminBootstrapError) {
      throw error;
    }
    console.warn("[start] Continuing startup without admin bootstrap.");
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
    const probePath = path.join(absolutePath, `.write-probe-${process.pid}`);
    try {
      await writeFile(probePath, "ok");
      await rm(probePath, { force: true });
      console.log(`[start] Ensured runtime directory: ${absolutePath}`);
    } catch (err) {
      console.error(`[start] Directory not writable: ${absolutePath}`, err);
      process.exit(1);
    }
  }
}

function setupWhatsAppDaemon() {
  if (!shouldRunWhatsAppDaemon) {
    console.log("[start] WhatsApp Baileys daemon skipped.");
    return;
  }

  if (whatsappDaemonInFlight) {
    return;
  }

  whatsappDaemonInFlight = true;
  console.log("[start] Starting WhatsApp Baileys daemon.");

  const child = spawn(process.execPath, ["--import", "tsx", "scripts/whatsapp-daemon.ts"], {
    stdio: "inherit",
    env: {
      ...process.env,
      MONITORING_WHATSAPP_PROVIDER: "baileys"
    }
  });

  child.on("exit", (code) => {
    console.error(`[start] WhatsApp daemon exited with code ${code}. Restarting in 10s.`);
    whatsappDaemonInFlight = false;
    setTimeout(setupWhatsAppDaemon, 10000);
  });

  child.on("error", (error) => {
    console.error("[start] Failed to start WhatsApp daemon.", error);
    whatsappDaemonInFlight = false;
  });
}

async function main() {
  await ensureRuntimeDirectories();
  await generatePrismaClientForRuntime();

  if (shouldRunMigrations) {
    try {
      await deployMigrationsWithRetry();
    } catch (error) {
      console.error("[start] Migration deploy failed, continuing startup.", error);
    }
  }

  // Create GIN trigram indexes (idempotent, non-fatal).
  // Required by: radar keyword search in RadarOpportunityIndex + RadarOpportunityItem.
  // Controlled by: RUN_GIN_INDEXES_ON_START=true (env var).
  if (shouldRunGinIndexes) {
    console.log("[start] Creating GIN trigram indexes (idempotent)...");
    try {
      await run(npxCommand, ["tsx", "scripts/create-gin-indexes.ts"], {
        env: {
          ...process.env,
          PRISMA_CLIENT_ENGINE_TYPE: "library"
        }
      });
      console.log("[start] GIN trigram indexes ready.");
    } catch (error) {
      console.error("[start] GIN index creation failed (non-fatal).", error);
    }
  }

  await bootstrapAdminIfConfigured();
  setupWhatsAppDaemon();

  // Use the standalone server when available (NODE_ENV=production sets output:standalone in next.config.ts).
  // The standalone server reads PORT and HOSTNAME from env; it does not accept CLI flags.
  // HOSTNAME=:: binds to both IPv4 and IPv6 (dual-stack), required for Fly.io internal health checks.
  const standaloneServer = ".next/standalone/server.js";
  const { existsSync } = await import("node:fs");
  if (existsSync(standaloneServer)) {
    process.env.PORT = port;
    process.env.HOSTNAME = "::";
    await run(process.execPath, [standaloneServer]);
  } else {
    await run(npxCommand, ["next", "start", "-H", "::", "-p", port]);
  }
}

main().catch((error) => {
  console.error("[start] Fatal startup error.", error);
  process.exit(1);
});
