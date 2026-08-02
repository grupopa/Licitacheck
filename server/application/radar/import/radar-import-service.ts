/**
 * Radar Import Service — Detail and file fetching for import.
 *
 * Extracted from radar-opportunity-service.ts (M5C).
 * Handles fetching PNCP purchase details and files for import.
 */

import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { fetchJson } from "@/server/infra/providers/shared/http-client";
import {
  mapIndexedOpportunityToPurchaseDetail,
} from "@/server/services/radar/radar-detail-service";
import {
  parseNumeroControlePncp,
} from "@/server/services/radar/radar-search-helpers";
import type {
  PncpFileReference,
  PncpPurchaseDetail,
} from "@/server/services/radar/radar-server-types";

const radarImportLogger = logger.child({ scope: "radar-import-service" });

/**
 * Fetch the full PNCP purchase detail for a given control number.
 * Falls back to indexed snapshot if PNCP API fails.
 */
export async function fetchRadarImportDetail(
  control: string,
  parsedControl: NonNullable<ReturnType<typeof parseNumeroControlePncp>>,
  warnings: string[]
): Promise<PncpPurchaseDetail> {
  try {
    return await fetchJson<PncpPurchaseDetail>(
      `https://pncp.gov.br/api/consulta/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}`,
      { provider: "pncp-radar", timeoutMs: 15_000 }
    );
  } catch (error) {
    radarImportLogger.warn("PNCP detail endpoint failed. Falling back to indexed snapshot.", {
      numeroControlePncp: control,
      error,
    });

    const indexed = await prisma.radarOpportunityIndex.findUnique({
      where: { numeroControlePncp: control },
      select: {
        numeroControlePncp: true, anoCompra: true, sequencialCompra: true,
        procurementNumber: true, processo: true, objetoCompra: true,
        modalidadeNome: true, valorTotalEstimado: true, dataPublicacaoPncp: true,
        dataAberturaProposta: true, dataEncerramentoProposta: true,
        situacaoCompraNome: true, linkSistemaOrigem: true,
        linkProcessoEletronico: true, cnpj: true, agency: true,
        uf: true, city: true,
      },
    });

    if (!indexed) {
      throw new AppError({
        message: "Nao foi possivel carregar detalhes oficiais da licitacao no PNCP neste momento.",
        code: "RADAR_IMPORT_DETAIL_UNAVAILABLE",
        statusCode: 502,
        exposeMessage: true,
      });
    }

    warnings.push("Detalhes completos indisponiveis no PNCP; analise criada com dados indexados.");
    return mapIndexedOpportunityToPurchaseDetail(indexed, parsedControl);
  }
}

/**
 * Read the indexed snapshot of a purchase detail (no API call).
 */
export async function readIndexedRadarImportDetail(
  control: string,
  parsedControl: NonNullable<ReturnType<typeof parseNumeroControlePncp>>
): Promise<PncpPurchaseDetail | null> {
  const indexed = await prisma.radarOpportunityIndex.findUnique({
    where: { numeroControlePncp: control },
    select: {
      numeroControlePncp: true, anoCompra: true, sequencialCompra: true,
      procurementNumber: true, processo: true, objetoCompra: true,
      modalidadeNome: true, valorTotalEstimado: true, dataPublicacaoPncp: true,
      dataAberturaProposta: true, dataEncerramentoProposta: true,
      situacaoCompraNome: true, linkSistemaOrigem: true,
      linkProcessoEletronico: true, cnpj: true, agency: true,
      uf: true, city: true,
    },
  });

  return indexed ? mapIndexedOpportunityToPurchaseDetail(indexed, parsedControl) : null;
}

/**
 * Fetch PNCP files for a given purchase.
 */
export async function fetchRadarImportFiles(
  control: string,
  parsedControl: NonNullable<ReturnType<typeof parseNumeroControlePncp>>,
  warnings: string[]
): Promise<PncpFileReference[]> {
  return fetchJson<PncpFileReference[]>(
    `https://pncp.gov.br/api/pncp/v1/orgaos/${parsedControl.cnpj}/compras/${parsedControl.ano}/${parsedControl.sequencial}/arquivos`,
    { provider: "pncp-radar" }
  ).catch((error) => {
    radarImportLogger.warn("PNCP files endpoint failed.", {
      numeroControlePncp: control,
      error,
    });
    warnings.push("Arquivos da licitacao indisponiveis no PNCP neste momento.");
    return [];
  });
}
