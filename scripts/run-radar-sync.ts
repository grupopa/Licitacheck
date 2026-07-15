/**
 * Script para sincronizar dados do Radar (PNCP) para o banco local
 * Uso: npx tsx scripts/run-radar-sync.ts
 */
import { syncRadarOpportunityIndex } from "@/server/services/radar/radar-opportunity-service";

async function main() {
  console.log("Iniciando sync do Radar...");

  const result = await syncRadarOpportunityIndex({
    force: true,
    incremental: false,
    maxPages: 10, // Limita a 10 páginas para teste
    reason: "manual-sync"
  });

  console.log("Sync concluído!", result);
}

main().catch(console.error);
