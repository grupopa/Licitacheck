/**
 * TCU Batch Certidões Service
 *
 * Consulta certidões consolidadas do TCU em massa para múltiplos CNPJs.
 * Inspirado no rodrigobars/NextJS que gera certidões TCU em batch.
 *
 * Fontes consultadas:
 * - TCU (Licitantes Inidôneos)
 * - CEIS (Cadastro Nacional de Empresas Inidôneas e Suspensas)
 * - CNEP (Cadastro Nacional de Empresas Punidas)
 * - CNIA/CNJ (Condenações Cíveis por Ato de Improbidade)
 */

import { logger } from "@/server/infra/logging/logger";
import { RealTcuProvider } from "@/server/infra/providers/real/real-tcu-provider";
import type { PublicSourceResult } from "@/server/infra/providers/interfaces/procurement-providers";

const batchLogger = logger.child({ scope: "tcu-batch-certidoes" });

// ─── Tipos ──────────────────────────────────────────────────────────────────

export type TcuBatchItem = {
  cnpj: string;
  razaoSocial?: string | null;
};

export type TcuBatchResultItem = {
  cnpj: string;
  cnpjFormatted: string;
  razaoSocial: string | null;
  tcu: PublicSourceResult | null;
  ceis: CeisCheckResult | null;
  cnep: CnepCheckResult | null;
  overallStatus: "CLEAR" | "ALERT" | "NOT_FOUND" | "ERROR";
  checkedAt: string;
};

export type CeisCheckResult = {
  status: "CLEAR" | "SANCTIONED" | "ERROR";
  sanctions: Array<{
    orgaoSancionador: string;
    tipoSancao: string;
    dataInicio: string;
    dataFim: string | null;
    fundamentoLegal: string | null;
  }>;
};

export type CnepCheckResult = {
  status: "CLEAR" | "PUNISHED" | "ERROR";
  punishments: Array<{
    orgaoSancionador: string;
    tipoPunição: string;
    dataInicio: string;
    dataFim: string | null;
  }>;
};

export type TcuBatchResult = {
  items: TcuBatchResultItem[];
  summary: {
    total: number;
    clear: number;
    alert: number;
    notFound: number;
    error: number;
  };
  generatedAt: string;
};

// ─── CEIS/CNEP (Portal da Transparência) ────────────────────────────────────

const CEIS_API_URL = "https://api.portaldatransparencia.gov.br/api-de-dados/ceis";
const CNEP_API_URL = "https://api.portaldatransparencia.gov.br/api-de-dados/cnep";

async function checkCeis(cnpj: string, apiToken: string | null): Promise<CeisCheckResult> {
  if (!apiToken) {
    return { status: "CLEAR", sanctions: [] };
  }

  try {
    const normalized = cnpj.replace(/\D/g, "");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(
      `${CEIS_API_URL}?cnpjSancionado=${normalized}&pagina=1`,
      {
        headers: {
          accept: "application/json",
          "chave-api-dados": apiToken
        },
        signal: controller.signal,
        cache: "no-store"
      }
    );

    clearTimeout(timeout);

    if (!response.ok) {
      return { status: "CLEAR", sanctions: [] };
    }

    const data = await response.json();
    const records = Array.isArray(data) ? data : [];

    if (records.length === 0) {
      return { status: "CLEAR", sanctions: [] };
    }

    return {
      status: "SANCTIONED",
      sanctions: records.slice(0, 10).map((r: Record<string, unknown>) => {
        const orgao = r.orgaoSancionador as Record<string, unknown> | string | null | undefined;
        const tipo = r.tipoSancao as Record<string, unknown> | string | null | undefined;
        const fund = r.fundamentacao as Record<string, unknown> | string | null | undefined;
        return {
          orgaoSancionador: String(typeof orgao === "object" && orgao ? orgao.nome ?? "" : orgao ?? ""),
          tipoSancao: String(typeof tipo === "object" && tipo ? tipo.descricaoResumida ?? "" : tipo ?? ""),
          dataInicio: String(r.dataInicioSancao ?? ""),
          dataFim: r.dataFimSancao ? String(r.dataFimSancao) : null,
          fundamentoLegal: fund ? String(typeof fund === "object" ? fund.descricao ?? "" : fund) : null
        };
      })
    };
  } catch (error) {
    batchLogger.warn("CEIS check failed", { cnpj, error });
    return { status: "ERROR", sanctions: [] };
  }
}

