import { spawn } from "node:child_process";
import { mkdir, rm, writeFile } from "node:fs/promises";
import path from "node:path";

const isWindows = process.platform === "win32";
const npxCommand = isWindows ? "npx.cmd" : "npx";

// [Forçado via Código] - Substitui a configuração do GCP
process.env.RUN_BACKGROUND_JOBS_IN_WEB = "true";
process.env.MONITORING_WHATSAPP_PROVIDER = "baileys";

const port = process.env.PORT || "3000";
const appRole = process.env.APP_ROLE?.trim().toLowerCase() || "web";
const datasourceUrl = process.env.DATABASE_URL?.trim() ?? "";
const hasPrismaProxyProtocol =
  datasourceUrl.startsWith("prisma://") || datasourceUrl.startsWith("prisma+postgres://");
const configuredPrismaClientEngineType = process.env.PRISMA_CLIENT_ENGINE_TYPE?.trim().toLowerCase();
const shouldRunMigrations = process.env.RUN_DB_MIGRATE_ON_START !== "false";
const shouldDedupeMonitoringAlertDeliveriesOnStart =
  process.env.DEDUPE_MONITORING_ALERT_DELIVERIES_ON_START === undefined
    ? process.env.NODE_ENV === "production"
    : process.env.DEDUPE_MONITORING_ALERT_DELIVERIES_ON_START === "true";
const shouldEnforceUserEmailIdentityOnStart =
  process.env.ENFORCE_USER_EMAIL_IDENTITY_ON_START === undefined
    ? process.env.NODE_ENV === "production"
    : process.env.ENFORCE_USER_EMAIL_IDENTITY_ON_START === "true";
const failOnUserEmailIdentityEnforceError =
  process.env.ENFORCE_USER_EMAIL_IDENTITY_FAIL_ON_ERROR === undefined
    ? process.env.NODE_ENV === "production"
    : process.env.ENFORCE_USER_EMAIL_IDENTITY_FAIL_ON_ERROR === "true";
const runBackgroundJobsInWeb =
  process.env.RUN_BACKGROUND_JOBS_IN_WEB === undefined
    ? false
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
const shouldRadarDigestScheduler =
  process.env.RADAR_DIGEST_SCHEDULER_ENABLED === undefined
    ? appRole === "worker"
    : process.env.RADAR_DIGEST_SCHEDULER_ENABLED === "true";
const shouldRadarDigestRunOnStart =
  process.env.RADAR_DIGEST_RUN_ON_START === undefined
    ? false
    : process.env.RADAR_DIGEST_RUN_ON_START === "true";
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
  process.env.CERTIDOES_EXPIRATION_RUN_ON_START === undefined
    ? false
    : process.env.CERTIDOES_EXPIRATION_RUN_ON_START === "true";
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
  process.env.BID_AUTOMATION_SCHEDULER_ENABLED === undefined
    ? false
    : process.env.BID_AUTOMATION_SCHEDULER_ENABLED === "true";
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
  process.env.MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED === undefined
    ? false
    : process.env.MONITORING_ORCHESTRATOR_SCHEDULER_ENABLED === "true";
const shouldMonitoringRunOnStart =
  process.env.MONITORING_ORCHESTRATOR_RUN_ON_START === undefined
    ? false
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
const shouldDocumentIngestionQueueScheduler =
  process.env.DOCUMENT_INGESTION_QUEUE_SCHEDULER_ENABLED === undefined
    ? appRole === "worker"
    : process.env.DOCUMENT_INGESTION_QUEUE_SCHEDULER_ENABLED === "true";
const shouldDocumentIngestionQueueRunOnStart =
  process.env.DOCUMENT_INGESTION_QUEUE_RUN_ON_START === undefined
    ? appRole === "worker"
    : process.env.DOCUMENT_INGESTION_QUEUE_RUN_ON_START === "true";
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
  process.env.PRICING_WORKER_RUN_ON_START === undefined
    ? false
    : process.env.PRICING_WORKER_RUN_ON_START === "true";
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
const shouldRunGinIndexes = process.env.RUN_GIN_INDEXES_ON_START === undefined
  ? true
  : process.env.RUN_GIN_INDEXES_ON_START === "true";
