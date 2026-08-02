/**
 * edital-analysis.ts
 *
 * Orquestração de análise de edital via AI Lab.
 * Monta payload, chama client, adapta resposta.
 */

import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "../config";
import { aiLabUpload, aiLabPollJob } from "../client";
import { adaptEditalResponse } from "../adapters/edital-adapter";
import type { AnalyzeEditalInput, AnalyzeEditalOutput } from "../contracts";

const operationLogger = logger.child({ scope: "ai-lab:edital-analysis" });

/**
 * Executa análise de edital via AI Lab
 */
export async function runEditalAnalysis(
  input: AnalyzeEditalInput,
  apiKey: string
): Promise<AnalyzeEditalOutput | null> {
  if (!aiLabConfig.analysisEnabled()) {
    operationLogger.info("Análise de edital AI Lab desabilitada.");
    return null;
  }

  const startTime = Date.now();

  try {
    if (input.documents.length === 0) {
      operationLogger.warn("Análise de edital AI Lab abortada: nenhum documento foi fornecido.", {
        analysisId: input.analysisId,
      });
      return null;
    }

    const primaryDocument =
      input.documents.find((doc) => {
        const normalizedMimeType = (doc.mimeType ?? "").toLowerCase();
        return normalizedMimeType === "application/pdf" || doc.filename.toLowerCase().endsWith(".pdf");
      }) ?? input.documents[0];

    // Ensure filename has a proper extension so AI Lab can detect the file type.
    // PNCP URLs often produce numeric-only filenames (e.g. "7") without extension.
    const resolvedFilename = (() => {
      const name = primaryDocument.filename ?? "edital";
      const hasExtension = /\.[a-z0-9]{2,5}$/i.test(name);
      if (hasExtension) return name;
      const mime = (primaryDocument.mimeType ?? "").toLowerCase();
      if (mime === "application/pdf" || mime.includes("pdf")) return `${name}.pdf`;
      if (mime.includes("word") || mime.includes("docx")) return `${name}.docx`;
      // Default to .pdf since most editals are PDFs
      return `${name}.pdf`;
    })();

    operationLogger.info("Enviando edital para análise via AI Lab.", {
      analysisId: input.analysisId,
      documentCount: input.documents.length,
      primaryFilename: resolvedFilename,
      primaryMimeType: primaryDocument.mimeType,
    });

    // Envia o PDF principal do edital para o endpoint de Deep Analysis.
    const rawResponse = await aiLabUpload<{
      status?: string;
      jobId?: string;
      analysisRunId?: string;
      professionalReport?: Record<string, unknown>;
      result?: {
        decisao?: string;
        confianca?: number;
        resumoExecutivo?: string;
        riscos?: string[];
        exigenciasRelevantes?: string[];
        professionalReport?: Record<string, unknown>;
        documentSelection?: Record<string, unknown>;
      };
    }>({
      path: "/api/v1/analyze-edital",
      files: [
        {
          buffer: primaryDocument.buffer,
          filename: resolvedFilename,
          mimeType: primaryDocument.mimeType,
        },
      ],
      fileFieldName: "file",
      alsoAppendLegacyFilesField: true,
      body: {
        analysisId: input.analysisId,
        metadata: input.metadata,
      },
      apiKey,
      timeoutMs: aiLabConfig.analysisTimeoutMs(),
    });

    // Se retornou um job assíncrono, faz polling
    if (rawResponse.jobId && rawResponse.status !== "completed") {
      operationLogger.info("Análise assíncrona iniciada, fazendo polling.", {
        analysisId: input.analysisId,
        jobId: rawResponse.jobId,
      });

      const pollResult = await aiLabPollJob<{
        status?: string;
        analysisRunId?: string;
        professionalReport?: Record<string, unknown>;
        result?: {
          decisao?: string;
          confianca?: number;
          resumoExecutivo?: string;
          riscos?: string[];
          exigenciasRelevantes?: string[];
          professionalReport?: Record<string, unknown>;
          documentSelection?: Record<string, unknown>;
        };
      }>({
        jobId: rawResponse.jobId,
        endpoint: "/api/v1/analyze-edital/job",
        apiKey,
      });

      if (!pollResult) {
        operationLogger.warn("Job do AI Lab não retornou resultado.", {
          analysisId: input.analysisId,
          jobId: rawResponse.jobId,
        });
        return null;
      }

      const adapted = adaptEditalResponse(
        {
          status: "completed",
          analysisRunId: pollResult.analysisRunId,
          jobId: rawResponse.jobId,
          result: pollResult.result,
          professionalReport: pollResult.professionalReport ?? pollResult.result?.professionalReport,
        },
        input.analysisId
      );

      operationLogger.info("Análise de edital AI Lab concluída (async).", {
        analysisId: input.analysisId,
        jobId: rawResponse.jobId,
        decision: adapted.decision,
        hasProfessionalReport: !!adapted.professionalReport,
        professionalReportKeys: adapted.professionalReport ? Object.keys(adapted.professionalReport) : [],
        latencyMs: Date.now() - startTime,
      });

      return adapted;
    }

    // Resposta síncrona
    const adapted = adaptEditalResponse(
      {
        status: "completed",
        analysisRunId: rawResponse.analysisRunId,
        jobId: rawResponse.jobId,
        result: rawResponse.result,
        professionalReport: rawResponse.professionalReport ?? rawResponse.result?.professionalReport,
      },
      input.analysisId
    );

    operationLogger.info("Análise de edital AI Lab concluída (sync).", {
      analysisId: input.analysisId,
      decision: adapted.decision,
      hasProfessionalReport: !!adapted.professionalReport,
      professionalReportKeys: adapted.professionalReport ? Object.keys(adapted.professionalReport) : [],
      latencyMs: Date.now() - startTime,
    });

    return adapted;
  } catch (error) {
    operationLogger.error("Erro na análise de edital via AI Lab.", {
      analysisId: input.analysisId,
      error,
      latencyMs: Date.now() - startTime,
    });
    return null;
  }
}
