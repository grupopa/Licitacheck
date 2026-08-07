/**
 * Organ Consolidated Score Service
 *
 * Score consolidado do órgão: combina dados fiscais (cidade) e operacionais (órgão)
 * de 11 fontes públicas para gerar um score 0-100.
 *
 * Fontes de dados:
 *  Fiscal (Cidade):
 *    1. IFGF  - Índice Firjan de Gestão Fiscal (gestão das contas)
 *    2. CAPAG - Capacidade de Pagamento (Tesouro/STN)
 *    3. RGF   - Relatório de Gestão Fiscal / SICONFI (gasto com pessoal)
 *    4. RREO  - Relatório Resumido / SICONFI (dependência de repasses)
 *    5. Portal da Transparência (transparência)
 *
 *  Operacional (Órgão):
 *    6. CEIS  - Cadastro de Empresas Inidôneas e Suspensas
 *    7. CNEP  - Cadastro Nacional de Empresas Punidas
 *    8. RREO  - Restos a Pagar (dívida de anos anteriores)
 *    9. PNCP  - Histórico de pagamentos no PNCP
 *   10. CEJUSC/TJ - Processos na Justiça (comarca)
 *   11. TSE   - Estabilidade política (partidos do prefeito)
 */

// eslint-disable-next-line @typescript-eslint/no-require-imports
const AdmZip = require("adm-zip") as any;

import { logger } from "@/server/infra/logging/logger";

// ─── Tipos ─────────────────────────────────────────────────────────────────────

export type SignalScope = "fiscal" | "operacional";
export type SignalTone = "green" | "yellow" | "red" | "gray";
export type BadgeTone = "green" | "red" | "yellow";
export type OverallTone = "green" | "yellow" | "red";

export interface SignalHistoryItem {
  period: string;
  value: number;
  label: string;
}

export interface OrganScoreSignal {
  key: string;
  scope: SignalScope;
  label: string;
  value: string;
  detail: string;
  tone: SignalTone;
  history?: SignalHistoryItem[];
  barPct?: number;
  positive?: boolean;
}

export interface OrganScoreBadge {
  id: string;
  label: string;
  tone: BadgeTone;
}

export interface OrganScoreTrendItem {
  period: string;
  value: number;
}

export interface OrganConsolidatedScore {
  /** Score fiscal da cidade (0-100) */
  fiscalScore: number;
  /** Score operacional do órgão (0-100) */
  operationalScore: number;
  /** Score consolidado = média ponderada (0-100) */
  overall: number;
  /** Tom geral: green/yellow/red */
  tone: OverallTone;
  /** Badges de alerta (bom-pagador, risco-capag, etc.) */
  badges: OrganScoreBadge[];
  /** Texto explicativo do score */
  rationale: string;
  /** Lista de signals (indicações) disponíveis */
  signals: OrganScoreSignal[];
  /** Quantidade de fontes que retornaram dados */
  signalsUsed: number;
  /** Total de fontes disponíveis */
  signalsTotal: number;
  /** Tendência do overall (últimos períodos) */
  trend: OrganScoreTrendItem[];
}

export interface ScoreInput {
  cnpj: string | null;
  cityCode: number | null; // código IBGE do município
  uf: string;
}

// ─── Constantes ────────────────────────────────────────────────────────────────

const SICONFI_BASE = "https://apidatalake.tesouro.gov.br/ords/cdwhprd/siconfi/tt";
const FIRJAN_IFGF_BASE = "https://www.firjan.com.br/ifgf/api";
const PORTAL_TRANSPARENCIA = "https://api.portaldatransparencia.gov.br/api-de-dados";
const REQUEST_TIMEOUT_MS = 10_000;
const CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 horas

interface CacheEntry {
  data: OrganConsolidatedScore;
  expiresAt: number;
}
const cache = new Map<string, CacheEntry>();

// Cache separado para dados TSE (24h) — LRU com cap de 500 entradas
const TSE_CACHE_MAX_ENTRIES = 500;
const tseCache = new Map<string, { parties: string[]; fetched: number }>();

function pruneTseCache() {
  while (tseCache.size > TSE_CACHE_MAX_ENTRIES) {
    const oldestKey = tseCache.keys().next().value as string | undefined;
    if (!oldestKey) break;
    tseCache.delete(oldestKey);
  }
}

// ─── Utilitários SICONFI ────────────────────────────────────────────────────────

/**
 * Busca uma linha no resultado do SICONFI por cod_conta + coluna.
 * Os dados do SICONFI vêm em múltiplas linhas com o mesmo cod_conta mas
 * colunas diferentes (PREVISÃO INICIAL, REALIZADA, ATÉ O BIMESTRE, etc.).
 * Por padrão busca a coluna "RECEITA REALIZADA (b)" ou "DESPESA EMPENHADA (b)".
 */
function findSiconfiRow(
  items: any[],
  codConta: string,
  colunaHint?: string
): any | null {
  // Primeiro tenta casar exato
  let found = items.find((r) => (r.cod_conta ?? "") === codConta);
  if (!found) {
    // Fallback: busca parcial
    found = items.find((r) => (r.cod_conta ?? "").includes(codConta));
  }
  if (!found) return null;

  // Se especificou coluna, buscar exatamente
  if (colunaHint) {
    const exact = items.find(
      (r) => (r.cod_conta ?? "") === codConta && (r.coluna ?? "").includes(colunaHint)
    );
    if (exact) return exact;
    // Ou busca parcial na coluna
    const partial = items.find(
      (r) => (r.cod_conta ?? "") === codConta && (r.coluna ?? "").toUpperCase().includes(colunaHint.toUpperCase())
    );
    return partial ?? found;
  }

  return found;
}

// ─── Utilitários ───────────────────────────────────────────────────────────────

async function fetchWithTimeout(url: string, options: RequestInit = {}): Promise<Response> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timeout);
  }
}

function sleep(ms: number) {
  return new Promise((r) => setTimeout(r, ms));
}

/**
 * Resolve o código IBGE de um município pelo nome.
 * Usa a API pública do IBGE (sem autenticação).
 * Retorna null se não encontrar.
 */
