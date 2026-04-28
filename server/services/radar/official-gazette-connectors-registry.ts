import { doeMgGazetteConnector, doeSpGazetteConnector } from "@/server/services/radar/doe-gazette-connectors";
import { douInlabsGazetteConnector } from "@/server/services/radar/dou-inlabs-ingestion-service";

export const officialGazetteConnectors = [
  douInlabsGazetteConnector,
  doeSpGazetteConnector,
  doeMgGazetteConnector
].sort((left, right) => left.priority - right.priority);

export function getEnabledOfficialGazetteConnectors() {
  return officialGazetteConnectors.filter((connector) => connector.enabled);
}
