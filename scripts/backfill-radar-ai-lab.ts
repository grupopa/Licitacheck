/**
 * Backfill do RadarOpportunityIndex via AI Lab.
 *
 * Estratégia: rodar syncOpportunitiesFromAiLab com várias combinações
 * de UF e modalidade para puxar o máximo de licitações com boa
 * cobertura de valor (~91% segundo medições anteriores).
 *
 * O AI Lab agrega PNCP, ComprasNet, BEC, Licitanet, DOE, etc.
 */
import "dotenv/config";

import { prisma } from "@/server/db";
import { syncOpportunitiesFromAiLab } from "@/server/services/radar/radar-ai-lab-sync";
import { logger } from "@/server/logging/logger";

const log = logger.child({ scope: "backfill-radar-ai-lab" });

const UFS = [
  "AC", "AL", "AP", "AM", "BA", "CE", "DF", "ES", "GO", "MA",
  "MT", "MS", "MG", "PA", "PB", "PR", "PE", "PI", "RJ", "RN",
  "RS", "RO", "RR", "SC", "SP", "SE", "TO"
];

const MODALITIES = [
  "pregao",
  "concorrencia",
  "dispensa",
  "inexigibilidade",
  "leilao",
  "concurso",
  "dialogo competitivo",
  "credenciamento"
];

const MAX_PAGES_BROAD = 10;
const MAX_PAGES_PER_UF = 3;
const MAX_PAGES_PER_MOD = 2;
const MAX_PAGES_PUBLISHED = 5;

async function countBySourceKind(): Promise<{
  total: number;
  withValue: number;
  bySource: Record<string, number>;
}> {
  const [total, withValue, bySourceRaw] = await Promise.all([
    prisma.radarOpportunityIndex.count(),
    prisma.radarOpportunityIndex.count({
      where: { valorTotalEstimado: { gt: 0 } }
    }),
    prisma.radarOpportunityIndex.groupBy({
      by: ["sourceKind"],
      _count: { _all: true }
    })
  ]);
  const bySource: Record<string, number> = {};
  for (const row of bySourceRaw) {
    bySource[row.sourceKind ?? "null"] = row._count._all;
  }
  return { total, withValue, bySource };
}

async function runOnePass(
  label: string,
  job: () => Promise<{ fetched: number; saved: number; total: number }>
): Promise<{ fetched: number; saved: number }> {
  try {
    const result = await job();
    if (result.fetched > 0) {
      log.info(`${label} OK`, { fetched: result.fetched, saved: result.saved, total: result.total });
    }
    return { fetched: result.fetched, saved: result.saved };
  } catch (error) {
    log.warn(`${label} failed`, { error: (error as Error).message });
    return { fetched: 0, saved: 0 };
  }
}

async function main() {
  const startedAt = Date.now();
  const before = await countBySourceKind();
  log.info("Backfill AI Lab iniciado", { before });

  let totalFetched = 0;
  let totalSaved = 0;
  let jobs = 0;

  // PASSO 1 — abertas, sem filtro
  const broad = await runOnePass("Abertas broad", () =>
    syncOpportunitiesFromAiLab({
      somenteAbertas: true,
      limit: 100,
      maxPages: MAX_PAGES_BROAD
    })
  );
  totalFetched += broad.fetched;
  totalSaved += broad.saved;
  jobs++;

  // PASSO 2 — abertas por UF
  for (const uf of UFS) {
    const result = await runOnePass(`Abertas UF=${uf}`, () =>
      syncOpportunitiesFromAiLab({
        uf,
        somenteAbertas: true,
        limit: 100,
        maxPages: MAX_PAGES_PER_UF
      })
    );
    totalFetched += result.fetched;
    totalSaved += result.saved;
    jobs++;
  }

  // PASSO 3 — abertas por modalidade
  for (const modality of MODALITIES) {
    const result = await runOnePass(`Abertas MOD=${modality}`, () =>
      syncOpportunitiesFromAiLab({
        modality,
        somenteAbertas: true,
        limit: 100,
        maxPages: MAX_PAGES_PER_MOD
      })
    );
    totalFetched += result.fetched;
    totalSaved += result.saved;
    jobs++;
  }

  // PASSO 4 — publicadas (histórico recente)
  const published = await runOnePass("Publicadas", () =>
    syncOpportunitiesFromAiLab({
      somenteAbertas: false,
      limit: 100,
      maxPages: MAX_PAGES_PUBLISHED
    })
  );
  totalFetched += published.fetched;
  totalSaved += published.saved;
  jobs++;

  const after = await countBySourceKind();
  const elapsedMs = Date.now() - startedAt;

  const summary = {
    jobs,
    fetched: totalFetched,
    saved: totalSaved,
    beforeCount: before.total,
    afterCount: after.total,
    delta: after.total - before.total,
    withValueCount: after.withValue,
    coveragePercent: after.total > 0
      ? Math.round((after.withValue / after.total) * 100)
      : 0,
    elapsedMs,
    elapsedSec: Math.round(elapsedMs / 1000),
    bySource: after.bySource
  };

  log.info("Backfill AI Lab concluído", summary);
  console.log(JSON.stringify(summary, null, 2));
}

main()
  .then(() => process.exit(0))
  .catch((error) => {
    log.error("Backfill falhou", { error: (error as Error).message });
    console.error(error);
    process.exit(1);
  });