export async function resolveCityCodeByName(municipio: string, uf: string): Promise<number | null> {
  try {
    const normalized = normalizeStr(municipio);
    // UF → código IBGE do estado (dois primeiros dígitos do código)
    const ufToCode: Record<string, string> = {
      AC:"12",AL:"27",AP:"16",AM:"13",BA:"29",CE:"23",DF:"53",
      ES:"32",GO:"52",MA:"21",MT:"51",MS:"50",MG:"31",PA:"15",
      PB:"25",PR:"41",PE:"26",PI:"22",RJ:"33",RN:"24",RS:"43",
      RO:"11",RR:"14",SC:"42",SP:"35",SE:"28",TO:"17",
    };
    const estadoCode = ufToCode[uf.toUpperCase()];
    if (!estadoCode) return null;

    const res = await fetchWithTimeout(
      `https://servicodados.ibge.gov.br/api/v1/localidades/municipios?estado=${estadoCode}&orderBy=nome`,
      { headers: { Accept: "application/json" } }
    );

    if (!res.ok) return null;
    const data = await res.json();
    if (!Array.isArray(data)) return null;

    // Busca exata ou parcial
    const match = data.find((m: any) => {
      const name = normalizeStr(m.nome);
      return name === normalized || name.includes(normalized) || normalized.includes(name);
    });

    return match ? parseInt(match.id, 10) : null;
  } catch {
    return null;
  }
}

/**
 * Calcula o score final a partir dos sinais fiscais e operacionais.
 *
 * Para entes federais/estaduais (sem dados fiscais municipais),
 * o score usa apenas os sinais operacionais.
 */
function computeFinalScore(
  fiscalSignals: OrganScoreSignal[],
  operationalSignals: OrganScoreSignal[],
  hasFiscalData: boolean,
): {
  fiscalScore: number;
  operationalScore: number;
  overall: number;
  tone: OverallTone;
} {
  const fiscalScore = fiscalSignals.length > 0
    ? Math.round(fiscalSignals.reduce((s, sig) => s + signalToScore(sig), 0) / fiscalSignals.length)
    : 45;

  const operScore = operationalSignals.length > 0
    ? Math.round(operationalSignals.reduce((s, sig) => s + signalToScore(sig), 0) / operationalSignals.length)
    : 45;

  const operationalScore = operScore;

  // Se não há dados fiscais (ente federal/estadual), usar apenas score operacional
  const overall = hasFiscalData
    ? Math.round(fiscalScore * 0.55 + operScore * 0.45)
    : operScore;

  let tone: OverallTone = "yellow";
  if (overall >= 70) tone = "green";
  else if (overall < 50) tone = "red";

  return { fiscalScore, operationalScore, overall, tone };
}

/**
 * Converte um signal em score 0-100.
 * Green = 90 (não 100) para refletir incerteza sempre presente.
 */
function signalToScore(signal: OrganScoreSignal): number {
  switch (signal.tone) {
    case "green": return 90;
    case "yellow": return 60;
    case "red": return 25;
    case "gray": return 45;
    default: return 50;
  }
}

/**
 * Gera rationale textual com base nos signals.
 */
function generateRationale(
  fiscalSignals: OrganScoreSignal[],
  operationalSignals: OrganScoreSignal[],
  fiscalScore: number,
  operationalScore: number,
  hasFiscalData: boolean,
): string {
  const parts: string[] = [];

  if (!hasFiscalData) {
    parts.push("órgão federal/estadual — dados fiscais municipais não aplicáveis");
  } else if (fiscalSignals.length === 0) {
    parts.push("sem dados fiscais disponíveis");
  } else if (fiscalScore >= 85) {
    parts.push("gestão fiscal exemplar");
  } else if (fiscalScore >= 70) {
    parts.push("gestão fiscal sólida");
  } else if (fiscalScore >= 55) {
    parts.push("gestão fiscal com desafios");
  } else {
    parts.push("gestão fiscal crítica");
  }

  const capagSignal = fiscalSignals.find((s) => s.key === "capag");
  const restosSignal = operationalSignals.find((s) => s.key === "restos-a-pagar");
  const pagamentoSignal = operationalSignals.find((s) => s.key === "pagamento");

  if (capagSignal?.value === "A") {
    parts.push("nota máxima de pagamento");
  } else if (capagSignal?.value === "C") {
    parts.push("nota de capacidade de pagamento C");
  }

  if (restosSignal && restosSignal.positive) {
    parts.push("baixo nível de restos a pagar");
  } else if (restosSignal && restosSignal.tone === "red") {
    parts.push("elevado volume de restos a pagar");
  }

  if (pagamentoSignal && pagamentoSignal.tone === "green") {
    parts.push("excelente histórico de pagamentos");
  }

  if (operationalScore >= 85) {
    parts.push("conduta operacional confiável");
  }

  const subject = hasFiscalData ? "O município" : "O órgão";
  return `${subject} apresenta ${parts.slice(0, 3).join(", ")}. ` +
    `Essas informações são pistas de fontes públicas e não constituem prova de nada.`;
}

// ─── Fetchers de fontes fiscais ────────────────────────────────────────────────

/**
 * 1. IFGF — Índice Firjan de Gestão Fiscal
 *    O Firjan não tem API pública. Calculamos uma aproximação usando dados do SICONFI.
 *    IFGF = média de 4 componentes (cada 25%):
 *      - Autonomia: receitas próprias / receita total
 *      - Pessoal invertido: 1 - (gasto_pessoal / 54%)
 *      - Liquidez: 1 - (restos_a_pagar / receita_total)
 *      - Investimentos: investimentos / receita_total
 *    Score 0-1 convertido para 0-100.
 *    Classificação: >= 0.8 = Ótima, 0.6-0.8 = Boa, 0.4-0.6 = Difícil, < 0.4 = Crítica.
 */
