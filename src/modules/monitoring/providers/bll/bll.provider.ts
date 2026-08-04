import type {
  IMonitorProvider,
  ProviderValidateUrlResult,
  ProviderExtractResult,
  ProviderSyncResult
} from "../../types/provider";

export class BLLProvider implements IMonitorProvider {
  readonly id = "BLL" as const;
  readonly name = "BLL (Bulletim de Licitacoes e Licitacoes)";
  readonly domain = "bll.org.br";
  readonly logoUrl = "/portals/bll.svg";
  readonly brandColor = "#2563EB";

  supports(url: string): boolean {
    try {
      const parsed = new URL(url);
      return parsed.hostname.includes("bll.org.br");
    } catch {
      return false;
    }
  }

  async validateUrl(_url: string): Promise<ProviderValidateUrlResult> {
    throw new Error("Provider BLL ainda nao implementado.");
  }

  async extractProcess(_url: string): Promise<ProviderExtractResult> {
    throw new Error("Provider BLL ainda nao implementado.");
  }

  async sync(_input: { url: string; externalId?: string; processId?: string; portalData?: Record<string, unknown>; lastSyncAt?: Date }): Promise<ProviderSyncResult> {
    throw new Error("Provider BLL ainda nao implementado.");
  }

  normalize(url: string): string {
    return url;
  }
}
