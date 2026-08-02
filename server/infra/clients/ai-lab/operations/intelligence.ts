/**
 * operations/intelligence.ts
 *
 * Operações de inteligência de mercado via AI Lab.
 * Agrega dados de CGU Portal da Transparência, Compras.gov.br (SIASG),
 * TCU Painel de Preços, PNCP e CEIS/CNEP para dar uma visão completa de
 * órgãos compradores e concorrentes.
 */
import { aiLabRequest } from "../client";
import { aiLabConfig } from "../config";

function getServerApiKey(): string {
  const key = aiLabConfig.apiKey();
  if (!key) throw new Error("AI_LAB_API_KEY not configured");
  return key;
}

function cleanCnpj(cnpj: string): string {
  return cnpj.replace(/[^\d]/g, "");
}

// ─── Types ─────────────────────────────────────────────────────────────────

export interface CompetitorContract {
  fonte: "PNCP" | "SIASG" | "TRANSPARENCIA";
  orgao: string | null;
  objeto: string | null;
  valor: number | null;
  dataAssinatura: string | null;
  dataVigenciaFim: string | null;
  situacao: string | null;
  entregue: boolean | null;
}

export interface CompetitorProfile {
  cnpj: string;
  razaoSocial: string | null;
  nomeFantasia: string | null;
  situacaoCadastral: string | null;
  dataAbertura: string | null;
  capitalSocial: number | null;
  porte: string | null;
  cnaePrincipal: string | null;
  uf: string | null;
  municipio: string | null;
  totalContratos: number;
  valorTotalGanho: number;
  contratos: CompetitorContract[];
  contratosEntregues: number;
  contratosNaoEntregues: number;
  contratosEmAndamento: number;
  taxaEntrega: number;
  temSancoes: boolean;
  totalSancoes: number;
  detalheSancoes: {
    ceis: number;
    cnep: number;
    risco: "NENHUM" | "BAIXO" | "MEDIO" | "ALTO";
    score: number;
  };
  orgaosRecorrentes: { orgao: string; contratos: number; valorTotal: number }[];
  scoreConfiabilidade: number;
  nivelRisco: "BAIXO" | "MEDIO" | "ALTO";
  alertas: string[];
  pontosFortes: string[];
}

export interface OrgaoProfile {
  cnpj: string;
  anoAtual: number;
  gastosAnoAtual: number;
  gastosAnoAnterior: number;
  gastosDoisAnosAtras: number;
  totalContratos: number;
  valorMedioContrato: number;
  principaisCategorias: { funcao: string; valor: number }[];
}

export interface ReferencePricesOutput {
  termo: string;
  tcu: unknown[];
  siasg: unknown[];
}

// ─── Operations ──────────────────────────────────────────────────────────────

/**
 * Perfil competitivo completo de um CNPJ: o que ganhou, o que entregou,
 * o que ganhou mas não entregou, sanções/multas e score de confiabilidade.
 */
export async function getCompetitorProfile(
  cnpj: string
): Promise<CompetitorProfile> {
  const apiKey = getServerApiKey();
  const clean = cleanCnpj(cnpj);
  if (clean.length !== 14) {
    throw new Error("CNPJ inválido. Deve conter 14 dígitos.");
  }

  return aiLabRequest<CompetitorProfile>({
    method: "GET",
    path: `/api/v1/intelligence/competitor?cnpj=${clean}`,
    apiKey,
  });
}

/**
 * Perfil do órgão comprador: gastos de 3 anos e principais categorias.
 */
export async function getOrgaoProfile(cnpj: string): Promise<OrgaoProfile> {
  const apiKey = getServerApiKey();
  const clean = cleanCnpj(cnpj);

  return aiLabRequest<OrgaoProfile>({
    method: "GET",
    path: `/api/v1/intelligence/org?cnpj=${clean}`,
    apiKey,
  });
}

/**
 * Detalhe de gastos (despesas) de um órgão num ano específico.
 */
export async function getOrgaoGastos(
  cnpj: string,
  ano?: number
): Promise<unknown> {
  const apiKey = getServerApiKey();
  const clean = cleanCnpj(cnpj);
  const params = new URLSearchParams({ cnpj: clean });
  if (ano) params.set("ano", String(ano));

  return aiLabRequest<unknown>({
    method: "GET",
    path: `/api/v1/intelligence/org/gastos?${params.toString()}`,
    apiKey,
  });
}

/**
 * Contratos históricos firmados pelo órgão (SIASG).
 */
export async function getOrgaoContratos(
  cnpj: string,
  pagina = 1
): Promise<unknown> {
  const apiKey = getServerApiKey();
  const clean = cleanCnpj(cnpj);

  return aiLabRequest<unknown>({
    method: "GET",
    path: `/api/v1/intelligence/org/contratos?cnpj=${clean}&pagina=${pagina}`,
    apiKey,
  });
}

/**
 * Preços de referência combinados do TCU Painel de Preços + SIASG.
 */
export async function getReferencePrices(
  termo: string
): Promise<ReferencePricesOutput> {
  const apiKey = getServerApiKey();

  return aiLabRequest<ReferencePricesOutput>({
    method: "GET",
    path: `/api/v1/intelligence/precos?termo=${encodeURIComponent(termo)}`,
    apiKey,
  });
}
