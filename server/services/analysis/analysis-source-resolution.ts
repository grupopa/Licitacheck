import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import type { StructuredMetadataHints } from "@/server/services/structured-extraction/types";
import {
  choosePrimaryPncpAttachment,
  persistPncpAttachments,
  readPncpAttachmentCollection,
  type PncpPersistedAttachment
} from "@/server/services/radar/pncp-attachments-store";
import { resolveOriginalSourceUrls } from "@/server/services/analysis/document-source-gate";

const sourceResolutionLogger = logger.child({ scope: "analysis-source-resolution" });

export type SourceResolutionResult = {
  pageUrl: string | null;
  documentUrl: string | null;
  resolvedDownloadSource?: string;
};

export type AttachmentCollection = {
  attachments: Array<{
    id: string;
    downloadUrl: string;
    storageKey: string | null;
  }>;
};

export type AnalysisSourceResolution = {
  sourceResolution: SourceResolutionResult;
  pncpControl: string | null;
  attachmentCollection: AttachmentCollection | null;
  primaryAttachment: PncpPersistedAttachment | null;
};

export async function resolveAnalysisOriginalSource(
  sourceReferences: unknown
): Promise<AnalysisSourceResolution> {
  const sourceResolution = resolveOriginalSourceUrls(sourceReferences);
  const pncpControl = extractPncpControlFromSourceReferences(sourceReferences);
  const attachmentCollection = pncpControl
    ? await readPncpAttachmentCollection(pncpControl)
    : null;
  const primaryAttachment = choosePrimaryPncpAttachment(attachmentCollection);

  if (!sourceResolution.documentUrl && primaryAttachment) {
    return {
      sourceResolution: {
        ...sourceResolution,
        documentUrl: primaryAttachment.downloadUrl,
        resolvedDownloadSource: "persistedAttachment" as const
      },
      pncpControl,
      attachmentCollection,
      primaryAttachment
    };
  }

  return {
    sourceResolution,
    pncpControl,
    attachmentCollection,
    primaryAttachment
  };
}

export function extractPncpControlFromSourceReferences(sourceReferences: unknown): string | null {
  if (!Array.isArray(sourceReferences)) {
    return null;
  }

  for (const item of sourceReferences) {
    if (!item || typeof item !== "object" || Array.isArray(item)) {
      continue;
    }

    const record = item as Record<string, unknown>;
    const values = [record.url, record.pageUrl, record.documentUrl]
      .map((value) => (typeof value === "string" ? value.trim() : ""))
      .filter(Boolean);

    for (const value of values) {
      const direct = value.match(/\b(\d{14}-1-\d{1,6}\/\d{4})\b/);
      if (direct?.[1]) {
        return direct[1];
      }

      try {
        const parsed = new URL(value);
        const pageMatch = parsed.pathname.match(/^\/app\/editais\/(\d{14})\/(\d{4})\/(\d+)/);
        if (pageMatch?.[1] && pageMatch[2] && pageMatch[3]) {
          return `${pageMatch[1]}-1-${Number(pageMatch[3])}/${pageMatch[2]}`;
        }

        const fileMatch = parsed.pathname.match(/\/orgaos\/(\d{14})\/compras\/(\d{4})\/(\d+)\/arquivos\//);
        if (fileMatch?.[1] && fileMatch[2] && fileMatch[3]) {
          return `${fileMatch[1]}-1-${Number(fileMatch[3])}/${fileMatch[2]}`;
        }
      } catch {
        continue;
      }
    }
  }

  return null;
}

export async function buildMetadataHintsFromPncpControl(
  pncpControl: string | null
): Promise<StructuredMetadataHints | null> {
  if (!pncpControl) {
    return null;
  }

  try {
    const record = await prisma.radarOpportunityIndex.findUnique({
      where: {
        numeroControlePncp: pncpControl
      },
      select: {
        objetoCompra: true,
        agency: true,
        modalidadeNome: true,
        modoDisputaNome: true,
        valorTotalEstimado: true,
        procurementNumber: true,
        processo: true,
        codigoUnidadeAdministrativa: true
      }
    });

    if (!record) {
      return null;
    }

    const numericValue =
      typeof record.valorTotalEstimado === "number" && Number.isFinite(record.valorTotalEstimado)
        ? record.valorTotalEstimado
        : null;

    const hints: StructuredMetadataHints = {
      source: "PNCP",
      objeto: record.objetoCompra ?? null,
      orgao: record.agency ?? null,
      uasg: record.codigoUnidadeAdministrativa ?? null,
      tipo_procedimento: record.modalidadeNome ?? null,
      modo_disputa: record.modoDisputaNome ?? null,
      numero_compra: record.procurementNumber ?? null,
      numero_processo: record.processo ?? null,
      valor_estimado:
        numericValue != null && numericValue > 0
          ? { numeric: numericValue }
          : null
    };

    return hints;
  } catch (error) {
    sourceResolutionLogger.warn("Failed to load PNCP metadata hints; continuing without them.", {
      pncpControl,
      error: error instanceof Error ? error.message : String(error)
    });
    return null;
  }
}

export function logEditalPipelineCheckpoint(input: {
  analysisId: string;
  documentId?: string;
  originalUrl?: string | null;
  storagePath?: string | null;
  status?: string;
  message?: string;
  downloadStarted?: boolean;
  downloadSucceeded?: boolean;
  persistedSucceeded?: boolean;
  fileLocatedForParse?: boolean;
  textExtractionStarted?: boolean;
  textExtractionSucceeded?: boolean;
  structuredExtractionStarted?: boolean;
  structuredExtractionSucceeded?: boolean;
  businessIntelligenceStarted?: boolean;
  businessIntelligenceSucceeded?: boolean;
  extra?: Record<string, unknown>;
}) {
  sourceResolutionLogger.info("Edital analysis pipeline checkpoint.", {
    editalId: input.analysisId,
    analysisId: input.analysisId,
    documentId: input.documentId ?? null,
    originalUrl: input.originalUrl ?? null,
    storageKey: input.storagePath ?? null,
    filePath: input.storagePath ?? null,
    status: input.status ?? "OK",
    message: input.message ?? null,
    downloadStarted: input.downloadStarted ?? false,
    downloadSucceeded: input.downloadSucceeded ?? false,
    persistedSucceeded: input.persistedSucceeded ?? false,
    fileLocatedForParse: input.fileLocatedForParse ?? false,
    textExtractionStarted: input.textExtractionStarted ?? false,
    textExtractionSucceeded: input.textExtractionSucceeded ?? false,
    structuredExtractionStarted: input.structuredExtractionStarted ?? false,
    structuredExtractionSucceeded: input.structuredExtractionSucceeded ?? false,
    businessIntelligenceStarted: input.businessIntelligenceStarted ?? false,
    businessIntelligenceSucceeded: input.businessIntelligenceSucceeded ?? false,
    ...input.extra
  });
}