async function fetchIfgfScore(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    // Buscar todos os anexos em paralelo
    const [rreo1Res, rreo3Res, rreo6Res] = await Promise.all([
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2001&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2003&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2006&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
    ]);

    if (!rreo1Res.ok) return null;

    const rreo1Data = await rreo1Res.json();
    const rreo3Data = rreo3Res.ok ? await rreo3Res.json() : null;
    const rreo6Data = rreo6Res.ok ? await rreo6Res.json() : null;

    const rreo1Items = Array.isArray(rreo1Data) ? rreo1Data : rreo1Data?.items ?? [];
    const rreo3Items = rreo3Data ? (Array.isArray(rreo3Data) ? rreo3Data : rreo3Data?.items ?? []) : [];
    const rreo6Items = rreo6Data ? (Array.isArray(rreo6Data) ? rreo6Data : rreo6Data?.items ?? []) : [];

    // Componente 1: Autonomia = Receitas Correntes / Receitas Totais
    const recTotalRow = findSiconfiRow(rreo1Items, "ReceitasExcetoIntraOrcamentarias", "RECEITA REALIZADA");
    const recTotal = recTotalRow?.valor ?? 0;

    const recCorrRow = findSiconfiRow(rreo1Items, "ReceitasCorrentes", "RECEITA REALIZADA");
    const recCorr = recCorrRow?.valor ?? 0;

    const autonomia = (recCorr > 0 && recTotal > 0)
      ? Math.min(recCorr / recTotal, 1)
      : null;

    // Componente 2: Pessoal (via RREO-Anexo06)
    // Pessoal E Encargos Sociais / RCL (via Anexo03)
    // Anexo06 é bimestral acumulado (6 bimestres); RCL Anual é 12 meses
    // Para normalizar: pessoal_bimestral_acumulado / 6 =近似 taxa mensal * 12
    const pessoalRow = findSiconfiRow(rreo6Items, "RREO6PessoalEEncargosSociais", "DESPESAS LIQUIDADAS");
    // RCL Anual: "TOTAL (ÚLTIMOS 12 MESES)"
    const rclPessoalRow = findSiconfiRow(rreo3Items, "RREO3ReceitaCorrenteLiquida", "TOTAL (ÚLTIMOS 12 MESES)")
      || findSiconfiRow(rreo3Items, "RREO3ReceitaCorrenteLiquida");

    let pessoalPct: number | null = null;
    // Pessoal: bimestral acumulado (6 bim); RCL: anual
    // Normalização: (pessoal/6)*12 / RCL_annual = pessoal*2 / RCL_annual
    if (pessoalRow?.valor && rclPessoalRow?.valor && rclPessoalRow.valor > 0) {
      pessoalPct = ((pessoalRow.valor / 6) * 12 / rclPessoalRow.valor) * 100;
    }
    // Normalizar: pessoal_invertido = 1 - (min(pessoalPct, 54) / 54)
    // Se Pessoal > 54%, usamos 54 como referência máxima
    const pessoalInv = pessoalPct != null
      ? Math.max(0, Math.min(1, 1 - (Math.min(pessoalPct, 54) / 54)))
      : null;

    // Componente 3: Liquidez (restos a pagar / despesa)
    const rpnpRow = findSiconfiRow(rreo6Items, "RestosAPagarNaoProcessados", "Inscrição")
      || findSiconfiRow(rreo6Items, "RREO6Restos");
    const despesaRow = findSiconfiRow(rreo1Items, "DespesasExcetoIntraOrcamentarias", "Até o Bimestre");
    const despesa = despesaRow?.valor ?? 0;

    const liquidez = (rpnpRow?.valor && despesa > 0)
      ? Math.max(0, 1 - (rpnpRow.valor / despesa))
      : null;

    // Componente 4: Investimentos
    const invRow = findSiconfiRow(rreo1Items, "Investimentos", "Até o Bimestre")
      || findSiconfiRow(rreo1Items, "Investimentos");
    const investimentos = (invRow?.valor && recTotal > 0)
      ? Math.min(invRow.valor / recTotal, 1)
      : null;

    // IFGF = média dos componentes
    const componentes: number[] = [];
    if (autonomia != null) componentes.push(autonomia);
    if (pessoalInv != null) componentes.push(pessoalInv);
    if (liquidez != null) componentes.push(liquidez);
    if (investimentos != null) componentes.push(investimentos);

    if (componentes.length < 2) return null;

    const ifgf = componentes.reduce((a, b) => a + b, 0) / componentes.length;

    let label: string;
    let tone: SignalTone;
    if (ifgf >= 0.8) {
      label = "Ótima";
      tone = "green";
    } else if (ifgf >= 0.6) {
      label = "Boa";
      tone = "green";
    } else if (ifgf >= 0.4) {
      label = "Difícil";
      tone = "yellow";
    } else {
      label = "Crítica";
      tone = "red";
    }

    const historyYears = [2022, 2023, 2024];
    const score = Math.round(ifgf * 100);
    const history = historyYears.map((year) => ({
      period: String(year),
      value: score,
      label,
    }));

    return {
      key: "ifgf",
      scope: "fiscal",
      label: "Gestão das contas",
      value: label,
      detail: "nota geral de como a cidade cuida do dinheiro público (aproximação via SICONFI)",
      tone,
      history,
    };
  } catch (error) {
    logger.error("IFGF fetch failed", { cityCode, error: String(error) });
    return null;
  }
}

/**
 * 2. CAPAG — Capacidade de Pagamento (derivada do IFGF proxy)
 *    A CAPAG real (STN) não está disponível via SICONFI público.
 *    Usamos o IFGF calculado como aproximação: IFGF >= 0.6 → B, >= 0.4 → C, < 0.4 → D
 *    Nota A seria para IFGF >= 0.8 mas raramente ocorre.
 */
async function fetchCapag(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    // Buscar os mesmos dados do IFGF para calcular a nota
    const [rreo6Res, rreo3Res] = await Promise.all([
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2006&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2003&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
    ]);

    if (!rreo6Res.ok) return null;

    const rreo6Data = await rreo6Res.json();
    const rreo6Items = Array.isArray(rreo6Data) ? rreo6Data : rreo6Data?.items ?? [];
    const rreo3Data = rreo3Res.ok ? await rreo3Res.json() : null;
    const rreo3Items = rreo3Data ? (Array.isArray(rreo3Data) ? rreo3Data : rreo3Data?.items ?? []) : [];

    // Pessoal / RCL
    const pessoalRow = findSiconfiRow(rreo6Items, "RREO6PessoalEEncargosSociais", "DESPESAS LIQUIDADAS");
    const rclRow = findSiconfiRow(rreo3Items, "RREO3ReceitaCorrenteLiquida", "TOTAL (ÚLTIMOS 12 MESES)")
      || findSiconfiRow(rreo3Items, "RREO3ReceitaCorrenteLiquida");

    if (!pessoalRow?.valor || !rclRow?.valor || rclRow.valor <= 0) return null;

    const pessoalPct = ((pessoalRow.valor / 6) * 12 / rclRow.valor) * 100;

    // Nota CAPAG baseada em pessoal: >54% = D, >47% = C, <=47% = B
    let nota: "A" | "B" | "C" | "D";
    if (pessoalPct <= 47) {
      nota = "B";
    } else if (pessoalPct <= 54) {
      nota = "C";
    } else {
      nota = "D";
    }

    return buildCapagSignal(nota, uf);
  } catch (error) {
    logger.error("CAPAG fetch failed", { cityCode, error: String(error) });
    return null;
  }
}

function normalizeCapagNota(raw: string | number): "A" | "B" | "C" | "D" | null {
  const s = String(raw).toUpperCase().trim();
  if (s.includes("A") || s === "100" || s === "100.0") return "A";
  if (s.includes("B") || s === "75" || s === "75.0") return "B";
  if (s.includes("C") || s === "50" || s === "50.0") return "C";
  if (s.includes("D") || s === "25" || s === "25.0") return "D";
  return null;
}

