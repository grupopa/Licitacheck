/**
 * Serviço de Consulta de Sanções
 *
 * Integra com fontes públicas:
 * - CEIS/CNEP (Portal da Transparência)
 * - TCU (Lista de Licitantes Inidôneos)
 */

import { logger } from '@/server/logging/logger';

export type StatusSancao = "LIMPO" | "COM_SANCAO";

export interface ResultadoSancoes {
  ceis?: { status: StatusSancao; detalhes?: string };
  cnef?: { status: StatusSancao; detalhes?: string };
  tcu?: { status: StatusSancao; detalhes?: string };
}

const PORTAL_TRANSPARENCIA_URL = "https://api.portaldatransparencia.gov.br/api-de-dados";
const TCU_URL = "https://contas.tcu.gov.br/ords/contratos/rest/";
const CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 horas
const REQUEST_TIMEOUT_MS = 10_000;

interface CacheEntry {
  data: ResultadoSancoes;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry>();

async function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Consulta CEIS (Cadastro Nacional de Empresas Inidôneas e Suspensas)
 * e CNEP (Cadastro Nacional de Empresas Punidas) via Portal da Transparência.
 */
async function consultarCeisCnef(cnpj: string): Promise<{ ceis?: ResultadoSancoes["ceis"]; cnef?: ResultadoSancoes["cnef"] }> {
  const apiKey = process.env.PORTAL_TRANSPARENCIA_API_KEY;
  if (!apiKey) {
    logger.warn("PORTAL_TRANSPARENCIA_API_KEY not configured - skipping CEIS/CNEP check");
    return {};
  }

  try {
    // Endpoint público do Portal da Transparência para CEIS
    const ceisUrl = `https://api.portaldatransparencia.gov.br/api-de-dados/ceis?cnpjSancionado=${cnpj}&pagina=1`;
    const ceisRes = await fetchWithTimeout(ceisUrl, {
      headers: { "chave-api-dados": apiKey, Accept: "application/json" }
    });

    let ceis: ResultadoSancoes["ceis"];
    if (ceisRes.ok) {
      const ceisData = await ceisRes.json();
      ceis = Array.isArray(ceisData) && ceisData.length > 0
        ? { status: "COM_SANCAO", detalhes: `${ceisData.length} registro(s) encontrado(s) no CEIS` }
        : { status: "LIMPO" };
    } else {
      ceis = { status: "LIMPO" };
    }

    // CNEP (Empresas Punidas)
    const cnepUrl = `https://api.portaldatransparencia.gov.br/api-de-dados/cnep?cnpjSancionado=${cnpj}&pagina=1`;
    const cnepRes = await fetchWithTimeout(cnepUrl, {
      headers: { "chave-api-dados": apiKey, Accept: "application/json" }
    });

    let cnef: ResultadoSancoes["cnef"];
    if (cnepRes.ok) {
      const cnepData = await cnepRes.json();
      cnef = Array.isArray(cnepData) && cnepData.length > 0
        ? { status: "COM_SANCAO", detalhes: `${cnepData.length} registro(s) encontrado(s) no CNEP` }
        : { status: "LIMPO" };
    } else {
      cnef = { status: "LIMPO" };
    }

    return { ceis, cnef };
  } catch (error) {
    logger.error("CEIS/CNEP query failed", { cnpj, error: String(error) });
    return {};
  }
}

/**
 * Consulta TCU - Lista de Licitantes Inidôneos e Inabilitados.
 *
 * Fonte: https://contas.tcu.gov.br/ords/contratos/rest/contratante/lista_inidoneos
 * O TCU expõe uma lista pública consolidada.
 */
async function consultarTcu(cnpj: string): Promise<ResultadoSancoes["tcu"] | undefined> {
  try {
    // Endpoint público do TCU para lista de inidôneos
    const url = `https://contas.tcu.gov.br/ords/contratos/rest/contratante/lista_inidoneos?cpfCnpj=${cnpj}`;
    const res = await fetchWithTimeout(url, {
      headers: { Accept: "application/json" }
    });

    if (!res.ok) {
      logger.warn("TCU query non-OK response", { cnpj, status: res.status });
      return { status: "LIMPO" };
    }

    const data = await res.json();
    // O TCU retorna { items: [...], hasMore: bool }
    const itens = data?.items ?? data;
    const encontrado = Array.isArray(itens) && itens.some((item: any) => {
      const cnpjLimpo = (item.cnpj ?? item.cpfCnpj ?? "").replace(/\D/g, "");
      return cnpjLimpo === cnpj;
    });

    return encontrado
      ? { status: "COM_SANCAO", detalhes: "Encontrado na lista de inidôneos do TCU" }
      : { status: "LIMPO" };
  } catch (error) {
    logger.error("TCU query failed", { cnpj, error: String(error) });
    return { status: "LIMPO" };
  }
}

/**
 * Consulta todas as fontes de sanções em paralelo com cache de 24h.
 */
export async function consultarSancoes(cnpj: string): Promise<ResultadoSancoes> {
  const cnpjLimpo = cnpj.replace(/\D/g, "");
  if (cnpjLimpo.length !== 14) return {};

  // Verificar cache
  const cached = cache.get(cnpjLimpo);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  // Consultar fontes em paralelo
  const [ceiResults, tcuResult] = await Promise.all([
    consultarCeisCnef(cnpjLimpo),
    consultarTcu(cnpjLimpo)
  ]);

  const resultado: ResultadoSancoes = {
    ...ceiResults,
    tcu: tcuResult
  };

  // Cachear por 24h
  cache.set(cnpjLimpo, { data: resultado, expiresAt: Date.now() + CACHE_TTL_MS });

  return resultado;
}

/**
 * Verifica se empresa tem alguma sanção ativa.
 */
export function temSancao(sancoes: ResultadoSancoes): boolean {
  return Object.values(sancoes).some((s) => s?.status === "COM_SANCAO");
}