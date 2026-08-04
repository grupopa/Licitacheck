import type {
  IMonitorProvider,
  ProviderValidateUrlResult,
  ProviderExtractResult,
  ProviderSyncResult
} from "../../types/provider";

export class LicitanetProvider implements IMonitorProvider {
  readonly id = "LICITANET" as const;
  readonly name = "Licitanet";
  readonly domain = "licitanet.com.br";
  readonly logoUrl = "/portals/licitanet.svg";
  readonly brandColor = "#DC2626";

  supports(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes("licitanet.com.br");
    } catch {
      return false;
    }
  }

  async validateUrl(_url: string): Promise<ProviderValidateUrlResult> {
    throw new Error("Provider Licitanet ainda nao implementado.");
  }

  async extractProcess(_url: string): Promise<ProviderExtractResult> {
    throw new Error("Provider Licitanet ainda nao implementado.");
  }

  async sync(_input: { url: string; externalId?: string; processId?: string; portalData?: Record<string, unknown>; lastSyncAt?: Date }): Promise<ProviderSyncResult> {
    throw new Error("Provider Licitanet ainda nao implementado.");
  }

  normalize(url: string): string {
    return url;
  }
}
