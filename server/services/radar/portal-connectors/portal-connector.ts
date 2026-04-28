import type { RadarOpportunityIndex } from "@prisma/client";

export type PortalConnectorKey = "bll" | "bnc" | "licitanet" | "pcp";

export type PortalConnectorStatus =
  | "active"
  | "disabled"
  | "manualOnly"
  | "requiresBrowser"
  | "requiresCaptcha"
  | "endpointUnknown";

export type PortalOpportunitySnapshot = Pick<
  RadarOpportunityIndex,
  | "numeroControlePncp"
  | "agency"
  | "agencyNormalized"
  | "modalidadeNome"
  | "modalidadeNormalized"
  | "procurementNumber"
  | "processo"
  | "externalProcessNumber"
  | "objetoCompra"
  | "uf"
  | "city"
  | "dataPublicacaoPncp"
  | "dataAberturaProposta"
  | "linkSistemaOrigem"
  | "linkProcessoEletronico"
  | "sourceUrl"
>;

export type PortalOpportunityMatch = {
  portal: PortalConnectorKey;
  portalName: string;
  status: PortalConnectorStatus;
  sourceUrl: string | null;
  processNumber: string | null;
  procurementNumber: string | null;
  agency: string | null;
  modality: string | null;
  objectSummary: string | null;
  publicationDate: Date | null;
  openingDate: Date | null;
  rawMetadata: Record<string, unknown>;
};

export type PortalLightweightMetadata = {
  sourceUrl: string | null;
  portalName: string;
  rawMetadata: Record<string, unknown>;
  objectSummary: string | null;
  itemList: Array<Record<string, unknown>>;
};

export type PortalConnector = {
  key: PortalConnectorKey;
  name: string;
  status: PortalConnectorStatus;
  timeoutMs: number;
  isEnabled(): boolean;
  searchOpportunity(opportunity: PortalOpportunitySnapshot): Promise<PortalOpportunityMatch[]>;
  extractLightweightMetadata(match: PortalOpportunityMatch): Promise<PortalLightweightMetadata>;
  getEditalLinks(match: PortalOpportunityMatch): Promise<string[]>;
  getItemList(match: PortalOpportunityMatch): Promise<Array<Record<string, unknown>>>;
  getSourceUrl(match: PortalOpportunityMatch): string | null;
};

export function isPortalConnectorEnabled(key: PortalConnectorKey, fallback = true) {
  const global = parseBooleanEnv(process.env.PORTAL_ENRICHMENT_ENABLED, true);
  if (!global) {
    return false;
  }

  return parseBooleanEnv(process.env[`PORTAL_${key.toUpperCase()}_ENABLED`], fallback);
}

export function inferPortalUrl(opportunity: PortalOpportunitySnapshot, hostPattern: RegExp) {
  const candidates = [
    opportunity.linkSistemaOrigem,
    opportunity.linkProcessoEletronico,
    opportunity.sourceUrl
  ].filter((value): value is string => typeof value === "string" && value.trim().length > 0);

  return candidates.find((url) => hostPattern.test(url)) ?? null;
}

export function buildOriginUrlMatch(input: {
  connector: PortalConnector;
  opportunity: PortalOpportunitySnapshot;
  sourceUrl: string;
}) {
  return {
    portal: input.connector.key,
    portalName: input.connector.name,
    status: input.connector.status,
    sourceUrl: input.sourceUrl,
    processNumber: input.opportunity.processo ?? input.opportunity.externalProcessNumber,
    procurementNumber: input.opportunity.procurementNumber,
    agency: input.opportunity.agency,
    modality: input.opportunity.modalidadeNome,
    objectSummary: input.opportunity.objetoCompra,
    publicationDate: input.opportunity.dataPublicacaoPncp,
    openingDate: input.opportunity.dataAberturaProposta,
    rawMetadata: {
      matchSource: "pncp-origin-url",
      numeroControlePncp: input.opportunity.numeroControlePncp,
      connectorStatus: input.connector.status
    }
  } satisfies PortalOpportunityMatch;
}

function parseBooleanEnv(value: string | undefined, fallback: boolean) {
  if (value == null || value.trim() === "") {
    return fallback;
  }

  return ["1", "true", "yes", "sim", "on", "enabled"].includes(value.trim().toLowerCase());
}