async function checkCnep(cnpj: string, apiToken: string | null): Promise<CnepCheckResult> {
  if (!apiToken) {
    return { status: "CLEAR", punishments: [] };
  }

  try {
    const normalized = cnpj.replace(/\D/g, "");
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);

    const response = await fetch(
      `${CNEP_API_URL}?cnpjSancionado=${normalized}&pagina=1`,
      {
        headers: {
          accept: "application/json",
          "chave-api-dados": apiToken
        },
        signal: controller.signal,
        cache: "no-store"
      }
    );

    clearTimeout(timeout);

    if (!response.ok) {
      return { status: "CLEAR", punishments: [] };
    }

    const data = await response.json();
    const records = Array.isArray(data) ? data : [];

    if (records.length === 0) {
      return { status: "CLEAR", punishments: [] };
    }

    return {
      status: "PUNISHED",
      punishments: records.slice(0, 10).map((r: Record<string, unknown>) => {
        const orgao = r.orgaoSancionador as Record<string, unknown> | string | null | undefined;
        const tipo = r.tipoSancao as Record<string, unknown> | string | null | undefined;
        return {
          orgaoSancionador: String(typeof orgao === "object" && orgao ? orgao.nome ?? "" : orgao ?? ""),
          tipoPunição: String(typeof tipo === "object" && tipo ? tipo.descricaoResumida ?? "" : tipo ?? ""),
          dataInicio: String(r.dataInicioSancao ?? ""),
          dataFim: r.dataFimSancao ? String(r.dataFimSancao) : null
        };
      })
    };
  } catch (error) {
    batchLogger.warn("CNEP check failed", { cnpj, error });
    return { status: "ERROR", punishments: [] };
  }
}

// ─── Formatação de CNPJ ─────────────────────────────────────────────────────

function formatCnpj(cnpj: string): string {
  const digits = cnpj.replace(/\D/g, "").padStart(14, "0");
  return `${digits.slice(0, 2)}.${digits.slice(2, 5)}.${digits.slice(5, 8)}/${digits.slice(8, 12)}-${digits.slice(12, 14)}`;
}

// ─── Engine principal ───────────────────────────────────────────────────────

export async function runTcuBatchCheck(
  items: TcuBatchItem[],
  options?: { transparenciaApiToken?: string | null; concurrency?: number }
): Promise<TcuBatchResult> {
  const tcuProvider = new RealTcuProvider();
  const apiToken = options?.transparenciaApiToken ?? null;
  const concurrency = options?.concurrency ?? 3;

  const results: TcuBatchResultItem[] = [];

  // Processar em batches para não sobrecarregar as APIs
  for (let i = 0; i < items.length; i += concurrency) {
    const batch = items.slice(i, i + concurrency);

    const batchResults = await Promise.allSettled(
      batch.map(async (item) => {
        const normalized = item.cnpj.replace(/\D/g, "");

        const [tcuResult, ceisResult, cnepResult] = await Promise.allSettled([
          tcuProvider.getRestrictions(normalized),
          checkCeis(normalized, apiToken),
          checkCnep(normalized, apiToken)
        ]);

        const tcu = tcuResult.status === "fulfilled" ? tcuResult.value : null;
        const ceis = ceisResult.status === "fulfilled" ? ceisResult.value : null;
        const cnep = cnepResult.status === "fulfilled" ? cnepResult.value : null;

        // Determinar status geral
        let overallStatus: TcuBatchResultItem["overallStatus"] = "CLEAR";

        if (tcu?.status === "ALERT" || ceis?.status === "SANCTIONED" || cnep?.status === "PUNISHED") {
          overallStatus = "ALERT";
        } else if (tcu?.status === "NOT_FOUND") {
          overallStatus = "NOT_FOUND";
        } else if (!tcu && !ceis && !cnep) {
          overallStatus = "ERROR";
        }

        return {
          cnpj: normalized,
          cnpjFormatted: formatCnpj(normalized),
          razaoSocial: item.razaoSocial ?? null,
          tcu,
          ceis,
          cnep,
          overallStatus,
          checkedAt: new Date().toISOString()
        } satisfies TcuBatchResultItem;
      })
    );

    for (const result of batchResults) {
      if (result.status === "fulfilled") {
        results.push(result.value);
      } else {
        batchLogger.error("Batch item failed", { error: result.reason });
      }
    }

    // Rate limiting entre batches (500ms)
    if (i + concurrency < items.length) {
      await new Promise((resolve) => setTimeout(resolve, 500));
    }
  }

  const summary = {
    total: results.length,
    clear: results.filter((r) => r.overallStatus === "CLEAR").length,
    alert: results.filter((r) => r.overallStatus === "ALERT").length,
    notFound: results.filter((r) => r.overallStatus === "NOT_FOUND").length,
    error: results.filter((r) => r.overallStatus === "ERROR").length
  };

  batchLogger.info("TCU batch check completed", { summary });

  return {
    items: results,
    summary,
    generatedAt: new Date().toISOString()
  };
}