const shouldBootstrapAdmin =
  Boolean(process.env.ADMIN_BOOTSTRAP_EMAIL?.trim()) &&
  Boolean(process.env.ADMIN_BOOTSTRAP_PASSWORD?.trim());
const failOnAdminBootstrapError = process.env.ADMIN_BOOTSTRAP_FAIL_ON_ERROR === "true";
let radarPrewarmInFlight = false;
let radarDigestInFlight = false;
let documentValidityAlertInFlight = false;
let certidoesExpirationInFlight = false;
let bidAutomationInFlight = false;
let monitoringSweepInFlight = false;
let documentIngestionQueueInFlight = false;
let pricingWorkerInFlight = false;
let whatsappDaemonInFlight = false;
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

async function deployMigrationsWithRetry() {
  const maxAttempts = 10;
  const migrateArgs = ["prisma", "migrate", "deploy"];

  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    try {
      console.log(`[railway-start] Running Prisma migrate deploy (attempt ${attempt}/${maxAttempts}).`);
      await run(npxCommand, migrateArgs);
      console.log("[railway-start] Prisma migrations are applied.");
      return;
    } catch (error) {
      console.error("[railway-start] Prisma migrate deploy failed.", error);

      if (attempt === maxAttempts) {
        throw error;
      }

      await delay(4000);
    }
  }
}

async function dedupeMonitoringAlertDeliveriesIfNeeded() {
  if (!shouldDedupeMonitoringAlertDeliveriesOnStart) {
    console.log(
      "[railway-start] MonitoringAlertDelivery dedupe skipped by configuration."
    );
    return;
  }

  console.log(
    "[railway-start] Running MonitoringAlertDelivery dedupe before Prisma migrate deploy."
  );

  await run(npxCommand, ["tsx", "scripts/dedupe-monitoring-alert-delivery.ts"], {
    env: {
      ...process.env,
      PRISMA_CLIENT_ENGINE_TYPE: "library"
    }
  });

  console.log("[railway-start] MonitoringAlertDelivery dedupe completed.");
}

