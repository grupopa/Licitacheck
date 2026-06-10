import * as legacySicafClient from "@/server/services/compliance/sicaf-crc-service";

export type SicafIntegration = {
  fetchCrcByCnpj: typeof legacySicafClient.requestSicafCrc;
  crcPortalUrl: typeof legacySicafClient.SICAF_CRC_URL;
};

export const sicafIntegration: SicafIntegration = {
  fetchCrcByCnpj: legacySicafClient.requestSicafCrc,
  crcPortalUrl: legacySicafClient.SICAF_CRC_URL
};

export async function fetchSicafCrcByCnpj(cnpj: string) {
  return sicafIntegration.fetchCrcByCnpj(cnpj);
}

export const SICAF_CRC_URL = sicafIntegration.crcPortalUrl;

export * from "@/server/services/compliance/sicaf-crc-service";
