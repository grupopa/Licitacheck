/**
 * Copiloto Service (DESABILITADO)
 *
 * Feature experimental temporariamente desabilitada.
 * Requer modelo Contract no Prisma.
 */

import { logger } from "@/server/infra/logging/logger";

const copilotoLogger = logger.child({ scope: "copiloto-service" });

export type CopilotoContext = {
  userId: string;
  userName: string;
  companyName: string | null;
  cnpj: string | null;
  planTier: string;
  pagePath: string | null;
  pageCount: number;
  opportunities: {
    total: number;
    analyzing: number;
    approved: number;
    postDecision: number;
    won: number;
  };
  contracts: {
    active: number;
    pending: number;
    value: number;
  };
  insights: string[];
};

export async function buildCopilotoContext(_userId: string): Promise<CopilotoContext> {
  copilotoLogger.debug("buildCopilotoContext called (disabled)");

  return {
    userId: _userId,
    userName: "Usuário",
    companyName: null,
    cnpj: null,
    planTier: "free",
    pagePath: null,
    pageCount: 0,
    opportunities: {
      total: 0,
      analyzing: 0,
      approved: 0,
      postDecision: 0,
      won: 0
    },
    contracts: {
      active: 0,
      pending: 0,
      value: 0
    },
    insights: ["Copiloto temporariamente desabilitado"]
  };
}

export async function getCopilotoSuggestions(
  _userId: string,
  _context?: string
): Promise<string[]> {
  return ["Copiloto temporariamente desabilitado"];
}
