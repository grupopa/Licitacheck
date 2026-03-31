import type { PortalCatalogEntry } from "@/src/config/portal-catalog";
import type { UnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import type { MonitoringUserContext } from "@/src/modules/monitoring-v2/models/unified-event.model";

export type MonitoringItemRuntime = {
  id: string;
  portal: string;
  sourceUrl: string;
  normalizedExternalId?: string | null;
  normalizedProcessId?: string | null;
  normalizedBatchId?: string | null;
  status: string;
  lastCursor?: string | null;
  fingerprint?: string | null;
  metadataJson?: unknown;
};

export type MonitoringConnectionRuntime = {
  id: string;
  portal: string;
  provider: string;
  status: string;
  configEncrypted: string | null;
};

export type MonitoringStrategyBootstrapResult = {
  normalizedExternalId?: string;
  normalizedProcessId?: string;
  normalizedBatchId?: string;
  title?: string;
  description?: string;
  cursor?: string;
  fingerprint?: string;
  metadata?: Record<string, unknown>;
};

export type MonitoringStrategyPollResult = {
  events: UnifiedEvent[];
  nextCursor?: string;
  nextFingerprint?: string;
  diagnostics?: Record<string, unknown>;
  sessionExpired?: boolean;
};

export interface PortalMonitoringStrategy {
  readonly portalId: string;
  readonly mode: "api" | "session_ajax" | "hybrid";
  bootstrapFromUrl(input: {
    portal: PortalCatalogEntry;
    sourceUrl: string;
    connectionConfig: Record<string, unknown>;
    user: MonitoringUserContext;
  }): Promise<MonitoringStrategyBootstrapResult>;
  poll(input: {
    portal: PortalCatalogEntry;
    item: MonitoringItemRuntime;
    connection: MonitoringConnectionRuntime;
    connectionConfig: Record<string, unknown>;
    user: MonitoringUserContext;
    timeoutMs: number;
    maxEvents: number;
  }): Promise<MonitoringStrategyPollResult>;
}

