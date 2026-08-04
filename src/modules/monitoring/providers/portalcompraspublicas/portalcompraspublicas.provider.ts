import type {
  IMonitorProvider,
  ProviderValidateUrlResult,
  ProviderExtractResult,
  ProviderSyncResult
} from "../../types/provider";

export class PortalComprasPublicasProvider implements IMonitorProvider {
  readonly id = "PORTALCOMPRASPUBLICAS" as const;
  readonly name = "Portal de Compras Publicas";
  readonly domain = "portalcompraspublicas.com.br";
  readonly logoUrl = "/portals/portalcompraspublicas.svg";
  readonly brandColor = "#0369A1";

  supports(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes("portalcompraspublicas.com.br");
    } catch {
      return false;
    }
  }

  async validateUrl(_url: string): Promise<ProviderValidateUrlResult> {
    throw new Error("Provider Portal de Compras Publicas ainda nao implementado.");
  }

  async extractProcess(_url: string): Promise<ProviderExtractResult> {
    throw new Error("Provider Portal de Compras Publicas ainda nao implementado.");
  }

  async sync(_input: { url: string; externalId?: string; processId?: string; portalData?: Record<string, unknown>; lastSyncAt?: Date }): Promise<ProviderSyncResult> {
    throw new Error("Provider Portal de Compras Publicas ainda nao implementado.");
  }

  normalize(url: string): string {
    return url;
  }
}
