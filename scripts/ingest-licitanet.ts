import { ingestLicitanetOpportunities } from "@/server/services/radar/licitanet-discovery-service";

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
  const keyword = readArg("keyword") ?? readArg("q") ?? null;
  const from = readArg("from");
  const to = readArg("to");
  const startPage = Number(readArg("start-page") ?? "");
  const maxPages = Number(readArg("max-pages") ?? "");
  const limit = Number(readArg("limit") ?? "");
  const dryRun = process.argv.includes("--dry-run");

  const result = await ingestLicitanetOpportunities({
    keyword,
    dateRange: {
      from: from || null,
      to: to || null
    },
    startPage: Number.isFinite(startPage) ? startPage : undefined,
    maxPages: Number.isFinite(maxPages) ? maxPages : undefined,
    limit: Number.isFinite(limit) ? limit : undefined,
    dryRun
  });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
