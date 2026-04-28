import {
  buildOriginUrlMatch,
  inferPortalUrl,
  isPortalConnectorEnabled,
  type PortalConnector,
  type PortalConnectorKey,
  type PortalConnectorStatus,
  type PortalLightweightMetadata,
  type PortalOpportunityMatch,
  type PortalOpportunitySnapshot
} from "@/server/services/radar/portal-connectors/portal-connector";
import { portalComprasPublicasConnector } from "@/server/services/radar/portal-connectors/pcp-portal-connector";

function createOriginUrlConnector(input: {
  key: PortalConnectorKey;
  name: string;
  status: PortalConnectorStatus;
  hostPattern: RegExp;
  enabledFallback?: boolean;
}): PortalConnector {
  const connector: PortalConnector = {
    key: input.key,
    name: input.name,
    status: input.status,
    timeoutMs: 4_000,
    isEnabled() {
      return isPortalConnectorEnabled(input.key, input.enabledFallback ?? true);
    },
    async searchOpportunity(opportunity: PortalOpportunitySnapshot) {
      const sourceUrl = inferPortalUrl(opportunity, input.hostPattern);
      if (!sourceUrl) {
        return [];
      }

      return [
        buildOriginUrlMatch({
          connector,
          opportunity,
          sourceUrl
        })
      ];
    },
    async extractLightweightMetadata(match: PortalOpportunityMatch): Promise<PortalLightweightMetadata> {
      return {
        sourceUrl: match.sourceUrl,
        portalName: input.name,
        rawMetadata: match.rawMetadata,
        objectSummary: match.objectSummary,
        itemList: []
      };
    },
    async getEditalLinks() {
      return [];
    },
    async getItemList() {
      return [];
    },
    getSourceUrl(match: PortalOpportunityMatch) {
      return match.sourceUrl;
    }
  };

  return connector;
}

export const bllPortalConnector = createOriginUrlConnector({
  key: "bll",
  name: "BLL",
  status: "manualOnly",
  hostPattern: /(?:^|\/\/|\.)(bll|bllcompras|bllcompraspublicas)\b|bllcompras\.com/i
});

export const bncPortalConnector = createOriginUrlConnector({
  key: "bnc",
  name: "BNC",
  status: "requiresCaptcha",
  hostPattern: /(?:^|\/\/|\.)(bnc|bnccompras)\b|bnccompras\.com/i
});

export const licitanetPortalConnector = createOriginUrlConnector({
  key: "licitanet",
  name: "Licitanet",
  status: "endpointUnknown",
  hostPattern: /licitanet\.com/i
});

export const portalConnectors = [
  bllPortalConnector,
  bncPortalConnector,
  licitanetPortalConnector,
  portalComprasPublicasConnector
];
