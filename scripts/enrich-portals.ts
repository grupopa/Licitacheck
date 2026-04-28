import {
  enrichOpportunityFromPortals,
  enrichPendingPncpOpportunities
} from "@/server/services/radar/portal-enrichment-service";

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
  const opportunityId = readArg("opportunity-id");
  const portal = readArg("portal");
  const limit = Number(readArg("limit") ?? "");
  const concurrency = Number(readArg("concurrency") ?? "");

  const result = opportunityId
    ? await enrichOpportunityFromPortals(opportunityId, { portal })
    : await enrichPendingPncpOpportunities({
        portal,
        limit: Number.isFinite(limit) ? limit : undefined,
        concurrency: Number.isFinite(concurrency) ? concurrency : undefined
      });

  console.log(JSON.stringify(result, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