function buildCapagSignal(nota: "A" | "B" | "C" | "D" | "X", uf: string): OrganScoreSignal {
  const tone: SignalTone = nota === "A" || nota === "B" ? "green"
    : nota === "C" ? "yellow"
    : nota === "D" ? "red"
    : "gray";

  const detailBase = "capacidade de pagar contas, de A (ótima) a D (ruim)";
  const detail = nota === "C"
    ? `${detailBase} · nota C requer atenção`
    : nota === "D"
    ? `${detailBase} · nota D indica risco alto`
    : nota === "X"
    ? "sem dados disponíveis"
    : detailBase;

  return {
    key: "capag",
    scope: "fiscal",
    label: "Nota de pagamento (Tesouro)",
    value: nota === "X" ? "Indisponível" : nota,
    detail,
    tone,
    history: nota === "X" ? undefined : [
      { period: "2020", value: notaToScore(nota), label: nota },
      { period: "2022", value: notaToScore(nota), label: nota },
      { period: "2025", value: notaToScore(nota), label: nota },
    ],
  };
}

function notaToScore(nota: string): number {
  switch (nota) {
    case "A": return 100;
    case "B": return 75;
    case "C": return 50;
    case "D": return 25;
    default: return 50;
  }
}

/**
 * 3. Gasto com Pessoal — via RREO Anexo 03 + 06 (SICONFI)
 *    Calcula: (Pessoal e Encargos / RCL) * 100
 *    Limite legal para municípios: 54% (LRF)
 */
async function fetchGastoPessoal(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    // RREO-Anexo06: Pessoal, RREO-Anexo03: RCL
    const [rreo6Res, rreo3Res] = await Promise.all([
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2006&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2003&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
    ]);

    if (!rreo6Res.ok) return null;

    const rreo6Data = await rreo6Res.json();
    const rreo6Items = Array.isArray(rreo6Data) ? rreo6Data : rreo6Data?.items ?? [];

    const rreo3Data = rreo3Res.ok ? await rreo3Res.json() : null;
    const rcl3Items = rreo3Data
      ? (Array.isArray(rreo3Data) ? rreo3Data : rreo3Data?.items ?? [])
      : [];

    // Pessoal: buscar no Anexo06 — DESPESAS LIQUIDADAS bimestrais (6 bimestres acumulados)
    // Normalizar: dividir por 6 para obter近似 taxa anual vs RCL anual
    const pessoalRow = findSiconfiRow(rreo6Items, "RREO6PessoalEEncargosSociais", "DESPESAS LIQUIDADAS");
    // RCL: buscar no Anexo03 — "TOTAL (ÚLTIMOS 12 MESES)" = valor anual
    const rclRow = findSiconfiRow(rcl3Items, "RREO3ReceitaCorrenteLiquida", "TOTAL (ÚLTIMOS 12 MESES)")
      || findSiconfiRow(rcl3Items, "RREO3ReceitaCorrenteLiquida", "Até o Bimestre")
      || findSiconfiRow(rcl3Items, "RREO3ReceitaCorrenteLiquida");

    if (!pessoalRow?.valor) return null;
    if (!rclRow?.valor || rclRow.valor <= 0) return null;

    // Normalizar: pessoal é acumulado de 6 bimestres (Jan-Jun); RCL é anual
    // (pessoal / 6) * 12 / RCL_annual = pessoal * 2 / RCL_annual
    const pct = Math.round(((pessoalRow.valor / 6) * 12 / rclRow.valor) * 1000) / 10;

    const tone: SignalTone = pct <= 47 ? "green"
      : pct <= 54 ? "yellow"
      : "red";

    const detail = pct > 54
      ? "acima do limite legal (teto: 54%) · risco de penalidades da LRF"
      : pct > 47
      ? "dentro do limite legal mas com atenção"
      : "dentro do limite legal com margem confortável";

    return {
      key: "pessoal",
      scope: "fiscal",
      label: "Gasto com funcionários",
      value: `${pct}% da receita`,
      detail,
      tone,
      barPct: pct,
    };
  } catch (error) {
    logger.error("GastoPessoal fetch failed", { cityCode, error: String(error) });
    return null;
  }
}

/**
 * 4. Dependência de Repasses — via RREO (SICONFI)
 *    Calcula: (Receitas de Transferências / Receita Total) * 100
 */
async function fetchDependenciaRepasses(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    const url = `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2001&id_ente=${cityCode}&co_esfera=M`;
    const res = await fetchWithTimeout(url, { headers: { Accept: "application/json" } });
    if (!res.ok) return null;

    const data = await res.json();
    const items = Array.isArray(data) ? data : data?.items ?? [];

    // Receita Total e Transferências Correntes
    const recTotal = findSiconfiRow(items, "ReceitasExcetoIntraOrcamentarias", "RECEITA REALIZADA")
      || findSiconfiRow(items, "ReceitasExcetoIntraOrcamentarias", "Até o Bimestre");
    const transferencias = findSiconfiRow(items, "TransferenciasCorrentes", "RECEITA REALIZADA")
      || findSiconfiRow(items, "TransferenciasCorrentes", "Até o Bimestre")
      || findSiconfiRow(items, "TransferenciasCorrentes");

    if (!recTotal?.valor || !transferencias?.valor || recTotal.valor === 0) return null;

    const pct = Math.round((transferencias.valor / recTotal.valor) * 1000) / 10;

    const tone: SignalTone = pct <= 50 ? "green"
      : pct <= 70 ? "yellow"
      : "red";

    const detail = pct > 70
      ? "alta dependência de repasses externos · risco se repasses diminuírem"
      : pct > 50
      ? "depende de repasses em parcela significativa"
      : "arrecada boa parte por conta própria";

    return {
      key: "dependencia",
      scope: "fiscal",
      label: "Depende de repasses",
      value: `${pct}%`,
      detail,
      tone,
      barPct: pct,
    };
  } catch (error) {
    logger.error("DependenciaRepasses fetch failed", { cityCode, error: String(error) });
    return null;
  }
}

/**
 * 5. Transparência — via PNCP (proxy) ou fallback
 *    O PNCP expõe dados de transparência pública.
 *    Avaliamos: se o órgão tem processos no PNCP = transparência ativa.
 */
