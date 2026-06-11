/**
 * pncp.ts
 *
 * Orquestração de análise direta por PNCP via AI Lab.
 */

import { logger } from "@/server/logging/logger";
import { aiLabConfig } from "../config";
import { aiLabRequest, aiLabPollJob } from "../client";
import { adaptEditalResponse } from "../adapters/edital-adapter";
import type { AnalyzePncpInput, AnalyzePncpOutput, AnalyzeEditalOutput } from "../contracts";

const operationLogger = logger.child({ scope: "ai-lab:pncp" });

/**
 * Executa análise direta por PNCP via AI Lab
 */
export async function runPncpAnalysis(
  input: AnalyzePncpInput,
  apiKey: string
): Promise<AnalyzePncpOutput | null> {
  if (!aiLabConfig.pncpEnabled()) {
    operationLogger.info("Análise PNCP AI Lab desabilitada.");
    return null;
  }

  const startTime = Date.now();

  try {
    operationLogger.info("Enviando PNCP para análise via AI Lab.", {
      analysisId: input.analysisId,
      numeroControlePNCP: input.numeroControlePNCP,
    });

    const rawResponse = await aiLabRequest<{
      status?: string;
      jobId?: string;
      result?: Record<string, unknown>;
    }>({
      method: "POST",
      path: "/api/v1/analyze-pncp",
      body: {
        numeroControlePNCP: input.numeroControlePNCP,
        pncpId: input.pncpId,
        ano: input.ano,
        sequencialCompra: input.sequencialCompra,
        analysisId: input.analysisId,
      },
      apiKey,
    });

    // Se retornou um job assíncrono, faz polling
    if (rawResponse.jobId && rawResponse.status !== "completed") {
      operationLogger.info("Análise PNCP assíncrona iniciada, fazendo polling.", {
        analysisId: input.analysisId,
        jobId: rawResponse.jobId,
      });

      const result = await aiLabPollJob<{
        status?: string;
        analysisRunId?: string;
        result?: Record<string, unknown>;
      }>({
        jobId: rawResponse.jobId,
        endpoint: "/api/v1/analyze-edital/job",
        apiKey,
      });

      if (!result) {
        return null;
      }

      // Polling concluído — passa o resultado direto, igual ao caminho síncrono
      const adapted = adaptEditalResponse(result as any, input.analysisId);

      operationLogger.info("Análise PNCP AI Lab concluída (async).", {
        analysisId: input.analysisId,
        jobId: rawResponse.jobId,
        latencyMs: Date.now() - startTime,
      });

      return {
        status: "completed",
        jobId: rawResponse.jobId,
        result: adapted,
      };
    }

    // Resposta síncrona — passa o rawResponse diretamente
    const adapted = adaptEditalResponse(rawResponse as any, input.analysisId);

    operationLogger.info("Análise PNCP AI Lab concluída (sync).", {
      analysisId: input.analysisId,
      latencyMs: Date.now() - startTime,
    });

    return {
      status: "completed",
      jobId: rawResponse.jobId,
      result: adapted,
    };
  } catch (error) {
    operationLogger.error("Erro na análise PNCP via AI Lab.", {
      analysisId: input.analysisId,
      numeroControlePNCP: input.numeroControlePNCP,
      error,
      latencyMs: Date.now() - startTime,
    });
    return null;
  }
}
