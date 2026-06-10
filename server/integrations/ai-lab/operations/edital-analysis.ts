/**
 * edital-analysis.ts
 *
 * Orquestração de análise de edital via AI Lab.
 * Monta payload, chama client, adapta resposta.
 */

import { logger } from "@/server/logging/logger";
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
    operationLogger.info("Enviando edital para análise via AI Lab.", {
      analysisId: input.analysisId,
      documentCount: input.documents.length,
    });

    // Envia documentos para o AI Lab
    const rawResponse = await aiLabUpload<{
      status?: string;
      jobId?: string;
      analysisRunId?: string;
      result?: Record<string, unknown>;
    }>({
      path: "/api/analyze-edital",
      files: input.documents.map((doc) => ({
        buffer: doc.buffer,
        filename: doc.filename,
        mimeType: doc.mimeType,
      })),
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

      const result = await aiLabPollJob<{
        status?: string;
        analysisRunId?: string;
        result?: Record<string, unknown>;
      }>({
        jobId: rawResponse.jobId,
        endpoint: "/api/analyze-edital/job",
        apiKey,
      });

      if (!result) {
        operationLogger.warn("Job do AI Lab não retornou resultado.", {
          analysisId: input.analysisId,
          jobId: rawResponse.jobId,
        });
        return null;
      }

      const adapted = adaptEditalResponse(
        {
          status: result.status ?? "completed",
          analysisRunId: result.analysisRunId,
          jobId: rawResponse.jobId,
          result: result.result,
        },
        input.analysisId
      );

      operationLogger.info("Análise de edital AI Lab concluída (async).", {
        analysisId: input.analysisId,
        jobId: rawResponse.jobId,
        decision: adapted.decision,
        latencyMs: Date.now() - startTime,
      });

      return adapted;
    }

    // Resposta síncrona
    const adapted = adaptEditalResponse(
      {
        status: rawResponse.status ?? "completed",
        analysisRunId: rawResponse.analysisRunId,
        jobId: rawResponse.jobId,
        result: rawResponse.result,
      },
      input.analysisId
    );

    operationLogger.info("Análise de edital AI Lab concluída (sync).", {
      analysisId: input.analysisId,
      decision: adapted.decision,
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
