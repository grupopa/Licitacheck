import type { OpportunityConfidence, OpportunitySource } from "@prisma/client";

import type { OpportunityDuplicateMatch } from "@/server/services/radar/opportunity-normalization";

export type OfficialGazetteSource = Extract<OpportunitySource, "DOU" | "DOE_SP" | "DOE_MG" | "QUERIDO_DIARIO">;

export type OfficialGazetteConnectorInput = {
  date?: string;
  sections?: string[];
  maxEntries?: number;
  dryRun?: boolean;
};

export type OfficialGazetteFetchResult<Entry> = {
  entries: Entry[];
  sectionsDownloaded?: number;
  sectionsMissing?: number;
  warnings?: string[];
};

export type OfficialGazetteOpportunityMetadata = {
  id: string;
  source: OfficialGazetteSource;
  title: string | null;
  agency: string | null;
  modality: string | null;
  processNumber: string | null;
  procurementNumber: string | null;
  objectSummary: string;
  publicationDate: Date;
  rawText: string;
  rawSnippet: string;
  sourceUrl: string | null;
  directEditalUrl: string | null;
  externalUrl: string | null;
  confidence: OpportunityConfidence;
  editalAvailable: boolean;
};

export type OfficialGazetteConnector<Entry, Metadata extends OfficialGazetteOpportunityMetadata> = {
  source: OfficialGazetteSource;
  priority: number;
  enabled: boolean;
  fetchEntries(input: OfficialGazetteConnectorInput): Promise<OfficialGazetteFetchResult<Entry>>;
  detectProcurementEntry(entry: Entry): boolean;
  extractMetadata(entry: Entry): Metadata;
  saveOpportunity(metadata: Metadata, duplicateMatch: OpportunityDuplicateMatch): Promise<void>;
};

export const officialGazetteSourcePriority: Record<OpportunitySource, number> = {
  PNCP: 1,
  DOU: 2,
  QUERIDO_DIARIO: 3,
  DOE_SP: 4,
  DOE_MG: 5,
  LICITANET: 6,
  PORTAL: 7
};

export function isOfficialGazetteSourceEnabled(source: OfficialGazetteSource) {
  const global = parseBooleanEnv(process.env.OFFICIAL_GAZETTE_INGEST_ENABLED, true);
  if (!global) {
    return false;
  }

  return parseBooleanEnv(process.env[`${source}_INGEST_ENABLED`], source === "DOU");
}

function parseBooleanEnv(value: string | undefined, fallback: boolean) {
  if (value == null || value.trim() === "") {
    return fallback;
  }

  return ["1", "true", "yes", "sim", "on", "enabled"].includes(value.trim().toLowerCase());
}
