/**
 * recurso-analysis.ts
 *
 * Orquestração de análise de recurso administrativo via AI Lab.
 */

import { logger } from "@/server/infra/logging/logger";
import { aiLabConfig } from "../config";
import { aiLabRequest, aiLabPollJob } from "../client";
import { adaptRecursoResponse } from "../adapters/recurso-adapter";
import type { AnalyzeRecursoInput, AnalyzeRecursoOutput } from "../contracts";

const operationLogger = logger.child({ scope: "ai-lab:recurso-analysis" });

/**
 * Executa análise de recurso administrativo via AI Lab
 */
export async function runRecursoAnalysis(
  input: AnalyzeRecursoInput,
  apiKey: string
): Promise<AnalyzeRecursoOutput | null> {
  if (!aiLabConfig.recursoEnabled()) {
    operationLogger.info("Análise de recurso AI Lab desabilitada.");
    return null;
  }

  const startTime = Date.now();

  try {
    operationLogger.info("Enviando recurso para análise via AI Lab.", {
      analysisId: input.analysisId,
      editalDocCount: input.editalDocuments.length,
    });

    // Monta o ZIP do concorrente se necessário
    const concorrenteFile = new File(
      [new Uint8Array(input.concorrenteZipBuffer)],
      input.concorrenteZipFilename,
      { type: "application/zip" }
    );

    // Envia documentos para o AI Lab
    const rawResponse = await aiLabRequest<{
      status?: string;
      jobId?: string;
      decision?: string;
      decisao?: string;
      confidence?: number;
      confianca?: number;
      resumo?: string;
      irregularidades?: string[];
      fundamentosJuridicos?: string[];
      recomendacoes?: string[];
      minutaRecurso?: string;
      prazoRecurso?: string;
      checklistHabilitacao?: string[];
      validadeCertidoes?: string[];
      conformidadeProposta?: string[];
      dadosEdital?: Record<string, unknown>;
    }>({
      method: "POST",
      path: "/api/analyze-recurso",
      body: {
        analysisId: input.analysisId,
        editalDocuments: input.editalDocuments.map((doc) => ({
          filename: doc.filename,
          mimeType: doc.mimeType,
          bucket: doc.bucket,
          category: doc.category,
        })),
        dadosEmpresa: input.dadosEmpresa,
      },
      apiKey,
      timeoutMs: aiLabConfig.analysisTimeoutMs(),
    });

    // Se retornou um job assíncrono, faz polling
    if (rawResponse.jobId && rawResponse.status !== "completed") {
      operationLogger.info("Análise de recurso assíncrona iniciada, fazendo polling.", {
        analysisId: input.analysisId,
        jobId: rawResponse.jobId,
      });

      const result = await aiLabPollJob<{
        status?: string;
        decision?: string;
        confidence?: number;
        resumo?: string;
        irregularidades?: string[];
        fundamentosJuridicos?: string[];
        recomendacoes?: string[];
        minutaRecurso?: string;
        prazoRecurso?: string;
        checklistHabilitacao?: string[];
        validadeCertidoes?: string[];
        conformidadeProposta?: string[];
        dadosEdital?: Record<string, unknown>;
      }>({
        jobId: rawResponse.jobId,
        endpoint: "/api/analyze-recurso/job",
        apiKey,
      });

      if (!result) {
        return null;
      }

      const adapted = adaptRecursoResponse(result);

      operationLogger.info("Análise de recurso AI Lab concluída (async).", {
        analysisId: input.analysisId,
        jobId: rawResponse.jobId,
        decision: adapted.decision,
        latencyMs: Date.now() - startTime,
      });

      return adapted;
    }

    // Resposta síncrona
    const adapted = adaptRecursoResponse(rawResponse);

    operationLogger.info("Análise de recurso AI Lab concluída (sync).", {
      analysisId: input.analysisId,
      decision: adapted.decision,
      latencyMs: Date.now() - startTime,
    });

    return adapted;
  } catch (error) {
    operationLogger.error("Erro na análise de recurso via AI Lab.", {
      analysisId: input.analysisId,
      error,
      latencyMs: Date.now() - startTime,
    });
    return null;
  }
}
