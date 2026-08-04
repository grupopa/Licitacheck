import type { IMonitorProvider, MonitoringProviderId } from "../types/provider";
export type { IMonitorProvider } from "../types/provider";
import { ComprasGovProvider } from "./comprasgov/comprasgov.provider";
import { BLLProvider } from "./bll/bll.provider";
import { BNCProvider } from "./bnc/bnc.provider";
import { ComprasMGProvider } from "./comprasmg/comprasmg.provider";
import { PortalComprasPublicasProvider } from "./portalcompraspublicas/portalcompraspublicas.provider";
import { LicitanetProvider } from "./licitanet/licitanet.provider";
import { LicitarDigitalProvider } from "./licitardigital/licitardigital.provider";

const providers: IMonitorProvider[] = [
  new ComprasGovProvider(),
  new BLLProvider(),
  new BNCProvider(),
  new ComprasMGProvider(),
  new PortalComprasPublicasProvider(),
  new LicitanetProvider(),
  new LicitarDigitalProvider()
];

const providerMap = new Map<MonitoringProviderId, IMonitorProvider>(
  providers.map((p) => [p.id, p])
);

export function getProviderById(id: MonitoringProviderId): IMonitorProvider | undefined {
  return providerMap.get(id);
}

export function resolveProviderFromUrl(url: string): IMonitorProvider | undefined {
  return providers.find((p) => p.supports(url));
}

export function resolveProvider(providerId: MonitoringProviderId, url?: string): IMonitorProvider {
  if (url) {
    const fromUrl = resolveProviderFromUrl(url);
    if (fromUrl) return fromUrl;
  }

  const fromId = providerMap.get(providerId);
  if (fromId) return fromId;

  throw new Error(`Provider "${providerId}" nao encontrado.`);
}

export function listProviders(): Array<{ id: MonitoringProviderId; name: string; domain: string; logoUrl: string; brandColor: string }> {
  return providers.map((p) => ({ id: p.id, name: p.name, domain: p.domain, logoUrl: p.logoUrl, brandColor: p.brandColor }));
}
