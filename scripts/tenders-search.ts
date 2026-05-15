/**
 * CLI: Tender Search
 *
 * Usage:
 *   npm run tenders:search -- --keywords="ANM,PRAD,outorga de poço" --from=2026-05-15 --to=2026-05-22 --sources=pncp,sc --max-pages=5
 *
 * Options:
 *   --keywords    Comma-separated keywords to search
 *   --from        Start date (YYYY-MM-DD)
 *   --to          End date (YYYY-MM-DD)
 *   --uf          Filter by state (e.g., SC, MT)
 *   --sources     Comma-separated source IDs (pncp, sc, al, mt, ro)
 *   --max-pages   Max pages per source
 *   --max-results Max total results
 *   --min-score   Minimum relevance score to display
 *   --ignore-cache  Ignore cached results
 */

import { searchAllSources } from "@/src/tenders/connectorRegistry";
import { MINING_ENVIRONMENTAL_KEYWORDS } from "@/src/tenders/relevanceClassifier";
import { classifyRelevanceLevel } from "@/src/tenders/types";
import type { TenderSearchParams } from "@/src/tenders/types";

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
  console.log("║          LICITACHECK — Tender Search                    ║");
  console.log("╚══════════════════════════════════════════════════════════╝\n");

  const keywordsRaw = parseArg("keywords");
  const keywords = keywordsRaw
    ? keywordsRaw.split(",").map((k) => k.trim()).filter(Boolean)
    : MINING_ENVIRONMENTAL_KEYWORDS;

  const dateFrom = parseArg("from") || new Date().toISOString().split("T")[0]!;
  const dateTo = parseArg("to") || (() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return d.toISOString().split("T")[0]!;
  })();

  const uf = parseArg("uf");
  const sourcesRaw = parseArg("sources");
  const sourceIds = sourcesRaw ? sourcesRaw.split(",").map((s) => s.trim()) : undefined;
  const maxPages = parseArg("max-pages") ? parseInt(parseArg("max-pages")!, 10) : 5;
  const maxResults = parseArg("max-results") ? parseInt(parseArg("max-results")!, 10) : undefined;
  const minScore = parseArg("min-score") ? parseInt(parseArg("min-score")!, 10) : 0;
  const ignoreCache = parseFlag("ignore-cache");

  const params: TenderSearchParams = {
    keywords,
    dateFrom,
    dateTo,
    uf,
    sourceIds,
    maxPages,
    maxResults,
    ignoreCache
  };

  console.log(`[config] keywords: ${keywords.length}`);
  console.log(`[config] period: ${dateFrom} → ${dateTo}`);
  console.log(`[config] sources: ${sourceIds?.join(", ") || "all enabled"}`);
  console.log(`[config] max pages/source: ${maxPages}`);
  console.log(`[config] min score: ${minScore}`);
  console.log("");

  const startTime = Date.now();
  const result = await searchAllSources(params, sourceIds);
  const elapsed = ((Date.now() - startTime) / 1000).toFixed(1);

  // Filter by min score
  const filtered = result.results.filter((r) => r.relevanceScore >= minScore);

  console.log("\n────────────────────────────────────────────────────────────");
  console.log("  SUMMARY");
  console.log("────────────────────────────────────────────────────────────");
  console.log(`  Duration:        ${elapsed}s`);
  console.log(`  Total found:     ${result.results.length}`);
  console.log(`  Above min score: ${filtered.length}`);
  console.log(`  High score (≥10): ${filtered.filter((r) => r.relevanceScore >= 10).length}`);
  console.log(`  Errors:          ${result.summary.totalErrors}`);
  console.log("");

  // Source breakdown
  console.log("  Sources:");
  for (const [source, count] of Object.entries(result.summary.sourceBreakdown)) {
    const runStatus = result.runs.find((r) => r.sourceId === source);
    const statusIcon = runStatus?.status === "failed" ? "✗" : "✓";
    console.log(`    ${statusIcon} ${source}: ${count} results`);
  }

  // Show errors
  const failedRuns = result.runs.filter((r) => r.status === "failed");
  if (failedRuns.length > 0) {
    console.log("\n  Errors:");
    for (const run of failedRuns) {
      console.log(`    [${run.sourceId}] ${run.errorMessage}`);
    }
  }

  // Top results
  const topResults = filtered
    .sort((a, b) => b.relevanceScore - a.relevanceScore)
    .slice(0, 20);

  if (topResults.length > 0) {
    console.log("\n────────────────────────────────────────────────────────────");
    console.log("  TOP OPPORTUNITIES");
    console.log("────────────────────────────────────────────────────────────\n");

    for (let i = 0; i < topResults.length; i++) {
      const r = topResults[i]!;
      const level = classifyRelevanceLevel(r.relevanceScore);
      const levelTag = level === "alta" ? "[ALTA]" : level === "media" ? "[MÉDIA]" : "[BAIXA]";

      console.log(`  ${i + 1}. ${levelTag} Score: ${r.relevanceScore} | ${r.uf || "?"} | ${r.sourceId}`);
      console.log(`     Órgão: ${r.orgao || "N/A"}`);
      console.log(`     Objeto: ${r.objeto.slice(0, 120)}${r.objeto.length > 120 ? "..." : ""}`);
      console.log(`     Abertura: ${r.dataAbertura || "N/A"} | Modalidade: ${r.modalidade || "N/A"}`);
      console.log(`     Keywords: ${r.detectedKeywords.join(", ") || "none"}`);
      if (r.processUrl) console.log(`     Link: ${r.processUrl}`);
      console.log("");
    }
  } else {
    console.log("\n  No results above minimum score threshold.\n");
  }
}

main().catch((err) => {
  console.error("\n[FATAL]", err);
  process.exit(1);
});
