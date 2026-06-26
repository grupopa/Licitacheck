/**
 * Legacy adapter — re-exports types and functions from portal-connectors/
 * for backward compatibility during and after migration.
 *
 * The canonical source is now this directory (server/services/radar/portal-connectors/).
 */

export type {
  TenderSourceConnector,
  TenderSearchParams,
  TenderSearchResult,
  TenderDetails,
  DownloadedDocument,
  StatePortalEntry,
  ConnectorType,
  ConnectorRunLog,
  ConnectorRunStatus,
  RelevanceLevel,
  MonitorCycleOptions,
} from "./types";

export { classifyRelevanceLevel } from "./types";

export { tenderConfig, loadTenderConfig } from "./config";
export type { TenderConfig } from "./config";

export {
  getConnector,
  getEnabledConnectors,
  getConnectorsByIds,
  getAllConnectors,
  searchAllSources,
} from "./connectorRegistry";
export type { MultiSourceSearchResult } from "./connectorRegistry";

export {
  classifyTenderRelevance,
  isPotentiallyRelevant,
  MINING_ENVIRONMENTAL_KEYWORDS,
} from "./relevanceClassifier";

export {
  normalizeDateBR,
  normalizeCurrencyBR,
  normalizeText,
  normalizeObjeto,
  extractDetectedKeywords,
  buildTenderFingerprint,
  removeAccents,
} from "./normalizer";

export {
  STATE_PORTAL_REGISTRY,
  getPortalByUf,
  getEnabledPortals,
  getAllUfs,
} from "./statePortalRegistry";
