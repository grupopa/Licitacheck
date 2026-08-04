import type {
  IMonitorProvider,
  ProviderValidateUrlResult,
  ProviderExtractResult,
  ProviderSyncResult
} from "../../types/provider";

export class BNCProvider implements IMonitorProvider {
  readonly id = "BNC" as const;
  readonly name = "BNC (Banco de Nocoes de Contratos)";
  readonly domain = "bnc.gov.br";
  readonly logoUrl = "/portals/bnc.svg";
  readonly brandColor = "#0EA5E9";

  supports(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes("bnc.gov.br");
    } catch {
      return false;
    }
  }

  async validateUrl(_url: string): Promise<ProviderValidateUrlResult> {
    throw new Error("Provider BNC ainda nao implementado.");
  }

  async extractProcess(_url: string): Promise<ProviderExtractResult> {
    throw new Error("Provider BNC ainda nao implementado.");
  }

  async sync(_input: { url: string; externalId?: string; processId?: string; portalData?: Record<string, unknown>; lastSyncAt?: Date }): Promise<ProviderSyncResult> {
    throw new Error("Provider BNC ainda nao implementado.");
  }

  normalize(url: string): string {
    return url;
  }
}
