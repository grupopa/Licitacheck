import { ingestDouInlabsOpportunities } from "@/server/services/radar/dou-inlabs-ingestion-service";

function readArg(name: string) {
  const prefix = `--${name}=`;
  const direct = process.argv.find((arg) => arg.startsWith(prefix));
  if (direct) {
    return direct.slice(prefix.length);
  }

  const index = process.argv.indexOf(`--${name}`);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

function readBooleanArg(name: string) {
  const value = readArg(name);
  if (value == null) {
    return process.argv.includes(`--${name}`);
  }

  return ["1", "true", "yes", "sim", "on"].includes(value.trim().toLowerCase());
}

async function main() {
  const date = readArg("date");
  const sections = readArg("sections")
    ?.split(",")
    .map((section) => section.trim())
    .filter(Boolean);
  const maxEntries = Number(readArg("maxEntries") ?? "");
  const dryRun = readBooleanArg("dryRun");

  const summary = await ingestDouInlabsOpportunities({
    date,
    sections,
    maxEntries: Number.isFinite(maxEntries) ? maxEntries : undefined,
    dryRun
  });

  console.log(JSON.stringify(summary, null, 2));
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