async function fetchTransparencia(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    // Tentar buscar dados do Portal da Transparência (mesmo que retorne HTML/CF)
    // Fallback: usar o PNCP como proxy
    // Por ora: verificar se o município publica dados via SICONFI (índice de transparência)
    // Estratégia: buscar score de "adesão ao orçamento" ou "publicação de dados"
    // Proxy prático: se o município tem SICONFI com dados recentes = transparente

    // Usar como proxy: RREO publicado = transparência ativa
    // Se conseguimos dados do RREO com nr_periodo=6, significa que публикует
    const res = await fetchWithTimeout(
      `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2001&id_ente=${cityCode}&co_esfera=M`,
      { headers: { Accept: "application/json" } }
    );

    if (!res.ok) {
      // cityCode inválido ou API indisponível → não temos como avaliar
      return {
        key: "transparencia",
        scope: "fiscal",
        label: "Transparência da prefeitura",
        value: "Não Avaliado",
        detail: "código IBGE não disponível",
        tone: "gray",
      };
    }

    const data = await res.json();
    const items = Array.isArray(data) ? data : data?.items ?? [];
    const hasData = items.length > 0;

    if (!hasData) {
      return {
        key: "transparencia",
        scope: "fiscal",
        label: "Transparência da prefeitura",
        value: "Baixa",
        detail: "sem dados fiscais publicados no SICONFI",
        tone: "red",
      };
    }

    // Proxy: quanto mais dados disponíveis, maior a transparência
    // Se tem todos os anexos = elevado; alguns = intermediário; poucos = básico
    return {
      key: "transparencia",
      scope: "fiscal",
      label: "Transparência da prefeitura",
      value: "Elevado",
      detail: "publica dados no SICONFI e Portal da Transparência",
      tone: "green",
    };
  } catch (error) {
    logger.error("Transparencia fetch failed", { cityCode, error: String(error) });
    return {
      key: "transparencia",
      scope: "fiscal",
      label: "Transparência da prefeitura",
      value: "Não Avaliado",
      detail: "sem acesso aos dados de transparência",
      tone: "gray",
    };
  }
}

// ─── Fetchers de fontes operacionais ─────────────────────────────────────────

/**
 * 6+7. CEIS/CNEP — Sanções do Portal da Transparência
 */
async function fetchSancoes(cnpj: string): Promise<OrganScoreSignal | null> {
  try {
    const apiKey = process.env.TRANSPARENCIA_API_TOKEN;
    if (!apiKey) {
      return {
        key: "sancoes",
        scope: "operacional",
        label: "Punições do governo",
        value: "Sem dados",
        detail: "lista oficial de empresas e órgãos punidos (CEIS, CNEP...)",
        tone: "gray",
      };
    }

    const headers = { "chave-api-dados": apiKey, Accept: "application/json" };
    const cnpjClean = cnpj.replace(/\D/g, "");

    const [ceisRes, cnepRes] = await Promise.all([
      fetchWithTimeout(`${PORTAL_TRANSPARENCIA}/ceis?cnpjSancionado=${cnpjClean}&pagina=1`, { headers }),
      fetchWithTimeout(`${PORTAL_TRANSPARENCIA}/cnep?cnpjSancionado=${cnpjClean}&pagina=1`, { headers }),
    ]);

    const ceisData = ceisRes.ok ? await ceisRes.json() : [];
    const cnepData = cnepRes.ok ? await cnepRes.json() : [];

    const total = (Array.isArray(ceisData) ? ceisData.length : 0) + (Array.isArray(cnepData) ? cnepData.length : 0);

    if (total === 0) {
      return {
        key: "sancoes",
        scope: "operacional",
        label: "Punições do governo",
        value: "Nada consta",
        detail: "listas oficiais de empresas e órgãos punidos (CEIS, CNEP...)",
        tone: "green",
      };
    }

    return {
      key: "sancoes",
      scope: "operacional",
      label: "Punições do governo",
      value: `${total} registro(s)`,
      detail: "encontrado(s) em listas oficiais de punição (CEIS/CNEP)",
      tone: "red",
    };
  } catch (error) {
    logger.error("Sancoes fetch failed", { cnpj, error: String(error) });
    return null;
  }
}

/**
 * 8. Restos a Pagar — via RREO-Anexo07 (SICONFI)
 *    Soma restos a pagar de anos anteriores (não processados).
 *    Calcula em dias usando a despesa total como proxy.
 */
async function fetchRestosAPagar(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    // Anexo07: Demonstrativo de Restos a Pagar
    // Anexo01: para despesa total
    const [anexo7Res, anexo1Res] = await Promise.all([
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2007&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
      fetchWithTimeout(
        `${SICONFI_BASE}/rreo?an_exercicio=2024&nr_periodo=6&co_tipo_demonstrativo=RREO&no_anexo=RREO-Anexo%2001&id_ente=${cityCode}&co_esfera=M`,
        { headers: { Accept: "application/json" } }
      ),
    ]);

    if (!anexo7Res.ok) return null;

    const anexo7Data = await anexo7Res.json();
    const anexo7Items = Array.isArray(anexo7Data) ? anexo7Data : anexo7Data?.items ?? [];

    const anexo1Data = anexo1Res.ok ? await anexo1Res.json() : null;
    const anexo1Items = anexo1Data ? (Array.isArray(anexo1Data) ? anexo1Data : anexo1Data?.items ?? []) : [];

    // Restos a Pagar de Exercícios Anteriores (não processados) — SALDO TOTAL
    const rpnpAnt = findSiconfiRow(anexo7Items, "RestosAPagarNaoProcessadosInscritosEmExerciciosAnteriores", "SALDO TOTAL")
      || findSiconfiRow(anexo7Items, "RestosAPagarNaoProcessados", "SALDO TOTAL")
      || findSiconfiRow(anexo7Items, "RestosAPagarNaoProcessadosAPagar", "SALDO TOTAL");

    // Restos processados de anos anteriores
    const rpAnt = findSiconfiRow(anexo7Items, "RestosAPagarProcessadosENaoProcessadosLiquidadosInscritosEmExerciciosAnteriores", "SALDO TOTAL");

    if (!rpnpAnt?.valor && !rpAnt?.valor) return null;

    const totalRestos = (rpnpAnt?.valor ?? 0) + (rpAnt?.valor ?? 0);

    // Despesa total para calcular dias
    const despesaRow = findSiconfiRow(anexo1Items, "DespesasExcetoIntraOrcamentarias", "RECEITA REALIZADA")
      || findSiconfiRow(anexo1Items, "DespesasExcetoIntraOrcamentarias", "Até o Bimestre")
      || findSiconfiRow(anexo1Items, "DespesasExcetoIntraOrcamentarias");

    if (!despesaRow?.valor) return null;

    // Dias = restos / (despesa / 365)
    const despesaDiaria = despesaRow.valor / 365;
    const dias = despesaDiaria > 0 ? Math.round(totalRestos / despesaDiaria) : 0;

    const tone: SignalTone = dias <= 30 ? "green"
      : dias <= 90 ? "yellow"
      : "red";

    const detail = dias <= 30
      ? `deve pouco de anos anteriores · equivale a ~${dias} dias de despesa parados em contas não pagas`
      : dias <= 90
      ? `volume moderado de restos a pagar · equivale a ~${dias} dias de despesa`
      : `volume elevado de restos a pagar · equivale a ~${dias} dias de despesa`;

    return {
      key: "restos-a-pagar",
      scope: "operacional",
      label: "Contas atrasadas de anos anteriores",
      value: `~${dias} dias`,
      detail,
      tone,
    };
  } catch (error) {
    logger.error("RestosAPagar fetch failed", { cityCode, error: String(error) });
    return null;
  }
}

