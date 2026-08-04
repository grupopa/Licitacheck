import type {
  IMonitorProvider,
  ProviderValidateUrlResult,
  ProviderExtractResult,
  ProviderSyncResult
} from "../../types/provider";

export class ComprasMGProvider implements IMonitorProvider {
  readonly id = "COMPRASMG" as const;
  readonly name = "Compras MG";
  readonly domain = "compras.mg.gov.br";
  readonly logoUrl = "/portals/comprasmg.svg";
  readonly brandColor = "#166534";

  supports(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes("compras.mg.gov.br");
    } catch {
      return false;
    }
  }

  async validateUrl(_url: string): Promise<ProviderValidateUrlResult> {
    throw new Error("Provider Compras MG ainda nao implementado.");
  }

  async extractProcess(_url: string): Promise<ProviderExtractResult> {
    throw new Error("Provider Compras MG ainda nao implementado.");
  }

  async sync(_input: { url: string; externalId?: string; processId?: string; portalData?: Record<string, unknown>; lastSyncAt?: Date }): Promise<ProviderSyncResult> {
    throw new Error("Provider Compras MG ainda nao implementado.");
  }

  normalize(url: string): string {
    return url;
  }
}
