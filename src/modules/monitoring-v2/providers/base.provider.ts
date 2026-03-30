import type {
  MonitoringUserContext,
  UnifiedEvent,
  UnifiedEventSource
} from "@/src/modules/monitoring-v2/models/unified-event.model";

export type MonitoringConnectionInput = {
  id: string;
  userId: string;
  portal: string;
  provider: "API" | "EMAIL" | "SESSION";
  status: "ACTIVE" | "PAUSED" | "ERROR";
  configEncrypted: string | null;
};

export type MonitoringProviderOptions = {
  maxEvents: number;
  timeoutMs: number;
};

export interface MonitoringProvider {
  readonly source: UnifiedEventSource;
  collect(input: {
    user: MonitoringUserContext;
    connection: MonitoringConnectionInput;
    config: Record<string, unknown>;
    options: MonitoringProviderOptions;
  }): Promise<UnifiedEvent[]>;
}
