import type { MonitoringProvider } from "@prisma/client";

export type MonitoringProviderId = MonitoringProvider;

export type ProviderValidateUrlResult = {
  valid: boolean;
  normalizedUrl?: string;
  externalId?: string;
  processId?: string;
  error?: string;
};

export type ProviderExtractResult = {
  title?: string;
  description?: string;
  externalId?: string;
  processId?: string;
  portalData?: Record<string, unknown>;
};

export type ProviderSyncEvent = {
  eventType: string;
  severity: string;
  title: string;
  description?: string;
  message: string;
  sourceUrl?: string;
  externalEventId?: string;
  rawData?: Record<string, unknown>;
};

export type ProviderSyncResult = {
  events: ProviderSyncEvent[];
  externalId?: string;
  processId?: string;
  portalData?: Record<string, unknown>;
  sessionExpired?: boolean;
  error?: string;
};

export interface IMonitorProvider {
  readonly id: MonitoringProviderId;
  readonly name: string;
  readonly domain: string;
  readonly logoUrl: string;
  readonly brandColor: string;

  supports(url: string): boolean;
  validateUrl(url: string): Promise<ProviderValidateUrlResult>;
  extractProcess(url: string): Promise<ProviderExtractResult>;
  sync(input: {
    url: string;
    externalId?: string;
    processId?: string;
    portalData?: Record<string, unknown>;
    lastSyncAt?: Date;
  }): Promise<ProviderSyncResult>;
  normalize(url: string): string;
}
