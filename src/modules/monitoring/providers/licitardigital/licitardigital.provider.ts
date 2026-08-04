import type {
  IMonitorProvider,
  ProviderValidateUrlResult,
  ProviderExtractResult,
  ProviderSyncResult
} from "../../types/provider";

export class LicitarDigitalProvider implements IMonitorProvider {
  readonly id = "LICITARDIGITAL" as const;
  readonly name = "Licitar Digital";
  readonly domain = "licitardigital.com.br";
  readonly logoUrl = "/portals/licitardigital.png";
  readonly brandColor = "#7C3AED";

  supports(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes("licitardigital.com.br");
    } catch {
      return false;
    }
  }

  async validateUrl(_url: string): Promise<ProviderValidateUrlResult> {
    throw new Error("Provider Licitar Digital ainda nao implementado.");
  }

  async extractProcess(_url: string): Promise<ProviderExtractResult> {
    throw new Error("Provider Licitar Digital ainda nao implementado.");
  }

  async sync(_input: { url: string; externalId?: string; processId?: string; portalData?: Record<string, unknown>; lastSyncAt?: Date }): Promise<ProviderSyncResult> {
    throw new Error("Provider Licitar Digital ainda nao implementado.");
  }

  normalize(url: string): string {
    return url;
  }
}