async function enforceUserEmailIdentityIfNeeded() {
  if (!shouldEnforceUserEmailIdentityOnStart) {
    console.log("[railway-start] User e-mail identity enforcement skipped by configuration.");
    return;
  }

  console.log(
    "[railway-start] Running user e-mail identity enforcement (normalize + dedupe + unique index)."
  );

  try {
    await run("node", ["scripts/enforce-user-email-identity.mjs"], {
      env: {
        ...process.env,
        PRISMA_CLIENT_ENGINE_TYPE: "library"
      }
    });
    console.log("[railway-start] User e-mail identity enforcement completed.");
  } catch (error) {
    console.error("[railway-start] User e-mail identity enforcement failed.", error);

    if (failOnUserEmailIdentityEnforceError) {
      throw error;
    }

    console.warn(
      "[railway-start] Continuing startup without enforcing user e-mail identity. Set ENFORCE_USER_EMAIL_IDENTITY_FAIL_ON_ERROR=true to make this fatal."
    );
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

async function createGinIndexesIfNeeded() {
  if (!shouldRunGinIndexes) {
    console.log("[railway-start] GIN trigram indexes skipped (RUN_GIN_INDEXES_ON_START=false).");
    return;
  }

  console.log("[railway-start] Creating GIN trigram indexes for radar search (idempotent)...");
  try {
    await run(npxCommand, ["tsx", "scripts/create-gin-indexes.ts"], {
      env: {
        ...process.env,
        PRISMA_CLIENT_ENGINE_TYPE: "library"
      }
    });
    console.log("[railway-start] GIN trigram indexes ready.");
  } catch (error) {
    // Non-fatal: the app works without these indexes, just slower for LIKE queries.
    console.error("[railway-start] GIN index creation failed (non-fatal).", error);
  }
}

function assertOpportunityEmailRuntimeConfig() {
  if (process.env.NODE_ENV !== "production") {
    return;
  }

  if (!shouldRunBackgroundJobs && !opportunityEmailExternalCronEnabled) {
    throw new Error(
      "Opportunity email scheduler is not active. Set APP_ROLE=worker, RUN_BACKGROUND_JOBS_IN_WEB=true, or OPPORTUNITY_EMAIL_EXTERNAL_CRON_ENABLED=true."
    );
  }

  if (!shouldRadarDigestScheduler && !opportunityEmailExternalCronEnabled) {
    throw new Error(
      "RADAR_DIGEST_SCHEDULER_ENABLED=false disables opportunity e-mail jobs without an external cron fallback."
    );
  }

  if (!radarDigestDryRun) {
    const deliveryMode = process.env.EMAIL_DELIVERY_MODE?.trim();
    if (deliveryMode !== "smtp" && deliveryMode !== "brevo_api") {
      throw new Error(
        "Production opportunity e-mail delivery requires EMAIL_DELIVERY_MODE=smtp or EMAIL_DELIVERY_MODE=brevo_api."
      );
    }

    if (!process.env.EMAIL_FROM?.trim()) {
      throw new Error("Production opportunity e-mail delivery requires EMAIL_FROM.");
    }

    if (
      deliveryMode === "smtp" &&
      (!process.env.SMTP_HOST?.trim() ||
        !process.env.SMTP_USER?.trim() ||
        !process.env.SMTP_PASSWORD?.trim())
    ) {
      throw new Error(
        "Production SMTP delivery requires SMTP_HOST, SMTP_USER and SMTP_PASSWORD."
      );
    }

    if (deliveryMode === "brevo_api" && !process.env.BREVO_API_KEY?.trim()) {
      throw new Error("Production Brevo delivery requires BREVO_API_KEY.");
    }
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
      console.log(`[railway-start] Ensured runtime directory: ${absolutePath}`);
    } catch (err) {
      console.error(`[railway-start] Directory not writable: ${absolutePath}`, err);
      process.exit(1);
    }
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
    "scripts/process-opportunity-email-deliveries.ts",
    "--mode=all",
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

async function runDocumentValidityAlerts(reason) {
  if (documentValidityAlertInFlight) {
    console.log(`[railway-start] Document validity alerts skipped (${reason}): already running.`);
    return;
  }

  documentValidityAlertInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  console.log(
    `[railway-start] Document validity alerts started (${reason}) dryRun=${documentValidityAlertDryRun} maxUsers=${documentValidityAlertMaxUsers} at=${startedAtIso}.`
  );

  const args = [
    "tsx",
    "scripts/send-document-validity-alerts.ts",
    `--max-users=${documentValidityAlertMaxUsers}`
  ];

  if (documentValidityAlertDryRun) {
    args.push("--dry-run");
  }

  try {
    await run(npxCommand, args);
    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(
      `[railway-start] Document validity alerts completed (${reason}) elapsedMs=${elapsedMs}.`
    );
  } catch (error) {
    console.error(`[railway-start] Document validity alerts failed (${reason}).`, error);
  } finally {
    documentValidityAlertInFlight = false;
  }
}

function setupDocumentValidityAlertScheduler() {
  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Document validity scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldDocumentValidityAlertScheduler) {
    console.log("[railway-start] Document validity scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Document validity scheduler enabled: every ${documentValidityAlertIntervalMinutes} minute(s), maxUsers=${documentValidityAlertMaxUsers}.`
  );

  if (shouldDocumentValidityAlertRunOnStart) {
    void runDocumentValidityAlerts("startup");
  }

  const timer = setInterval(() => {
    void runDocumentValidityAlerts("interval");
  }, documentValidityAlertIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

async function runCertidoesExpirationCheck(reason) {
  if (certidoesExpirationInFlight) {
    console.log(
      `[railway-start] Certificate expiration check skipped (${reason}): already running.`
    );
    return;
  }

  certidoesExpirationInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  console.log(
    `[railway-start] Certificate expiration check started (${reason}) at=${startedAtIso}.`
  );

  try {
    await run(npxCommand, ["tsx", "scripts/check-certificate-expirations.ts"]);
    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(
      `[railway-start] Certificate expiration check completed (${reason}) elapsedMs=${elapsedMs}.`
    );
  } catch (error) {
    console.error(`[railway-start] Certificate expiration check failed (${reason}).`, error);
  } finally {
    certidoesExpirationInFlight = false;
  }
}

function setupCertidoesExpirationScheduler() {
  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Certificate expiration scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldCertidoesExpirationScheduler) {
    console.log("[railway-start] Certificate expiration scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Certificate expiration scheduler enabled: every ${certidoesExpirationIntervalMinutes} minute(s).`
  );

  if (shouldCertidoesExpirationRunOnStart) {
    void runCertidoesExpirationCheck("startup");
  }

  const timer = setInterval(() => {
    void runCertidoesExpirationCheck("interval");
  }, certidoesExpirationIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

async function runBidAutomation(reason) {
  if (bidAutomationInFlight) {
    console.log(`[railway-start] Bid automation skipped (${reason}): already running.`);
    return;
  }

  bidAutomationInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  console.log(
    `[railway-start] Bid automation started (${reason}) dryRun=${bidAutomationDryRun} maxProfiles=${bidAutomationMaxProfiles} at=${startedAtIso}.`
  );

  const args = [
    "tsx",
    "scripts/run-bid-automation-cycle.ts",
    `--max-profiles=${bidAutomationMaxProfiles}`
  ];

  if (bidAutomationDryRun) {
    args.push("--dry-run");
  }

  try {
    await run(npxCommand, args);
    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(`[railway-start] Bid automation completed (${reason}) elapsedMs=${elapsedMs}.`);
  } catch (error) {
    console.error(`[railway-start] Bid automation failed (${reason}).`, error);
  } finally {
    bidAutomationInFlight = false;
  }
}

function setupBidAutomationScheduler() {
  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Bid automation scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldBidAutomationScheduler) {
    console.log("[railway-start] Bid automation scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Bid automation scheduler enabled: every ${bidAutomationIntervalMinutes} minute(s), maxProfiles=${bidAutomationMaxProfiles}.`
  );

  if (shouldBidAutomationRunOnStart) {
    void runBidAutomation("startup");
  }

  const timer = setInterval(() => {
    void runBidAutomation("interval");
  }, bidAutomationIntervalMs);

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

async function runDocumentIngestionQueue(reason) {
  if (documentIngestionQueueInFlight) {
    console.log(
      `[railway-start] Document queue worker skipped (${reason}): already running.`
    );
    return;
  }

  documentIngestionQueueInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  console.log(
    `[railway-start] Document queue worker started (${reason}) maxJobs=${documentIngestionQueueMaxJobs} concurrency=${documentIngestionQueueConcurrency} at=${startedAtIso}.`
  );

  const args = [
    "tsx",
    "scripts/process-document-upload-queue.ts",
    `--max-jobs=${documentIngestionQueueMaxJobs}`,
    `--concurrency=${documentIngestionQueueConcurrency}`
  ];

  try {
    await run(npxCommand, args);
    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(
      `[railway-start] Document queue worker completed (${reason}) elapsedMs=${elapsedMs}.`
    );
  } catch (error) {
    console.error(`[railway-start] Document queue worker failed (${reason}).`, error);
  } finally {
    documentIngestionQueueInFlight = false;
  }
}

function setupDocumentIngestionQueueScheduler() {
  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Document queue scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldDocumentIngestionQueueScheduler) {
    console.log("[railway-start] Document queue scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Document queue scheduler enabled: every ${documentIngestionQueueIntervalSeconds} second(s), maxJobs=${documentIngestionQueueMaxJobs}, concurrency=${documentIngestionQueueConcurrency}.`
  );

  if (shouldDocumentIngestionQueueRunOnStart) {
    void runDocumentIngestionQueue("startup");
  }

  const timer = setInterval(() => {
    void runDocumentIngestionQueue("interval");
  }, documentIngestionQueueIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

async function runPricingWorker(reason) {
  if (pricingWorkerInFlight) {
    console.log(`[railway-start] Pricing worker skipped (${reason}): already running.`);
    return;
  }

  pricingWorkerInFlight = true;
  const startedAt = new Date();
  const startedAtIso = startedAt.toISOString();
  console.log(
    `[railway-start] Pricing worker started (${reason}) maxJobs=${pricingWorkerMaxJobs} at=${startedAtIso}.`
  );

  try {
    await run(npxCommand, [
      "tsx",
      "scripts/process-pricing-jobs.ts",
      `--max-jobs=${pricingWorkerMaxJobs}`
    ]);
    const elapsedMs = Date.now() - startedAt.getTime();
    console.log(`[railway-start] Pricing worker completed (${reason}) elapsedMs=${elapsedMs}.`);
  } catch (error) {
    console.error(`[railway-start] Pricing worker failed (${reason}).`, error);
  } finally {
    pricingWorkerInFlight = false;
  }
}

function setupPricingWorkerScheduler() {
  if (!shouldRunBackgroundJobs) {
    console.log(
      `[railway-start] Pricing worker scheduler skipped for APP_ROLE=${appRole}.`
    );
    return;
  }

  if (!shouldPricingWorkerScheduler) {
    console.log("[railway-start] Pricing worker scheduler disabled by env.");
    return;
  }

  console.log(
    `[railway-start] Pricing worker scheduler enabled: every ${pricingWorkerIntervalMs}ms, maxJobs=${pricingWorkerMaxJobs}.`
  );

  if (shouldPricingWorkerRunOnStart) {
    void runPricingWorker("startup");
  }

  const timer = setInterval(() => {
    void runPricingWorker("interval");
  }, pricingWorkerIntervalMs);

  if (typeof timer.unref === "function") {
    timer.unref();
  }
}

function setupWhatsAppDaemon() {
  if (!shouldRunBackgroundJobs) {
    return;
  }

  // Só sobe o Daemon se for configurado com o Provedor Baileys Nativamente
  if (process.env.MONITORING_WHATSAPP_PROVIDER !== "baileys") {
    return;
  }

  if (whatsappDaemonInFlight) return;
  whatsappDaemonInFlight = true;

  console.log("[railway-start] Iniciando WhatsApp Daemon em background...");
  
  const child = spawn(npxCommand, ["tsx", "scripts/whatsapp-daemon.ts"], {
    stdio: "inherit",
    env: process.env
  });

  child.on("exit", (code) => {
    console.error(`[railway-start] WhatsApp Daemon finalizou com código ${code}. Reiniciando em 10s...`);
    whatsappDaemonInFlight = false;
    setTimeout(setupWhatsAppDaemon, 10000);
  });
}

async function main() {
  await ensureRuntimeDirectories();
  await generatePrismaClientForRuntime();

  if (shouldRunMigrations) {
    await dedupeMonitoringAlertDeliveriesIfNeeded();
    await deployMigrationsWithRetry();
    await createGinIndexesIfNeeded();
  }

  await enforceUserEmailIdentityIfNeeded();

  await bootstrapAdminIfConfigured();
  assertOpportunityEmailRuntimeConfig();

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
  setupDocumentValidityAlertScheduler();
  setupCertidoesExpirationScheduler();
  setupBidAutomationScheduler();
  setupMonitoringScheduler();
  setupDocumentIngestionQueueScheduler();
  setupPricingWorkerScheduler();
  setupWhatsAppDaemon();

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