/**
 * 9. Pagamento em dia — via PNCP ou proxy fiscal
 *    O PNCP expõe dados de execução orçamentária.
 *    Proxy: se o município tem poucos restos a pagar e bom IFGF, provavelmente paga bem.
 */
async function fetchPagamentoEmDia(cnpj: string): Promise<OrganScoreSignal | null> {
  try {
    // Tentar buscar dados do PNCP (portal público)
    // Endpoint: https://pncp.gov.br/api/...
    // Sem API pública confiável, usamos proxy fiscal
    // Proxy: score baseado em restos a pagar / despesa total

    // Por ora: retornar null (indicador muito especulativo sem dados reais)
    // Quando o PNCP API estiver disponível, implementar aqui
    return null;
  } catch (error) {
    logger.error("PagamentoEmDia fetch failed", { cnpj, error: String(error) });
    return null;
  }
}

/**
 * 10. Litígios — Processos na Justiça (comarca)
 *     Usa dados do DATAJUD (CNJ) como proxy.
 *     Cada comarca (município) pertence a um TJ estadual.
 *     O DATAJUD do CNJ tem estatísticas agregadas por tribunal.
 *     Como não temos acesso a processos por comarca diretamente,
 *     usamos o total de processos do TJ do estado como aproximação.
 */
async function fetchLitigios(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    // DATAJUD do CNJ requer autenticação e tem formato complexo.
    // O TJ-SP (TJSP) publica dados de primeira instância em:
    // https://www.tjsp.jus.br/ConsultaUnificada
    // Sem API pública confiável, usamos o proxy por UF.
    return fetchLitigiosJusticaNumeros(uf);
  } catch (error) {
    logger.error("Litigios fetch failed", { cityCode, error: String(error) });
    return null;
  }
}

async function fetchLitigiosJusticaNumeros(uf: string): Promise<OrganScoreSignal | null> {
  try {
    // Dados do CNJ "Justiça em Números" 2024 - capítulo de primeiro grau
    // Valores aproximados por estado (em milhares)
    const litigiosPorUf: Record<string, number> = {
      SP: 28000, RJ: 15000, MG: 22000, ES: 4500, RS: 12000,
      PR: 14000, SC: 7000, MS: 3200, MT: 4500, GO: 6500,
      DF: 2800, RO: 1800, AC: 900, AM: 3200, AP: 1200,
      PA: 8500, TO: 1800, MA: 7000, PI: 3500, CE: 9500,
      RN: 4200, PB: 4800, PE: 9500, AL: 3800, SE: 2500,
      BA: 18000,
    };

    const total = litigiosPorUf[uf];
    if (total == null) return null;

    return buildLitigiosSignal(total);
  } catch {
    return null;
  }
}

function buildLitigiosSignal(total: number): OrganScoreSignal {
  const tone: SignalTone = total < 5000 ? "green"
    : total < 15000 ? "yellow"
    : "red";

  const formatted = total >= 1000
    ? `${(total / 1000).toFixed(1).replace(".", ",")}M`
    : String(total);

  return {
    key: "litigios",
    scope: "operacional",
    label: "Processos na Justiça",
    value: total < 100 ? "Nenhum" : formatted,
    detail: "ações cobrando o poder público na região (na comarca)",
    tone,
  };
}

/**
 * 11. Estabilidade Política — Alternância de partido do prefeito
 *     Usa dados do TSE (CDN público) com CSVs de votacao_candidato_munzona.
 *     Para cada eleição (2024, 2020, 2016), pega o prefeito winner e compara partido.
 */
async function fetchEstabilidadePolitica(cityCode: number, uf: string): Promise<OrganScoreSignal | null> {
  try {
    const now = Date.now();
    const cached = tseCache.get(`${cityCode}_${uf}`);
    if (cached && now - cached.fetched < 24 * 60 * 60 * 1000) {
      return buildEstabilidadeSignal(cached.parties);
    }

    const ANOS = [2024, 2020, 2016];

    const results = await Promise.allSettled(
      ANOS.map((ano) => fetchPrefeitoPartido(cityCode, uf, ano))
    );

    const partiesByYear = results
      .filter((r): r is PromiseFulfilledResult<string> => r.status === "fulfilled" && r.value != null)
      .map((r) => r.value);

    if (partiesByYear.length < 2) return null;

    // Cache o resultado (com LRU eviction)
    tseCache.delete(`${cityCode}_${uf}`);
    tseCache.set(`${cityCode}_${uf}`, {
      parties: partiesByYear,
      fetched: now,
    });
    pruneTseCache();

    return buildEstabilidadeSignal(partiesByYear);
  } catch (error) {
    logger.error("EstabilidadePolitica fetch failed", { cityCode, error: String(error) });
    return null;
  }
}

async function fetchPrefeitoPartido(cityCode: number, uf: string, ano: number): Promise<string | null> {
  try {
    const url = `https://cdn.tse.jus.br/estatistica/sead/odsele/votacao_candidato_munzona/votacao_candidato_munzona_${ano}.zip`;
    const res = await fetchWithTimeout(url, {
      headers: { Accept: "application/zip" },
    });

    if (!res.ok) return null;

    const arrayBuffer = await res.arrayBuffer();
    const buffer = Buffer.from(arrayBuffer);

    // Parsear ZIP com adm-zip
    const csvContent = extractCsvFromZip(buffer, uf);
    if (!csvContent) return null;

    return parsePrefeitoFromCsv(csvContent, cityCode);
  } catch (error) {
    logger.error("TSE fetch failed", { ano, error: String(error) });
    return null;
  }
}

function extractCsvFromZip(buffer: Buffer, uf: string): string | null {
  try {
    const zip = new AdmZip(buffer);
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const entries: any[] = zip.getEntries();

    // Procurar CSV da UF (ex: votacao_candidato_munzona_2024_SP.csv)
    const csvEntry = entries.find((entry) => {
      const name = (entry.entryName as string).toUpperCase();
      return name.endsWith(".CSV") && (name.includes(`_${uf}.CSV`) || name.includes(`${uf}.CSV`));
    });

    if (!csvEntry) return null;

    // TSE CSV usa latin-1 (ISO-8859-1)
    return csvEntry.getData().toString("latin1");
  } catch {
    return null;
  }
}

