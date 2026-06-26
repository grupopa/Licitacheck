import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import {
  backfillRadarEstimatedValues,
  getRadarIndexStatusCached,
  syncRadarOpportunityIndex
} from "@/server/services/radar/radar-index-sync";
import { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";
import { ingestLicitanetOpportunities } from "@/server/services/radar/licitanet-discovery-service";
import { ingestDouInlabsOpportunities } from "@/server/services/radar/dou-inlabs-ingestion-service";
import { syncOpportunitiesFromAiLab } from "@/server/services/radar/radar-ai-lab-sync";
import { isCapabilityEnabled as isAiLabCapabilityEnabled } from "@/server/integrations/ai-lab";

const radarSyncLogger = logger.child({ scope: "radar-sync-orchestrator" });
const allSourcesSyncStateKey = "radar-all-sources";
const DEFAULT_AI_LAB_INCREMENTAL_MAX_PAGES = 20;
const DEFAULT_AI_LAB_FULL_MAX_PAGES = 250;

export type RadarSourceSyncOptions = {
  reason?: string;
  force?: boolean;
  incremental?: boolean;
  maxPages?: number;
  portals?: boolean;
  portalMaxPages?: number;
  licitanetMaxPages?: number;
  dou?: boolean;
};

export type RadarSourceSyncStep = {
  source: "AI_LAB" | "PNCP" | "PORTAIS_ESTADUAIS" | "LICITANET" | "DOU_INLABS";
  ok: boolean;
  skipped?: boolean;
  message?: string;
  found?: number | null;
  inserted?: number | null;
  errors?: number | null;
  durationMs: number;
};

export type RadarSourceSyncSummary = {
  ok: boolean;
  partial: boolean;
  reason: string;
  startedAt: string;
  durationMs: number;
  steps: RadarSourceSyncStep[];
  status: Awaited<ReturnType<typeof getRadarIndexStatusCached>>;
};

export async function syncRadarSources(options: RadarSourceSyncOptions = {}): Promise<RadarSourceSyncSummary> {
  const startedAt = new Date();
  const reason = options.reason?.trim() || "radar-sync";
  const steps: RadarSourceSyncStep[] = [];
  const runPortals = options.portals !== false;
  let aiLabFetched = 0;

  await writeAllSourcesState("RUNNING", `Sincronizacao iniciada: ${reason}`, {
    lastAttemptAt: startedAt
  });

  if (isAiLabCapabilityEnabled("radar")) {
    steps.push(
      await runStep("AI_LAB", async () => {
        const result = await syncOpportunitiesFromAiLab({
          somenteAbertas: true,
          limit: 100,
          maxPages: resolveAiLabSyncMaxPages(options)
        });
        aiLabFetched = result.fetched;
        return {
          found: result.total || result.fetched,
          inserted: result.saved,
          errors: 0,
          message: `Indice continuo AI Lab consultado (${result.fetched} recebidas).`
        };
      })
    );
  }

  const shouldRunLocalFallback = aiLabFetched === 0;

  if (shouldRunLocalFallback) {
    steps.push(
      await runStep("PNCP", async () => {
        await syncRadarOpportunityIndex({
          force: options.force,
          incremental: options.incremental,
          maxPages: options.maxPages,
          reason
        });
        await backfillRadarEstimatedValues({
          limit: options.incremental ? 300 : 1000,
          reason
        });
        const status = await getRadarIndexStatusCached();
        return {
          found: status.totalRows,
          inserted: null,
          errors: 0,
          message: status.isFresh ? "Indice PNCP atualizado." : "Indice PNCP mantido com dados existentes."
        };
      })
    );
  }

  if (runPortals) {
    steps.push(
      await runStep("PORTAIS_ESTADUAIS", async () => {
        const summary = await ingestStatePortalOpportunities({
          maxPages: options.portalMaxPages ?? 3
        });
        return {
          found: summary.found,
          inserted: summary.inserted,
          errors: summary.errors,
          message: `${summary.sources.length} conectores consultados.`
        };
      })
    );

    steps.push(
      await runStep("LICITANET", async () => {
        const summary = await ingestLicitanetOpportunities({
          maxPages: options.licitanetMaxPages ?? 5
        });
        return {
          found: summary.found,
          inserted: summary.inserted,
          errors: 0,
          message: "Licitanet consultado."
        };
      })
    );

    if (options.dou !== false) {
      steps.push(
        await runStep("DOU_INLABS", async () => {
          const summary = await ingestDouInlabsOpportunities({});
          return {
            found: summary.procurementEntriesDetected,
            inserted: summary.opportunitiesCreated,
            errors: summary.warnings.length,
            message: "DOU/INLABS consultado."
          };
        }, { optional: true })
      );
    }
  }

  await refreshRadarIndexMeta();
  const status = await getRadarIndexStatusCached({ bypassCache: true });
  const failedRequired = steps.some((step) => !step.ok && !step.skipped && step.source !== "DOU_INLABS");
  const failedOptional = steps.some((step) => !step.ok || step.skipped);
  const partial = failedRequired || failedOptional;
  const ok = !failedRequired && status.totalRows > 0;
  const durationMs = Date.now() - startedAt.getTime();
  const message = buildSummaryMessage(steps, status.totalRows);

  await writeAllSourcesState(ok ? (partial ? "PARTIAL" : "READY") : "ERROR", message, {
    lastSuccessAt: ok ? new Date() : undefined,
    lastErrorAt: ok ? undefined : new Date()
  });

  return {
    ok,
    partial,
    reason,
    startedAt: startedAt.toISOString(),
    durationMs,
    steps,
    status
  };
}

function resolveAiLabSyncMaxPages(options: RadarSourceSyncOptions) {
  if (options.maxPages && Number.isFinite(options.maxPages)) {
    return Math.max(Math.trunc(options.maxPages), 1);
  }

  const envValue = Number(
    options.incremental
      ? process.env.RADAR_AI_LAB_INCREMENTAL_SYNC_MAX_PAGES
      : process.env.RADAR_AI_LAB_FULL_SYNC_MAX_PAGES
  );
  const fallbackValue = Number(process.env.RADAR_AI_LAB_SYNC_MAX_PAGES);
  const configuredValue = Number.isFinite(envValue) && envValue > 0 ? envValue : fallbackValue;

  if (Number.isFinite(configuredValue) && configuredValue > 0) {
    return Math.trunc(configuredValue);
  }

  return options.incremental ? DEFAULT_AI_LAB_INCREMENTAL_MAX_PAGES : DEFAULT_AI_LAB_FULL_MAX_PAGES;
}

async function refreshRadarIndexMeta() {
  const totalRows = await prisma.radarOpportunityIndex.count();
  await prisma.radarIndexMeta.upsert({
    where: { id: "singleton" },
    update: { totalRows },
    create: { id: "singleton", totalRows }
  });
}

async function runStep(
  source: RadarSourceSyncStep["source"],
  fn: () => Promise<Pick<RadarSourceSyncStep, "found" | "inserted" | "errors" | "message">>,
  options?: { optional?: boolean }
): Promise<RadarSourceSyncStep> {
  const started = Date.now();

  try {
    const result = await fn();
    return {
      source,
      ok: (result.errors ?? 0) === 0,
      ...result,
      durationMs: Date.now() - started
    };
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    const skipped = options?.optional === true && /CREDENTIALS|INLABS|credential|senha|login/i.test(message);

    radarSyncLogger.warn("Radar source sync failed.", {
      source,
      optional: options?.optional === true,
      skipped,
      error: message
    });

    return {
      source,
      ok: false,
      skipped,
      message,
      found: null,
      inserted: null,
      errors: 1,
      durationMs: Date.now() - started
    };
  }
}

async function writeAllSourcesState(
  status: "RUNNING" | "READY" | "PARTIAL" | "ERROR",
  message: string,
  dates: {
    lastAttemptAt?: Date;
    lastSuccessAt?: Date;
    lastErrorAt?: Date;
  } = {}
) {
  await prisma.radarSyncState.upsert({
    where: { key: allSourcesSyncStateKey },
    create: {
      key: allSourcesSyncStateKey,
      status,
      message,
      lastAttemptAt: dates.lastAttemptAt ?? new Date(),
      lastSuccessAt: dates.lastSuccessAt,
      lastErrorAt: dates.lastErrorAt
    },
    update: {
      status,
      message,
      lastAttemptAt: dates.lastAttemptAt,
      lastSuccessAt: dates.lastSuccessAt,
      lastErrorAt: dates.lastErrorAt
    }
  });
}

function buildSummaryMessage(steps: RadarSourceSyncStep[], totalRows: number) {
  const parts = steps.map((step) => {
    if (step.skipped) {
      return `${step.source}: ignorado (${step.message ?? "sem configuracao"})`;
    }
    if (!step.ok) {
      return `${step.source}: falhou (${step.message ?? "erro"})`;
    }
    return `${step.source}: ${step.inserted ?? 0} novos de ${step.found ?? 0}`;
  });

  return `Radar multiportal atualizado. Total indexado: ${totalRows}. ${parts.join("; ")}`;
}
