/**
 * CLI: Tender Monitor Cycle (search + display, no persistence)
 *
 * This script searches state portals and displays results with relevance scoring.
 * For actual ingestion into the radar database, use: npm run ingest:portals
 *
 * Usage:
 *   npm run tenders:run-monitor-cycle -- --segment=mining-environmental --days-ahead=7 --sources=pncp,sc,al,mt,ro --min-score=6
 *
 * Options:
 *   --segment       Keyword segment preset (mining-environmental)
 *   --keywords      Comma-separated keywords (overrides segment)
 *   --from          Start date (YYYY-MM-DD)
 *   --to            End date (YYYY-MM-DD)
 *   --days-ahead    Days ahead from today (default: 7)
 *   --uf            Filter by state
 *   --sources       Comma-separated source IDs
 *   --max-pages     Max pages per source
 *   --max-results   Max total results
 *   --min-score     Minimum relevance score (default: 6)
 *   --ignore-cache  Ignore cached results
 */

import { runMonitorCycle } from "@/src/tenders/monitorCycle";
import { classifyRelevanceLevel } from "@/src/tenders/types";
import type { MonitorCycleOptions } from "@/src/tenders/types";

function parseArg(key: string): string | undefined {
  const prefix = `--${key}=`;
  const arg = process.argv.find((a) => a.startsWith(prefix));
  return arg ? arg.slice(prefix.length) : undefined;
}

function parseFlag(key: string): boolean {
  return process.argv.includes(`--${key}`);
}

async function main() {
  console.log("\n╔══════════════════════════════════════════════════════════╗");
  console.log("║      LICITACHECK — Tender Monitor Cycle                 ║");
  console.log("╚══════════════════════════════════════════════════════════╝\n");

  const segment = parseArg("segment") || "mining-environmental";
  const keywordsRaw = parseArg("keywords");
  const keywords = keywordsRaw
    ? keywordsRaw.split(",").map((k) => k.trim()).filter(Boolean)
    : undefined;

  const dateFrom = parseArg("from");
  const dateTo = parseArg("to");
  const daysAhead = parseArg("days-ahead") ? parseInt(parseArg("days-ahead")!, 10) : 7;
  const uf = parseArg("uf");
  const sourcesRaw = parseArg("sources");
  const sourceIds = sourcesRaw ? sourcesRaw.split(",").map((s) => s.trim()) : undefined;
  const maxPages = parseArg("max-pages") ? parseInt(parseArg("max-pages")!, 10) : undefined;
  const maxResults = parseArg("max-results") ? parseInt(parseArg("max-results")!, 10) : undefined;
  const minScore = parseArg("min-score") ? parseInt(parseArg("min-score")!, 10) : 6;
  const ignoreCache = parseFlag("ignore-cache");

  const options: MonitorCycleOptions = {
    segment,
    keywords,
    dateFrom,
    dateTo,
    daysAhead,
    uf,
    sourceIds,
    maxPages,
    maxResults,
    minScore,
    ignoreCache
  };

  console.log(`[config] segment: ${segment}`);
  console.log(`[config] days ahead: ${daysAhead}`);
  console.log(`[config] sources: ${sourceIds?.join(", ") || "all enabled"}`);
  console.log(`[config] min score: ${minScore}`);
  console.log("");
  console.log("  NOTE: This is search-only. For database ingestion, use:");
  console.log("  npm run ingest:portals -- --sources=sc,al,mt,ro\n");

  const result = await runMonitorCycle(options);
  const durationSec = ((result.finishedAt.getTime() - result.startedAt.getTime()) / 1000).toFixed(1);

  console.log("\n════════════════════════════════════════════════════════════");
  console.log("  MONITOR CYCLE REPORT");
  console.log("════════════════════════════════════════════════════════════");
  console.log(`  Duration:        ${durationSec}s`);
  console.log(`  Period:          ${result.params.dateFrom} → ${result.params.dateTo}`);
  console.log(`  Total found:     ${result.totalFound}`);
  console.log(`  High score (≥10): ${result.highScoreResults.length}`);
  console.log(`  Errors:          ${result.connectorErrors.length}`);
  console.log("");

  // Source breakdown
  console.log("  Sources:");
  for (const [source, count] of Object.entries(result.sourceBreakdown)) {
    const hasError = result.connectorErrors.some((e) => e.sourceId === source);
    const icon = hasError ? "✗" : "✓";
    console.log(`    ${icon} ${source}: ${count} results`);
  }

  // Errors
  if (result.connectorErrors.length > 0) {
    console.log("\n  Connector Errors:");
    for (const err of result.connectorErrors) {
      console.log(`    [${err.sourceId}] ${err.error.slice(0, 200)}`);
    }
  }

  // Top opportunities
  if (result.highScoreResults.length > 0) {
    console.log("\n────────────────────────────────────────────────────────────");
    console.log("  TOP OPPORTUNITIES");
    console.log("────────────────────────────────────────────────────────────\n");

    for (let i = 0; i < Math.min(result.highScoreResults.length, 15); i++) {
      const r = result.highScoreResults[i]!;
      const level = classifyRelevanceLevel(r.relevanceScore);
      const levelTag = level === "alta" ? "[ALTA]" : level === "media" ? "[MÉDIA]" : "[BAIXA]";

      console.log(`  ${i + 1}. ${levelTag} Score: ${r.relevanceScore} | ${r.uf || "?"} | ${r.sourceId}`);
      console.log(`     Órgão: ${r.orgao || "N/A"}`);
      console.log(`     Objeto: ${r.objeto.slice(0, 120)}${r.objeto.length > 120 ? "..." : ""}`);
      console.log(`     Abertura: ${r.dataAbertura || "N/A"}`);
      console.log(`     Keywords: ${r.detectedKeywords.join(", ") || "none"}`);
      if (r.processUrl) console.log(`     Link: ${r.processUrl}`);
      console.log("");
    }
  }

  console.log("════════════════════════════════════════════════════════════\n");
}

main().catch((err) => {
  console.error("\n[FATAL]", err);
  process.exit(1);
});
