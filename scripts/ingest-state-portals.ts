/**
 * CLI: Ingest opportunities from state procurement portals.
 *
 * Usage:
 *   npm run ingest:portals -- --sources=sc,al,mt,ro --max-pages=5
 *   npm run ingest:portals -- --dry-run
 *   npm run ingest:portals -- --sources=sc --keyword="mineração"
 *
 * Options:
 *   --sources     Comma-separated source IDs (default: all enabled state portals)
 *   --max-pages   Max pages per source (default: from config)
 *   --keyword     Optional keyword filter
 *   --dry-run     Fetch and parse but don't persist
 */

import { ingestStatePortalOpportunities } from "@/server/services/radar/state-portal-ingestion-service";

function readArg(name: string) {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));
  if (direct) {
    return direct.slice(prefix.length);
  }

  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

async function main() {
  const sourcesRaw = readArg("sources");
  const sourceIds = sourcesRaw ? sourcesRaw.split(",").map((s) => s.trim()) : undefined;
  const maxPagesRaw = readArg("max-pages");
  const maxPages = maxPagesRaw ? Number(maxPagesRaw) : undefined;
  const keyword = readArg("keyword") ?? readArg("q") ?? null;
  const dryRun = process.argv.includes("--dry-run");

  console.log("\n[state-portal-ingestion] Starting...");
  console.log(`  sources: ${sourceIds?.join(", ") || "all enabled"}`);
  console.log(`  max-pages: ${maxPages ?? "default (5)"}`);
  console.log(`  keyword: ${keyword || "(none)"}`);
  console.log(`  dry-run: ${dryRun}\n`);

  const result = await ingestStatePortalOpportunities({
    sourceIds,
    maxPages,
    keyword,
    dryRun
  });

  console.log("\n[state-portal-ingestion] Results:");
  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