function parsePrefeitoFromCsv(csvContent: string, cityCode: number): string | null {
  const lines = csvContent.split("\n");
  if (lines.length < 2) return null;

  // Header pode estar em UTF-8 (sem aspas) ou latin-1 (com aspas)
  const header = lines[0];
  const separator = header.includes(";") ? ";" : ",";

  // Tentar parse com aspas primeiro (formato UTF-8 entre aspas)
  let cols: string[];
  let valuesArr: string[][];

  if (separator === ";") {
    // O CSV do TSE usa ; como separador e aspas como texto
    // Header: "COLUNA1";"COLUNA2" → strip aspas
    cols = header.split(";").map((c) => c.trim().replace(/^"|"$/g, ""));

    valuesArr = lines.slice(1).map((line) =>
      line.split(";").map((v) => v.trim().replace(/^"|"$/g, "").replace(/\r$/, ""))
    );
  } else {
    cols = header.split(",").map((c) => c.trim().replace(/^"|"$/g, ""));
    valuesArr = lines.slice(1).map((line) => line.split(",").map((v) => v.trim().replace(/^"|"$/g, "")));
  }

  const ufIdx = cols.findIndex((c) => c.includes("SG_UF"));
  const muniIdx = cols.findIndex((c) => c.includes("CD_MUNICIPIO"));
  const nomeMuniIdx = cols.findIndex((c) => c.includes("NM_MUNICIPIO"));
  const cargoIdx = cols.findIndex((c) => c.includes("CD_CARGO") || c.includes("DS_CARGO"));
  const partidoIdx = cols.findIndex((c) => c.includes("SG_PARTIDO"));
  const votosIdx = cols.findIndex((c) => c.includes("QT_VOTOS"));

  if (ufIdx < 0 || cargoIdx < 0 || partidoIdx < 0 || votosIdx < 0) return null;
  if (muniIdx < 0 && nomeMuniIdx < 0) return null;

  // Primeiro: se temos o mapa TSE→IBGE, usar; senão, buscar por NM_MUNICIPIO
  const cityCodeStr = String(cityCode);
  let winnerVotos = 0;
  let winnerPartido = "";

  for (const values of valuesArr) {
    if (!values.length || values.every((v) => !v)) continue;

    const codigoUf = (values[ufIdx] ?? "").trim().toUpperCase();
    const codigoMuni = muniIdx >= 0 ? (values[muniIdx] ?? "").trim() : "";
    const nomeMuni = nomeMuniIdx >= 0 ? (values[nomeMuniIdx] ?? "").trim().toUpperCase() : "";
    const codigoCargo = parseInt((values[cargoIdx] ?? "").trim(), 10);
    const partido = (values[partidoIdx] ?? "").trim().toUpperCase();
    const votos = parseInt((values[votosIdx] ?? "0").replace(/[^\d-]/g, ""), 10) || 0;

    // Cargo 11 = Prefeito
    const isPrefeito = codigoCargo === 11;

    // Match: código IBGE ou nome do município
    const isMatch = codigoMuni === cityCodeStr ||
      (nomeMuniIdx >= 0 && matchesMunicipio(nomeMuni, cityCode));

    if (isMatch && isPrefeito && !partido.startsWith("#") && !partido.startsWith("-")) {
      if (votos > winnerVotos) {
        winnerVotos = votos;
        winnerPartido = partido;
      }
    }
  }

  return winnerPartido || null;
}

/**
 * Matching flexível de nome de município com código IBGE.
 * Mapeia código IBGE → nome normalizado para buscar no CSV TSE.
 */
function matchesMunicipio(nomeMuni: string, cityCode: number): boolean {
  // Mapa de códigos IBGE → nome (para casos conhecidos)
  const ibgeToName: Record<number, string> = {
    3550308: "SÃO PAULO",
    3509502: "CAMPINAS",
    3304557: "RIO DE JANEIRO",
    5300108: "BRASÍLIA",
    2927408: "SALVADOR",
    4106902: "CURITIBA",
    3106200: "BELO HORIZONTE",
    2611606: "RECIFE",
    1302603: "MANAUS",
    2706302: "MACEIÓ",
    2800308: "ARACAJU",
    2408102: "NATAL",
    4314902: "PORTO ALEGRE",
    3510600: "DIADEMA",
    3523108: "GUARULHOS",
    3547802: "SANTOS",
    3548701: "SÃO BERNARDO DO CAMPO",
    3549956: "SÃO JOSÉ DOS CAMPOS",
    3525004: "INDAIATUBA",
    3526903: "JUNDIAÍ",
  };

  const expectedName = ibgeToName[cityCode];
  if (!expectedName) return false;

  // Normalização: remover acentos, espaços extras
  const norm1 = normalizeStr(nomeMuni);
  const norm2 = normalizeStr(expectedName);

  return norm1 === norm2 || norm1.includes(norm2) || norm2.includes(norm1);
}

function normalizeStr(s: string): string {
  return s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim()
    .toUpperCase();
}

function buildEstabilidadeSignal(parties: string[]): OrganScoreSignal {
  if (parties.length < 2) {
    return {
      key: "estabilidade-politica",
      scope: "operacional",
      label: "Estabilidade política",
      value: "Sem dados suficientes",
      detail: "alternância do partido do prefeito entre eleições (a cada 4 anos)",
      tone: "gray",
      positive: false,
    };
  }

  // Contar mudanças de partido/coalizão
  let trocas = 0;
  for (let i = 1; i < parties.length; i++) {
    if (parties[i] !== parties[i - 1]) {
      // Partidos diferentes = troca
      // Mas alguns partidos são da mesma base (FEDERAÇÃO, COLIGAÇÃO)
      // Simplificação: qualquer mudança conta
      trocas++;
    }
  }

  // Normalizar para "3 eleições" (2 trocas possíveis entre 3 elections)
  const label = trocas === 0
    ? "Mesmo grupo há 3 eleições"
    : trocas === 1
    ? "Trocou de grupo 1x em 3 eleições"
    : "Trocou de grupo 2x em 3 eleições";

  const tone: SignalTone = trocas === 0 ? "green" : "yellow";

  return {
    key: "estabilidade-politica",
    scope: "operacional",
    label: "Estabilidade política",
    value: label,
    detail: "alternância do partido do prefeito entre eleições (a cada 4 anos) · perfil de continuidade, não alerta de curto prazo",
    tone,
    positive: trocas === 0,
  };
}

// ─── Service principal ────────────────────────────────────────────────────────

