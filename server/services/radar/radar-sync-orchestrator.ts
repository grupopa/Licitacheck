import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  getRadarIndexStatusCached,
  syncRadarOpportunityIndex
} from "@/server/services/radar/radar-index-sync";
import { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";
import { ingestLicitanetOpportunities } from "@/server/services/radar/licitanet-discovery-service";
import { ingestDouInlabsOpportunities } from "@/server/services/radar/dou-inlabs-ingestion-service";

const radarSyncLogger = logger.child({ scope: "radar-sync-orchestrator" });
const allSourcesSyncStateKey = "radar-sync";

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
  source: "PNCP" | "PORTAIS_ESTADUAIS" | "LICITANET" | "DOU_INLABS";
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

  await writeAllSourcesState("RUNNING", `Sincronizacao iniciada: ${reason}`, {
    lastAttemptAt: startedAt
  });

  steps.push(
    await runStep("PNCP", async () => {
        await syncRadarOpportunityIndex({
          force: options.force,
          incremental: options.incremental,
          maxPages: options.maxPages,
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
