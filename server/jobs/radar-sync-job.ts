import { logger } from "@/server/logging/logger";
import { normalizeSearchText } from "@/server/services/radar/opportunity-normalization";
import type { JobRunResult } from "./job-registry";

const jobLogger = logger.child({ scope: "radar-sync-job" });

const BATCH_SIZE = 1000;
const AI_LAB_TIMEOUT_MS = 30000;

/**
 * Sincroniza oportunidades do AI Lab para o banco local do LicitaCheck.
 * Executa a cada 10 minutos para manter RadarOpportunityIndex atualizado.
 */
export async function radarSyncJobHandler(): Promise<JobRunResult> {
  const startTime = Date.now();
  let recordsProcessed = 0;

  try {
    jobLogger.info("Starting radar sync from AI Lab");

    const aiLabUrl = process.env.AI_LAB_BASE_URL || "http://127.0.0.1:3001";
    const apiKey = process.env.AI_LAB_API_KEY;

    if (!apiKey) {
      throw new Error("AI_LAB_API_KEY not configured");
    }

    // Buscar oportunidades em lotes do AI Lab
    let offset = 0;
    let hasMore = true;
    let totalSynced = 0;

    // Importar Prisma dinamicamente para evitar circular dependency
    const { prisma } = await import("@/server/db");

    while (hasMore) {
      try {
        const response = await fetch(
          `${aiLabUrl}/api/v1/radar/bulk-export?limit=${BATCH_SIZE}&offset=${offset}`,
          {
            method: "GET",
            headers: {
              "Content-Type": "application/json",
              "Authorization": `Bearer ${apiKey}`,
            },
            signal: AbortSignal.timeout(AI_LAB_TIMEOUT_MS),
          }
        );

        if (!response.ok) {
          throw new Error(`AI Lab API returned ${response.status}`);
        }

        const data = (await response.json()) as {
          success: boolean;
          items: Array<{
            numeroControlePncp: string;
            cnpj?: string | null;
            source?: string | null;
            agency?: string | null;
            uf?: string | null;
            city?: string | null;
            modality?: string | null;
            number?: string | null;
            objectRaw?: string | null;
            estimatedValue?: number | null;
            publishedAt?: string | null;
            openingAt?: string | null;
            closingAt?: string | null;
            sourceUrl?: string | null;
            status?: string | null;
          }>;
          pagination: {
            total: number;
            limit: number;
            offset: number;
            hasMore: boolean;
          };
        };

        // Fontes não-PNCP não têm numeroControlePNCP — gerar ID sintético
        // composto para elas possam aparecer no radar local.
        const VALID_SOURCES = [
          "PNCP", "DOU", "DOE_SP", "DOE_MG", "QUERIDO_DIARIO",
          "LICITANET", "PORTAL", "SC", "AL", "DF", "MA", "PI", "SE",
          "TO", "MT", "RO", "MG", "BA", "PA", "PE", "PB", "AM", "RS",
          "AC", "AP", "CE", "ES", "GO", "MS", "RJ", "RN", "SP", "PR", "RR",
        ] as const;
        type SourceEnum = (typeof VALID_SOURCES)[number];

        const items = (data.items || []).map((i) => {
          if (i.numeroControlePncp) return i;
          const fallback = i.number || i.sourceUrl || i.agency || "sem-id";
          const compositeId = `${i.source || "PORTAL"}-${fallback}`.replace(/\s+/g, "_").slice(0, 200);
          return { ...i, numeroControlePncp: compositeId };
        });
        if (items.length === 0) {
          break;
        }

        // Upsert em lote
        for (const item of items) {
          try {
            const sourceVal: SourceEnum = (
              VALID_SOURCES as readonly string[]
            ).includes(item.source || "")
              ? (item.source as SourceEnum)
              : "PORTAL";

            await prisma.radarOpportunityIndex.upsert({
              where: { numeroControlePncp: item.numeroControlePncp },
              create: {
                numeroControlePncp: item.numeroControlePncp,
                source: sourceVal,
                cnpj: item.cnpj || null,
                agency: item.agency || null,
                uf: item.uf || "DF",
                city: item.city || null,
                modalidadeNome: item.modality || null,
                valorTotalEstimado: item.estimatedValue || null,
                dataPublicacaoPncp: item.publishedAt ? new Date(item.publishedAt) : null,
                dataEncerramentoProposta: item.closingAt
                  ? new Date(item.closingAt)
                  : null,
                objetoCompra: item.objectRaw?.slice(0, 1000) || null,
                queryTextNormalized: normalizeSearchText(item.objectRaw?.slice(0, 2600)) || null,
                linkSistemaOrigem: item.sourceUrl || null,
                sourceCapturedAt: new Date(),
              },
              update: {
                objetoCompra: item.objectRaw?.slice(0, 1000) || undefined,
                queryTextNormalized: normalizeSearchText(item.objectRaw?.slice(0, 2600)) || undefined,
                valorTotalEstimado: item.estimatedValue || undefined,
                linkSistemaOrigem: item.sourceUrl || undefined,
                sourceCapturedAt: new Date(),
              },
            });
            recordsProcessed++;
            totalSynced++;
          } catch (itemError) {
            jobLogger.warn("Failed to upsert opportunity", {
              numeroControlePncp: item.numeroControlePncp,
              error: itemError instanceof Error ? itemError.message : String(itemError),
            });
          }
        }

        hasMore = data.pagination?.hasMore ?? false;
        offset += BATCH_SIZE;

        jobLogger.info("Radar sync page completed", {
          offset: offset - BATCH_SIZE,
          itemsProcessed: items.length,
          totalSynced,
        });
      } catch (pageError) {
        jobLogger.error("Failed to fetch page from AI Lab", {
          offset,
          error: pageError instanceof Error ? pageError.message : String(pageError),
        });
        break;
      }
    }

    const durationMs = Date.now() - startTime;

    jobLogger.info("Radar sync completed", {
      recordsProcessed: totalSynced,
      durationMs,
    });

    return {
      success: true,
      message: `Synced ${totalSynced} opportunities from AI Lab`,
      recordsProcessed: totalSynced,
      durationMs,
    };
  } catch (error) {
    const durationMs = Date.now() - startTime;
    jobLogger.error("Radar sync failed", {
      error: error instanceof Error ? error.message : String(error),
      durationMs,
    });

    return {
      success: false,
      message: error instanceof Error ? error.message : "Unknown error",
      durationMs,
    };
  }
}