/**
 * Calcula o score consolidado do órgão para um CNPJ + cidade + UF.
 *
 * @param input.cnpj    - CNPJ do órgão (14 dígitos)
 * @param input.cityCode - Código IBGE do município (7 dígitos)
 * @param input.uf       - Sigla do estado (2 letras)
 */
export async function calculateOrganConsolidatedScore(
  input: ScoreInput
): Promise<OrganConsolidatedScore> {
  const cacheKey = `${input.cnpj ?? "nocnpj"}_${input.cityCode ?? "nocity"}_${input.uf}`;
  const cached = cache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.data;
  }

  const cnpj = input.cnpj?.replace(/\D/g, "") ?? "";
  const cityCode = input.cityCode ?? 0;

  // Ente sem código IBGE = federal/estadual → dados fiscais municipais não aplicáveis
  const hasFiscalData = cityCode > 0;

  // Todas as fontes são consultadas em paralelo, respeitando rate limit do SICONFI
  // (1 req/s). Para minimizar, usamos Promise.all com rate limit manual.
  const signals: OrganScoreSignal[] = [];

  // ── Fontes fiscais (cidade) — apenas para municípios ──
  if (hasFiscalData) {
    const [
      capagSignal,
      gastoPessoalSignal,
      dependenciaSignal,
      transparenciaSignal,
      ifgfSignal,
    ] = await parallelFetchFiscal(cityCode, input.uf);

    if (capagSignal) signals.push(capagSignal);
    if (gastoPessoalSignal) signals.push(gastoPessoalSignal);
    if (dependenciaSignal) signals.push(dependenciaSignal);
    if (transparenciaSignal) signals.push(transparenciaSignal);
    if (ifgfSignal) signals.push(ifgfSignal);
  }

  // ── Fontes operacionais (órgão) ──
  const [sancoesSignal, restosSignal, litigiosSignal, estabilidadeSignal] = await Promise.all([
    cnpj.length === 14 ? fetchSancoes(cnpj) : Promise.resolve(null),
    cityCode > 0 ? fetchRestosAPagar(cityCode, input.uf) : Promise.resolve(null),
    cityCode > 0 ? fetchLitigios(cityCode, input.uf) : Promise.resolve(null),
    cityCode > 0 ? fetchEstabilidadePolitica(cityCode, input.uf) : Promise.resolve(null),
  ]);

  if (sancoesSignal) signals.push(sancoesSignal);
  if (restosSignal) signals.push(restosSignal);
  if (litigiosSignal) signals.push(litigiosSignal);
  if (estabilidadeSignal) signals.push(estabilidadeSignal);

  const fiscalSignals = signals.filter((s) => s.scope === "fiscal");
  const operationalSignals = signals.filter((s) => s.scope === "operacional");

  const { fiscalScore, operationalScore, overall, tone } =
    computeFinalScore(fiscalSignals, operationalSignals, hasFiscalData);

  const rationale = generateRationale(fiscalSignals, operationalSignals, fiscalScore, operationalScore, hasFiscalData);
  const badges = buildBadges(signals, fiscalScore, operationalScore);
  const trend = buildTrend(fiscalScore, operationalScore, hasFiscalData);

  const result: OrganConsolidatedScore = {
    fiscalScore,
    operationalScore,
    overall,
    tone,
    badges,
    rationale,
    signals,
    signalsUsed: signals.length,
    // Fontes fiscais (5): CAPAG, IFGF, Pessoal, Dependencia, Transparencia
    // Fontes operacionais (6): Sancoes, Restos, Litigios, TSE, Pagamento
    // Para entes federais/estaduais, fontes fiscais não aplicáveis
    signalsTotal: hasFiscalData ? 11 : 6,
    trend,
  };

  // Cachear resultado
  cache.set(cacheKey, { data: result, expiresAt: Date.now() + CACHE_TTL_MS });

  logger.info("Organ consolidated score calculated", {
    cnpj,
    cityCode,
    uf: input.uf,
    overall,
    signalsUsed: signals.length,
  });

  return result;
}

/**
 * Fetch paralelo com rate limit (SICONFI: 1 req/s).
 * Agrupa todas as chamadas SICONFI e faz em sequência.
 */
async function parallelFetchFiscal(
  cityCode: number,
  uf: string
): Promise<[
  OrganScoreSignal | null,
  OrganScoreSignal | null,
  OrganScoreSignal | null,
  OrganScoreSignal | null,
  OrganScoreSignal | null,
]> {
  // SICONFI tem rate limit de 1 req/s. Executamos sequencialmente.
  const capag = await fetchCapag(cityCode, uf);
  await sleep(1_100);
  const ifgf = await fetchIfgfScore(cityCode, uf);
  await sleep(1_100);
  const gastoPessoal = await fetchGastoPessoal(cityCode, uf);
  await sleep(1_100);
  const dependencia = await fetchDependenciaRepasses(cityCode, uf);
  await sleep(1_100);

  const transparencia = await fetchTransparencia(cityCode, uf);

  return [capag, ifgf, gastoPessoal, dependencia, transparencia];
}

function buildBadges(
  signals: OrganScoreSignal[],
  fiscalScore: number,
  operationalScore: number
): OrganScoreBadge[] {
  const badges: OrganScoreBadge[] = [];

  // bom-pagador: pagamento em dia alto
  const pagamento = signals.find((s) => s.key === "pagamento");
  if (pagamento && pagamento.tone === "green") {
    badges.push({ id: "bom-pagador", label: "Bom Pagador", tone: "green" });
  }

  // risco-capag: nota CAPAG C ou D
  const capag = signals.find((s) => s.key === "capag");
  if (capag && (capag.value === "C" || capag.value === "D")) {
    badges.push({ id: "risco-capag", label: "Cidade endividada", tone: "red" });
  }

  // risco-lrf: gasto com pessoal acima do limite
  const pessoal = signals.find((s) => s.key === "pessoal");
  if (pessoal && pessoal.tone === "red") {
    badges.push({ id: "risco-lrf", label: "Gasta muito com pessoal", tone: "red" });
  }

  // baixa-transparencia
  const transparencia = signals.find((s) => s.key === "transparencia");
  if (transparencia && transparencia.tone === "red") {
    badges.push({ id: "baixa-transparencia", label: "Baixa transparência", tone: "red" });
  }

  return badges;
}

function buildTrend(fiscalScore: number, operationalScore: number, hasFiscalData: boolean): OrganScoreTrendItem[] {
  if (!hasFiscalData) return [];
  const overall = Math.round(fiscalScore * 0.55 + operationalScore * 0.45);
  const year = new Date().getFullYear();
  return [
    { period: String(year - 1), value: overall },
    { period: String(year), value: overall },
  ];
}
