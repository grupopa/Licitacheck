/**
 * compliance.ts
 *
 * Operacoes de compliance via AI Lab:
 * - Auditoria de edital
 * - Due Diligence de Integridade
 */

import { logger } from "@/server/infra/logging/logger";
import { aiLabRequest } from "../client";
import type { AuditEditalInput, DueDiligenceInput } from "../contracts";

const operationLogger = logger.child({ scope: "ai-lab:compliance" });

export async function runAuditEdital(
  input: AuditEditalInput,
  apiKey: string
): Promise<Record<string, unknown> | null> {
  const startTime = Date.now();

  try {
    const response = await aiLabRequest<Record<string, unknown>>({
      method: "POST",
      path: "/api/v1/audit/edital/text",
      body: {
        texto: input.texto
      },
      apiKey
    });

    operationLogger.info("Audit edital completed.", {
      textLength: input.texto.length,
      latencyMs: Date.now() - startTime
    });

    return response;
  } catch (error) {
    operationLogger.error("Audit edital failed.", {
      textLength: input.texto.length,
      error,
      latencyMs: Date.now() - startTime
    });

    return null;
  }
}

export async function runDueDiligence(
  input: DueDiligenceInput,
  apiKey: string
): Promise<Record<string, unknown> | null> {
  const startTime = Date.now();

  try {
    const response = await aiLabRequest<Record<string, unknown>>({
      method: "POST",
      path: "/api/v1/ddi/analyze",
      body: {
        cnpj: input.cnpj,
        dados_receita: input.dados_receita,
        ceis: input.ceis,
        cnep: input.cnep
      },
      apiKey
    });

    operationLogger.info("Due diligence completed.", {
      cnpj: input.cnpj,
      latencyMs: Date.now() - startTime
    });

    return response;
  } catch (error) {
    operationLogger.error("Due diligence failed.", {
      cnpj: input.cnpj,
      error,
      latencyMs: Date.now() - startTime
    });

    return null;
  }
}
