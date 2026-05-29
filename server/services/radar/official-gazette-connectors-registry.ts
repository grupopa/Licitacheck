import { doeMgGazetteConnector, doeSpGazetteConnector } from "@/server/services/radar/doe-gazette-connectors";
import { douInlabsGazetteConnector } from "@/server/services/radar/dou-inlabs-ingestion-service";
import { queridoDiarioGazetteConnector } from "@/server/services/radar/querido-diario-connector";

export const officialGazetteConnectors = [
  douInlabsGazetteConnector,
  queridoDiarioGazetteConnector,
  doeSpGazetteConnector,
  doeMgGazetteConnector
].sort((left, right) => left.priority - right.priority);

export function getEnabledOfficialGazetteConnectors() {
  return officialGazetteConnectors.filter((connector) => connector.enabled);
}
