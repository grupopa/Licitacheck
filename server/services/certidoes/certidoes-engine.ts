import { Prisma, type DocumentCategory } from "@prisma/client";

import {
  ESTADUAL_CERTIDAO_URLS
} from "@/src/lib/certidoes/certidoes-estaduais";
import {
  MUNICIPIOS_PRIORITARIOS,
  municipioKey,
  normalizeKey
} from "@/src/lib/certidoes/certidoes-municipais";
import type {
  CertidaoAcao,
  CertidaoModo,
  CertidaoResult,
  CertidaoStatus,
  CertidaoTipo,
  CertidoesWorkerResult
} from "@/src/lib/certidoes/types";
import { formatCnpj } from "@/lib/cnpj";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { sendEmail } from "@/server/infra/notifications/email/email-service";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import { extractTextFromPDF } from "@/server/services/pdf/extract-text";
import { fetchSicafCrcByCnpj, SICAF_CRC_URL } from "@/server/infra/clients/sicaf";
import { fileStorage } from "@/server/services/storage/file-storage";
import { buildUnifiedEvent } from "@/src/modules/monitoring-v2/models/unified-event.model";
import { sendWhatsappMonitoringAlert } from "@/src/modules/monitoring-v2/services/whatsapp.service";
import { serverEnv } from "@/server/config/env";

const certidoesLogger = logger.child({
  scope: "certidoes-engine"
});

const DEFAULT_TIMEOUT_MS = 5_000;
const FEDERAL_CERTIDAO_URL =
  "https://www.gov.br/receitafederal/pt-br/servicos/certidoes/emitir-certidao";
const CNDT_CERTIDAO_URL = "https://www.tst.jus.br/certidao1";
const FGTS_CERTIDAO_URL = "https://consulta-crf.caixa.gov.br/";
const FALENCIA_GENERIC_INSTRUCTION =
  "Solicite a certidao de falencia, concordata ou recuperacao judicial no distribuidor competente da sede da empresa e envie o PDF ao LicitaCheck para validacao automatica.";

type StoredCertificateRecord = {
  tipo: CertidaoTipo;
  status: CertidaoStatus;
  modo: CertidaoModo;
  validade: string | null;
  emissor: string | null;
  url_emissao: string | null;
  pdf_url: string | null;
  mensagem: string;
  fonte: string;
  metadata: Record<string, unknown> | null;
};

function normalizeCnpjDigits(value: string) {
  return value.replace(/\D+/g, "");
}

function removeForbiddenPhrases(value: string) {
  return value
    .replace(/indispon[ií]vel/gi, "emissao assistida necessaria")
    .replace(/sem resultado/gi, "validacao manual necessaria")
    .replace(/erro inesperado/gi, "consulta automatica nao concluida");
}

function sanitizeMessage(value: string) {
  return removeForbiddenPhrases(value).trim();
}

function isValidIsoDate(value: string | null | undefined) {
  if (!value) {
    return false;
  }

  return !Number.isNaN(new Date(value).getTime());
}

function toIsoDateOnly(value: Date | null | undefined) {
  if (!value || Number.isNaN(value.getTime())) {
    return null;
  }

  return value.toISOString().slice(0, 10);
}

function parsePtBrDate(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const match = value.match(/\b(\d{2})\/(\d{2})\/(\d{4})\b/);
  if (!match) {
    return null;
  }

  const [, day, month, year] = match;
  const result = new Date(`${year}-${month}-${day}T00:00:00.000Z`);
  return Number.isNaN(result.getTime()) ? null : result;
}

function addDays(baseDate: Date, days: number) {
  const next = new Date(baseDate);
  next.setUTCDate(next.getUTCDate() + days);
  return next;
}

function isExpired(validade: string | null, referenceDate = new Date()) {
  if (!validade) {
    return false;
  }

  const parsed = new Date(`${validade}T23:59:59.999Z`);
  return Number.isNaN(parsed.getTime()) ? false : parsed.getTime() < referenceDate.getTime();
}

function toDocumentCategory(tipo: CertidaoTipo): DocumentCategory | null {
  if (tipo === "FEDERAL") return "CERTIDAO_FEDERAL";
  if (tipo === "FGTS") return "FGTS";
  if (tipo === "CNDT") return "CNDT";
  if (tipo === "ESTADUAL") return "CERTIDAO_ESTADUAL";
  if (tipo === "MUNICIPAL") return "CERTIDAO_MUNICIPAL";
  if (tipo === "FALENCIA") return "FALENCIA_CONCORDATA";
  return null;
}

function fromDocumentCategory(category: DocumentCategory | null | undefined): CertidaoTipo {
  if (category === "CERTIDAO_FEDERAL") return "FEDERAL";
  if (category === "FGTS") return "FGTS";
  if (category === "CNDT") return "CNDT";
  if (category === "CERTIDAO_ESTADUAL") return "ESTADUAL";
  if (category === "CERTIDAO_MUNICIPAL") return "MUNICIPAL";
  if (category === "FALENCIA_CONCORDATA") return "FALENCIA";
  return "OUTRA";
}

export function certidaoTipoFromDocumentCategory(category: DocumentCategory | null | undefined) {
  return fromDocumentCategory(category);
}

function statusToPoints(certidao: CertidaoResult) {
  if (certidao.status === "OK") {
    return 100;
  }

  if (certidao.status === "MANUAL" || certidao.status === "PENDENTE_UPLOAD") {
    return 50;
  }

  if (certidao.status === "ERRO" || certidao.status === "NAO_ENCONTRADO") {
    return certidao.acao ? 30 : 0;
  }

  return 0;
}

export function calcularScoreRegularidade(certidoes: CertidaoResult[]) {
  if (certidoes.length === 0) {
    return 0;
  }

  const sum = certidoes.reduce((total, certidao) => total + statusToPoints(certidao), 0);
  return Math.round(sum / certidoes.length);
}

export function calcularLabelRegularidade(score: number) {
  if (score >= 85) {
    return "Regularidade alta" as const;
  }

  if (score >= 60) {
    return "Atenção necessária" as const;
  }

  return "Risco de habilitação" as const;
}

function buildResult(input: CertidaoResult): CertidaoResult {
  const validade =
    input.validade && isValidIsoDate(input.validade) ? input.validade : null;

  const status =
    input.status === "OK" && validade && isExpired(validade) ? "VENCIDA" : input.status;
  const mensagem = sanitizeMessage(input.mensagem);
  const instrucao = input.instrucao ? sanitizeMessage(input.instrucao) : null;

  return {
    ...input,
    status,
    validade,
    mensagem,
    instrucao
  };
}

function buildAssistedResult(input: {
  tipo: CertidaoTipo;
  emissor: string | null;
  url: string | null;
  mensagem: string;
  instrucao: string;
  fonte: string;
  acao?: CertidaoAcao;
  metadata?: Record<string, unknown>;
}): CertidaoResult {
  return buildResult({
    tipo: input.tipo,
    status: input.tipo === "OUTRA" ? "PENDENTE_UPLOAD" : "MANUAL",
    modo: "ASSISTIDO",
    validade: null,
    emissor: input.emissor,
    url_emissao: input.url,
    mensagem: input.mensagem,
    instrucao: input.instrucao,
    acao: input.acao ?? (input.url ? "EMITIR" : "ENVIAR"),
    fonte: input.fonte,
    metadata: input.metadata
  });
}

function buildUploadResult(input: {
  tipo: CertidaoTipo;
  status: CertidaoStatus;
  validade: string | null;
  emissor: string | null;
  mensagem: string;
  metadata?: Record<string, unknown>;
}): CertidaoResult {
  return buildResult({
    tipo: input.tipo,
    status: input.status,
    modo: "UPLOAD",
    validade: input.validade,
    emissor: input.emissor,
    url_emissao: null,
    mensagem: input.mensagem,
    instrucao: null,
    acao: "VALIDAR",
    fonte: "UPLOAD_USUARIO",
    metadata: input.metadata
  });
}

export async function withTimeout<T>(promise: Promise<T>, timeoutMs = DEFAULT_TIMEOUT_MS): Promise<T> {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await Promise.race<T>([
      promise,
      new Promise<T>((_, reject) => {
        controller.signal.addEventListener(
          "abort",
          () => reject(new Error("CERTIDAO_TIMEOUT")),
          { once: true }
        );
      })
    ]);
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithTimeout(
  url: string,
  init?: RequestInit,
  timeoutMs = DEFAULT_TIMEOUT_MS
) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...init,
      signal: controller.signal,
      cache: "no-store"
    });
  } finally {
    clearTimeout(timeout);
  }
}

export async function safeCertidaoCall(
  tipo: CertidaoTipo,
  fn: () => Promise<CertidaoResult>,
  timeoutMs = DEFAULT_TIMEOUT_MS
): Promise<CertidaoResult> {
  try {
    return buildResult(await withTimeout(fn(), timeoutMs));
  } catch (error) {
    certidoesLogger.warn("certificate_check_failed", {
      tipo,
      error
    });
    return buildAssistedResult({
      tipo,
      emissor: null,
      url: null,
      mensagem: "Consulta automatica nao disponivel para este orgao nesta tentativa.",
      instrucao:
        "Envie o documento ao LicitaCheck para validacao automatica ou conclua a emissao assistida no portal oficial.",
      fonte: "FALLBACK_MANUAL",
      acao: "ENVIAR",
      metadata: {
        error:
          error instanceof Error ? error.message : "Falha desconhecida na consulta automatica."
      }
    });
  }
}

async function loadStoredCertidao(
  cnpj: string,
  tipo: CertidaoTipo
): Promise<StoredCertificateRecord | null> {
  const record = await prisma.certidaoEmpresa.findUnique({
    where: {
      cnpj_tipo: {
        cnpj,
        tipo
      }
    },
    select: {
      tipo: true,
      status: true,
      modo: true,
      validade: true,
      emissor: true,
      urlEmissao: true,
      pdfUrl: true,
      fonte: true,
      mensagem: true,
      metadata: true
    }
  });

  if (!record) {
    return null;
  }

  return {
    tipo: record.tipo as CertidaoTipo,
    status: record.status as CertidaoStatus,
    modo: record.modo as CertidaoModo,
    validade: toIsoDateOnly(record.validade),
    emissor: record.emissor,
    url_emissao: record.urlEmissao,
    pdf_url: record.pdfUrl,
    fonte: record.fonte ?? "BASE_CERTIDOES",
    mensagem:
      record.mensagem ??
      "Certidao localizada na base do LicitaCheck e pronta para revisao operacional.",
    metadata:
      record.metadata && typeof record.metadata === "object" && !Array.isArray(record.metadata)
        ? (record.metadata as Record<string, unknown>)
        : null
  };
}

async function loadUploadedDocumentFallback(
  cnpj: string,
  tipo: CertidaoTipo
): Promise<CertidaoResult | null> {
  const category = toDocumentCategory(tipo);
  if (!category) {
    return null;
  }

  const row = await prisma.uploadedDocument.findFirst({
    where: {
      bucket: "QUALIFICACAO",
      category,
      analysis: {
        user: {
          businessProfile: {
            OR: [{ cnpj }, { additionalCnpjs: { has: cnpj } }]
          }
        }
      }
    },
    orderBy: [{ parsedExpiryDate: "desc" }, { uploadedAt: "desc" }],
    select: {
      originalName: true,
      parsedExpiryDate: true,
      notes: true
    }
  });

  if (!row) {
    return null;
  }

  const validade = toIsoDateOnly(row.parsedExpiryDate);
  const status: CertidaoStatus =
    validade && isExpired(validade) ? "VENCIDA" : validade ? "OK" : "PENDENTE_UPLOAD";

  return buildUploadResult({
    tipo,
    status,
    validade,
    emissor: null,
    mensagem:
      status === "VENCIDA"
        ? `Existe um arquivo enviado (${row.originalName}) para esta certidao, mas a validade registrada ja venceu.`
        : `Existe um arquivo enviado (${row.originalName}) para esta certidao e ele pode ser usado na validacao atual.`,
    metadata: {
      notes: row.notes ?? null,
      uploadedDocumentName: row.originalName
    }
  });
}

async function resolveStoredOrUploadedCertidao(cnpj: string, tipo: CertidaoTipo) {
  const stored = await loadStoredCertidao(cnpj, tipo);
  if (stored) {
    return buildResult({
      tipo: stored.tipo,
      status: stored.status,
      modo: stored.modo,
      validade: stored.validade,
      emissor: stored.emissor,
      url_emissao: stored.url_emissao,
      pdf_url: stored.pdf_url,
      mensagem: stored.mensagem,
      acao: stored.pdf_url ? "BAIXAR" : stored.url_emissao ? "EMITIR" : "VALIDAR",
      fonte: stored.fonte,
      metadata:
        stored.metadata && typeof stored.metadata === "object" && !Array.isArray(stored.metadata)
          ? (stored.metadata as Record<string, unknown>)
          : undefined
    });
  }

  return loadUploadedDocumentFallback(cnpj, tipo);
}

export async function fallbackSicafCheck(cnpj: string, tipo: CertidaoTipo) {
  try {
    const sicaf = await fetchSicafCrcByCnpj(cnpj);
    return {
      fonte: "SICAF",
      summary: sicaf.summary,
      status: sicaf.status,
      referenceUrl: SICAF_CRC_URL,
      encontrouPdf: Boolean(sicaf.reportPdf?.byteLength),
      tipo
    };
  } catch (error) {
    certidoesLogger.warn("sicaf_fallback_failed", {
      tipo,
      cnpj,
      error
    });
    return null;
  }
}

export async function consultarFederal(cnpj: string) {
  const persisted = await resolveStoredOrUploadedCertidao(cnpj, "FEDERAL");
  if (persisted) {
    return persisted;
  }

  let probeOk = false;
  try {
    const probe = await fetchWithTimeout(FEDERAL_CERTIDAO_URL, undefined, DEFAULT_TIMEOUT_MS);
    probeOk = probe.ok;
  } catch {
    probeOk = false;
  }

  const sicaf = await fallbackSicafCheck(cnpj, "FEDERAL");

  return buildAssistedResult({
    tipo: "FEDERAL",
    emissor: "Receita Federal / PGFN",
    url: FEDERAL_CERTIDAO_URL,
    mensagem: probeOk
      ? "A certidao federal esta pronta para emissao no portal oficial da Receita Federal / PGFN."
      : "A emissao automatica da certidao federal nao foi concluida nesta tentativa, mas o portal oficial esta disponivel para emissao assistida.",
    instrucao:
      "Abra o portal oficial da Receita Federal / PGFN, informe o CNPJ, gere o PDF e envie o arquivo no LicitaCheck para validacao automatica.",
    fonte: "RECEITA_PGFN",
    acao: "EMITIR",
    metadata: sicaf ? { fallbackSicaf: sicaf } : undefined
  });
}

export async function consultarCNDT(cnpj: string) {
  const persisted = await resolveStoredOrUploadedCertidao(cnpj, "CNDT");
  if (persisted) {
    return persisted;
  }

  let probeOk = false;
  try {
    const probe = await fetchWithTimeout(CNDT_CERTIDAO_URL, undefined, DEFAULT_TIMEOUT_MS);
    probeOk = probe.ok;
  } catch {
    probeOk = false;
  }

  const sicaf = await fallbackSicafCheck(cnpj, "CNDT");

  return buildAssistedResult({
    tipo: "CNDT",
    emissor: "Tribunal Superior do Trabalho",
    url: CNDT_CERTIDAO_URL,
    mensagem: probeOk
      ? "A CNDT pode ser emitida no portal oficial do TST com apoio do LicitaCheck."
      : "A consulta automatica da CNDT nao foi concluida nesta tentativa. Continue pela emissao assistida no portal do TST.",
    instrucao:
      "Acesse o portal oficial do TST, informe o CNPJ, gere a CNDT em PDF e envie o documento aqui para validacao automatica.",
    fonte: "CNDT_TST",
    acao: "EMITIR",
    metadata: sicaf ? { fallbackSicaf: sicaf } : undefined
  });
}

export async function consultarFGTS(cnpj: string) {
  const persisted = await resolveStoredOrUploadedCertidao(cnpj, "FGTS");
  if (persisted) {
    return persisted;
  }

  let probeOk = false;
  try {
    const probe = await fetchWithTimeout(FGTS_CERTIDAO_URL, undefined, DEFAULT_TIMEOUT_MS);
    probeOk = probe.ok;
  } catch {
    probeOk = false;
  }

  const sicaf = await fallbackSicafCheck(cnpj, "FGTS");

  return buildAssistedResult({
    tipo: "FGTS",
    emissor: "CAIXA Economica Federal",
    url: FGTS_CERTIDAO_URL,
    mensagem: probeOk
      ? "O CRF do FGTS pode ser emitido com assistencia pelo portal oficial da CAIXA."
      : "A consulta automatica do FGTS nao foi concluida nesta tentativa. Continue pela emissao assistida no portal da CAIXA.",
    instrucao:
      "Acesse o portal oficial do CRF/FGTS, informe o CNPJ, gere o PDF e envie o arquivo no LicitaCheck para validacao automatica.",
    fonte: "FGTS_CAIXA",
    acao: "EMITIR",
    metadata: sicaf ? { fallbackSicaf: sicaf } : undefined
  });
}

export async function consultarEstadual(cnpj: string, estado?: string | null) {
  const persisted = await resolveStoredOrUploadedCertidao(cnpj, "ESTADUAL");
  if (persisted) {
    return persisted;
  }

  const uf = (estado ?? "").trim().toUpperCase();
  const config = uf ? ESTADUAL_CERTIDAO_URLS[uf] : null;

  if (!uf) {
    return buildAssistedResult({
      tipo: "ESTADUAL",
      emissor: "Fazenda Estadual",
      url: null,
      mensagem: "A emissao estadual precisa da UF da empresa para direcionar o portal correto.",
      instrucao:
        "Revise o cadastro da empresa com a UF correta ou envie a certidao estadual em PDF para validacao automatica.",
      fonte: "ESTADUAL_ASSISTIDO",
      acao: "ENVIAR"
    });
  }

  return buildAssistedResult({
    tipo: "ESTADUAL",
    emissor: config?.nome ?? `Fazenda Estadual ${uf}`,
    url: config?.url?.trim() || null,
    mensagem: config?.url
      ? "A certidao estadual pode ser emitida no portal oficial do estado."
      : "A emissao estadual precisa ser concluida no portal oficial do estado com apoio assistido.",
    instrucao:
      config?.instrucao ??
      `Acesse o portal oficial da Fazenda Estadual de ${uf}, informe o CNPJ, gere o PDF e envie o arquivo no LicitaCheck para validacao automatica.`,
    fonte: "ESTADUAL_ASSISTIDO",
    acao: config?.url ? "EMITIR" : "ENVIAR",
    metadata: {
      uf
    }
  });
}

export async function consultarMunicipal(
  cnpj: string,
  municipio?: string | null,
  estado?: string | null
) {
  const persisted = await resolveStoredOrUploadedCertidao(cnpj, "MUNICIPAL");
  if (persisted) {
    return persisted;
  }

  const key = municipioKey(municipio ?? undefined, estado ?? undefined);

  if (key) {
    const fromDb = await prisma.municipioCertidaoLink.findUnique({
      where: {
        normalizedKey: key
      },
      select: {
        municipio: true,
        estado: true,
        url: true,
        instrucao: true,
        verified: true,
        source: true
      }
    });

    if (fromDb) {
      return buildAssistedResult({
        tipo: "MUNICIPAL",
        emissor: `Prefeitura de ${fromDb.municipio}`,
        url: fromDb.url?.trim() || null,
        mensagem: fromDb.url
          ? "Existe um portal municipal ja mapeado para emissao assistida desta certidao."
          : "Existe um municipio mapeado nesta base, mas ainda sem URL oficial cadastrada para emissao direta.",
        instrucao:
          fromDb.instrucao ||
          `Acesse o portal oficial da Prefeitura de ${fromDb.municipio}, gere a certidao municipal em PDF e envie o documento ao LicitaCheck.`,
        fonte: "MUNICIPAL_BASE_INCREMENTAL",
        acao: fromDb.url ? "EMITIR" : "ENVIAR",
        metadata: {
          verified: fromDb.verified,
          source: fromDb.source
        }
      });
    }
  }

  const fromMap = key ? MUNICIPIOS_PRIORITARIOS[key] : null;
  if (fromMap) {
    return buildAssistedResult({
      tipo: "MUNICIPAL",
      emissor: `Prefeitura de ${fromMap.nome}`,
      url: fromMap.url?.trim() || null,
      mensagem: "A emissao municipal precisa ser feita no portal oficial da prefeitura correspondente.",
      instrucao: fromMap.instrucao,
      fonte: "MUNICIPAL_ASSISTIDO",
      acao: fromMap.url ? "EMITIR" : "ENVIAR"
    });
  }

  return buildAssistedResult({
    tipo: "MUNICIPAL",
    emissor: municipio ? `Prefeitura de ${municipio}` : "Prefeitura Municipal",
    url: null,
    mensagem: "A emissao municipal precisa ser feita diretamente no portal da prefeitura.",
    instrucao:
      "1. Acesse o site oficial da prefeitura\n2. Procure por “Certidao Negativa Municipal”, “CND Municipal”, “Debitos Municipais” ou “Tributos”\n3. Informe o CNPJ\n4. Gere o PDF\n5. Envie o arquivo no LicitaCheck para validacao automatica",
    fonte: "MUNICIPAL_ASSISTIDO",
    acao: "ENVIAR",
    metadata: key
      ? {
          normalizedKey: key
        }
      : undefined
  });
}

export async function consultarFalencia(empresa?: string | null, estado?: string | null, cnpj?: string) {
  const normalizedCnpj = cnpj ? normalizeCnpjDigits(cnpj) : "";
  if (normalizedCnpj) {
    const persisted = await resolveStoredOrUploadedCertidao(normalizedCnpj, "FALENCIA");
    if (persisted) {
      return persisted;
    }
  }

  return buildAssistedResult({
    tipo: "FALENCIA",
    emissor: estado ? `Distribuidor judicial de ${estado}` : "Distribuidor judicial",
    url: null,
    mensagem:
      empresa && estado
        ? `A certidao de falencia deve ser solicitada no distribuidor competente da sede de ${empresa}.`
        : "A certidao de falencia deve ser solicitada no distribuidor competente da sede da empresa.",
    instrucao: FALENCIA_GENERIC_INSTRUCTION,
    fonte: "FALENCIA_ASSISTIDO",
    acao: "ENVIAR"
  });
}

export async function persistirCertidoesEmpresa(input: {
  cnpj: string;
  empresa?: string | null;
  certidoes: CertidaoResult[];
}) {
  const cnpj = normalizeCnpjDigits(input.cnpj);
  const now = new Date();

  await prisma.$transaction(
    input.certidoes.map((certidao) =>
      prisma.certidaoEmpresa.upsert({
        where: {
          cnpj_tipo: {
            cnpj,
            tipo: certidao.tipo
          }
        },
        create: {
          cnpj,
          empresaNome: input.empresa ?? null,
          tipo: certidao.tipo,
          status: certidao.status,
          modo: certidao.modo,
          validade: certidao.validade ? new Date(`${certidao.validade}T00:00:00.000Z`) : null,
          emissor: certidao.emissor,
          urlEmissao: certidao.url_emissao,
          pdfUrl: certidao.pdf_url ?? null,
          fonte: certidao.fonte,
          mensagem: certidao.mensagem,
          metadata: {
            ...(certidao.metadata ?? {}),
            pdf_base64: certidao.pdf_base64 ? "[OMITTED]" : null,
            syncedAt: now.toISOString()
          }
        },
        update: {
          empresaNome: input.empresa ?? null,
          status: certidao.status,
          modo: certidao.modo,
          validade: certidao.validade ? new Date(`${certidao.validade}T00:00:00.000Z`) : null,
          emissor: certidao.emissor,
          urlEmissao: certidao.url_emissao,
          pdfUrl: certidao.pdf_url ?? null,
          fonte: certidao.fonte,
          mensagem: certidao.mensagem,
          metadata: {
            ...(certidao.metadata ?? {}),
            pdf_base64: certidao.pdf_base64 ? "[OMITTED]" : null,
            syncedAt: now.toISOString()
          }
        }
      })
    )
  );
}

export function detectCertidaoTipo(normalizedText: string): CertidaoTipo {
  const safeText = normalizeCertidaoText(normalizedText);

  if (
    /(procuradoria-geral da fazenda nacional|pgfn|receita federal|divida ativa da uniao|creditos tributarios federais)/i.test(
      safeText
    )
  ) {
    return "FEDERAL";
  }

  if (/(fundo de garantia|certificado de regularidade do fgts|crf\b|fgts\b)/i.test(safeText)) {
    return "FGTS";
  }

  if (/(certidao negativa de debitos trabalhistas|justica do trabalho|tst\b|cndt\b)/i.test(safeText)) {
    return "CNDT";
  }

  if (/(prefeitura|municipio|secretaria municipal de fazenda|tributos municipais)/i.test(safeText)) {
    return "MUNICIPAL";
  }

  if (/(secretaria de estado da fazenda|sefaz\b|sef\/|tributos estaduais|fazenda estadual)/i.test(safeText)) {
    return "ESTADUAL";
  }

  if (/(falencia|concordata|recuperacao judicial)/i.test(safeText)) {
    return "FALENCIA";
  }

  return "OUTRA";
}

function detectIssuer(normalizedText: string, tipo: CertidaoTipo) {
  if (tipo === "FEDERAL") {
    return "Receita Federal / PGFN";
  }
  if (tipo === "FGTS") {
    return "CAIXA Economica Federal";
  }
  if (tipo === "CNDT") {
    return "Tribunal Superior do Trabalho";
  }

  const prefeitura = normalizedText.match(
    /\b(prefeitura(?: municipal)?(?: de)? [a-z0-9\s]{3,90})\b/i
  )?.[1];
  if (prefeitura) {
    return prefeitura.replace(/\s+/g, " ").trim();
  }

  const sefaz = normalizedText.match(/\b(sefaz\/?[a-z]{2}|secretaria de estado da fazenda [a-z\s]{0,80})\b/i)?.[1];
  if (sefaz) {
    return sefaz.replace(/\s+/g, " ").trim();
  }

  return null;
}

function normalizeCertidaoText(value: string) {
  return value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function extractIssueDate(normalizedText: string) {
  const safeText = normalizeCertidaoText(normalizedText);
  const explicitIssue =
    safeText.match(
      /(?:emitida em|emitido em|expedida em|expedido em|data de emissao|emissao)\s*:?\s*(\d{2}\/\d{2}\/\d{4})/i
    )?.[1] ?? null;
  return parsePtBrDate(explicitIssue);
}

export function extractValidityDate(normalizedText: string) {
  const safeText = normalizeCertidaoText(normalizedText);
  const explicitPatterns = [
    /validade[:\s]*(\d{2}\/\d{2}\/\d{4})/i,
    /valida ate[:\s]*(\d{2}\/\d{2}\/\d{4})/i,
    /valido ate[:\s]*(\d{2}\/\d{2}\/\d{4})/i,
    /validade.*?(\d{2}\/\d{2}\/\d{4})/is,
    /emitida.*?valida.*?ate.*?(\d{2}\/\d{2}\/\d{4})/is
  ];

  for (const pattern of explicitPatterns) {
    const match = safeText.match(pattern)?.[1] ?? null;
    const parsed = parsePtBrDate(match);
    if (parsed) {
      return parsed;
    }
  }

  const daysMatch = safeText.match(/valida(?:de)?(?: por| de)?\s*(\d{2,3})\s*dias/i);
  if (daysMatch) {
    const issueDate =
      extractIssueDate(safeText) ??
      parsePtBrDate(safeText.match(/\b(\d{2}\/\d{2}\/\d{4})\b/)?.[1] ?? null);
    const days = Number.parseInt(daysMatch[1], 10);
    if (issueDate && Number.isFinite(days)) {
      return addDays(issueDate, days);
    }
  }

  return null;
}

export async function analisarCertidaoPDF(input: {
  cnpj?: string;
  fileBuffer: Buffer;
  filename?: string;
}): Promise<Partial<CertidaoResult>> {
  const structure = await extractTextFromPDF({
    documentId: input.filename?.trim() || `certidao-${Date.now()}`,
    buffer: input.fileBuffer,
    fileSizeBytes: input.fileBuffer.byteLength
  });
  const text = [
    input.filename ?? "",
    structure.normalizedText,
    structure.fullText,
    ...(structure.pages ?? []).map((page) => page.text)
  ]
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .join("\n")
    .normalize("NFKC");
  const tipo = detectCertidaoTipo(text);
  const emissor = detectIssuer(text, tipo);
  const validadeDate = extractValidityDate(text);
  const validade = toIsoDateOnly(validadeDate);

  if (tipo === "OUTRA" || !validade) {
    return buildResult({
      tipo: "OUTRA",
      status: "PENDENTE_UPLOAD",
      modo: "UPLOAD",
      validade: null,
      emissor,
      url_emissao: null,
      mensagem:
        "Arquivo recebido, mas a validade nao foi identificada automaticamente. Revise manualmente.",
      acao: "VALIDAR",
      fonte: "UPLOAD_USUARIO",
      metadata: {
        cnpj: input.cnpj ?? null
      }
    });
  }

  return buildUploadResult({
    tipo,
    status: isExpired(validade) ? "VENCIDA" : "OK",
    validade,
    emissor,
    mensagem: "Certidao enviada e validada automaticamente.",
    metadata: {
      cnpj: input.cnpj ?? null
    }
  });
}

export async function syncCertidaoEmpresaFromUploadedDocument(input: {
  analysisId: string;
  documentId: string;
}) {
  const row = await prisma.uploadedDocument.findFirst({
    where: {
      id: input.documentId,
      analysisId: input.analysisId
    },
    select: {
      id: true,
      originalName: true,
      mimeType: true,
      storagePath: true,
      category: true,
      parsedExpiryDate: true,
      parsedIssueDate: true,
      extractedText: true,
      analysis: {
        select: {
          user: {
            select: {
              businessProfile: {
                select: {
                  cnpj: true,
                  companyName: true
                }
              }
            }
          }
        }
      }
    }
  });

  if (!row) {
    return null;
  }

  const cnpj = row.analysis.user.businessProfile?.cnpj
    ? normalizeCnpjDigits(row.analysis.user.businessProfile.cnpj)
    : "";
  if (!cnpj) {
    return null;
  }

  const tipo = fromDocumentCategory(row.category);
  if (tipo === "OUTRA") {
    return null;
  }

  let analyzed: Partial<CertidaoResult> | null = null;
  if (row.mimeType === "application/pdf") {
    try {
      const buffer = await fileStorage.read(row.storagePath);
      analyzed = await analisarCertidaoPDF({
        cnpj,
        fileBuffer: buffer,
        filename: row.originalName
      });
    } catch (error) {
      certidoesLogger.warn("certificate_upload_analysis_failed", {
        documentId: row.id,
        error
      });
    }
  }

  const validade = analyzed?.validade ?? toIsoDateOnly(row.parsedExpiryDate);
  const status =
    (analyzed?.status as CertidaoStatus | undefined) ??
    (validade ? (isExpired(validade) ? "VENCIDA" : "OK") : "PENDENTE_UPLOAD");
  const result = buildUploadResult({
    tipo,
    status,
    validade,
    emissor: analyzed?.emissor ?? null,
    mensagem:
      analyzed?.mensagem ??
      "Documento enviado e vinculado ao motor de certidoes para monitoramento de validade.",
    metadata: {
      documentId: row.id,
      originalName: row.originalName,
      parsedIssueDate: toIsoDateOnly(row.parsedIssueDate)
    }
  });

  await persistirCertidoesEmpresa({
    cnpj,
    empresa: row.analysis.user.businessProfile?.companyName ?? null,
    certidoes: [result]
  });

  if (tipo === "MUNICIPAL") {
    const key = municipioKey(
      result.metadata?.municipio as string | undefined,
      result.metadata?.estado as string | undefined
    );
    if (key) {
      await prisma.municipioCertidaoLink.upsert({
        where: {
          normalizedKey: key
        },
        create: {
          municipio: String(result.metadata?.municipio ?? "").trim(),
          estado: String(result.metadata?.estado ?? "").trim().toUpperCase(),
          normalizedKey: key,
          url: null,
          instrucao:
            "Link aprendido a partir de upload do usuario. Confirme o portal oficial antes de reutilizar.",
          source: "USER_UPLOAD",
          verified: false
        },
        update: {
          updatedAt: new Date()
        }
      });
    }
  }

  return result;
}

export async function syncCertidaoEmpresaFromCompanyDocument(input: {
  userId: string;
  documentId: string;
}) {
  const row = await prisma.companyQualificationDocument.findFirst({
    where: {
      id: input.documentId,
      userId: input.userId
    },
    select: {
      id: true,
      originalName: true,
      mimeType: true,
      storagePath: true,
      category: true,
      issueDate: true,
      expiryDate: true,
      user: {
        select: {
          businessProfile: {
            select: {
              cnpj: true,
              companyName: true
            }
          }
        }
      }
    }
  });

  if (!row) {
    return null;
  }

  const cnpj = row.user.businessProfile?.cnpj
    ? normalizeCnpjDigits(row.user.businessProfile.cnpj)
    : "";
  if (!cnpj) {
    return null;
  }

  const tipo = fromDocumentCategory(row.category);
  if (tipo === "OUTRA") {
    return null;
  }

  let analyzed: Partial<CertidaoResult> | null = null;
  if (row.mimeType === "application/pdf") {
    try {
      const buffer = await fileStorage.read(row.storagePath);
      analyzed = await analisarCertidaoPDF({
        cnpj,
        fileBuffer: buffer,
        filename: row.originalName
      });
    } catch (error) {
      certidoesLogger.warn("company_certificate_upload_analysis_failed", {
        documentId: row.id,
        error
      });
    }
  }

  const validade = analyzed?.validade ?? toIsoDateOnly(row.expiryDate);
  const status =
    (analyzed?.status as CertidaoStatus | undefined) ??
    (validade ? (isExpired(validade) ? "VENCIDA" : "OK") : "PENDENTE_UPLOAD");
  const result = buildUploadResult({
    tipo,
    status,
    validade,
    emissor: analyzed?.emissor ?? null,
    mensagem:
      analyzed?.mensagem ??
      "Documento enviado para a central da empresa e vinculado ao monitoramento de certidoes.",
    metadata: {
      documentId: row.id,
      originalName: row.originalName,
      parsedIssueDate: toIsoDateOnly(row.issueDate)
    }
  });

  await persistirCertidoesEmpresa({
    cnpj,
    empresa: row.user.businessProfile?.companyName ?? null,
    certidoes: [result]
  });

  return result;
}

export async function consultarCertidoesEmpresa(input: {
  cnpj: string;
  empresa?: string;
  estado?: string;
  municipio?: string;
}): Promise<CertidoesWorkerResult> {
  const cnpj = normalizeCnpjDigits(input.cnpj);

  const [federal, fgts, cndt, estadual, municipal, falencia] = await Promise.allSettled([
    safeCertidaoCall("FEDERAL", () => consultarFederal(cnpj)),
    safeCertidaoCall("FGTS", () => consultarFGTS(cnpj)),
    safeCertidaoCall("CNDT", () => consultarCNDT(cnpj)),
    safeCertidaoCall("ESTADUAL", () => consultarEstadual(cnpj, input.estado)),
    safeCertidaoCall("MUNICIPAL", () => consultarMunicipal(cnpj, input.municipio, input.estado)),
    safeCertidaoCall("FALENCIA", () => consultarFalencia(input.empresa, input.estado, cnpj))
  ]);

  const certidoes = [federal, fgts, cndt, estadual, municipal, falencia].map((entry, index) => {
    if (entry.status === "fulfilled") {
      return buildResult(entry.value);
    }

    const fallbackTipo = (["FEDERAL", "FGTS", "CNDT", "ESTADUAL", "MUNICIPAL", "FALENCIA"][
      index
    ] ?? "OUTRA") as CertidaoTipo;

    return buildAssistedResult({
      tipo: fallbackTipo,
      emissor: null,
      url: null,
      mensagem: "A consulta automatica nao foi concluida nesta tentativa.",
      instrucao:
        "Continue pela emissao assistida no portal oficial correspondente ou envie o documento em PDF para validacao automatica.",
      fonte: "FALLBACK_MANUAL",
      acao: "ENVIAR",
      metadata: {
        error: entry.reason instanceof Error ? entry.reason.message : String(entry.reason)
      }
    });
  });

  await persistirCertidoesEmpresa({
    cnpj,
    empresa: input.empresa ?? null,
    certidoes
  });

  const score = calcularScoreRegularidade(certidoes);

  return {
    cnpj,
    empresa: input.empresa ?? null,
    estado: input.estado ?? null,
    municipio: input.municipio ?? null,
    score_regularidade: score,
    score_label: calcularLabelRegularidade(score),
    certidoes
  };
}

function toAlertLevel(daysUntil: number) {
  if (daysUntil < 0) return "vencida";
  if (daysUntil <= 7) return "vence_em_7_dias";
  if (daysUntil <= 15) return "vence_em_15_dias";
  return "vence_em_30_dias";
}

function buildCertidaoAlertMessage(input: {
  tipo: string;
  empresa: string;
  daysUntil: number;
}) {
  if (input.daysUntil < 0) {
    return `A Certidao ${input.tipo} da empresa ${input.empresa} esta vencida. Atualize o documento para evitar impedimento em licitacoes.`;
  }

  return `A Certidao ${input.tipo} da empresa ${input.empresa} vence em ${input.daysUntil} dia(s). Atualize o documento para evitar impedimento em licitacoes.`;
}

export async function verificarVencimentoCertidoes() {
  const now = new Date();
  const horizon = addDays(now, 30);
  const certidoes = await prisma.certidaoEmpresa.findMany({
    where: {
      validade: {
        not: null,
        lte: horizon
      }
    },
    orderBy: {
      validade: "asc"
    },
    select: {
      cnpj: true,
      empresaNome: true,
      tipo: true,
      validade: true,
      status: true
    }
  });

  let processed = 0;
  let notifications = 0;
  let emails = 0;
  let whatsapp = 0;

  for (const certidao of certidoes) {
    if (!certidao.validade) {
      continue;
    }

    const affectedUsers = await prisma.user.findMany({
      where: {
        role: "CUSTOMER",
        businessProfile: {
          OR: [{ cnpj: certidao.cnpj }, { additionalCnpjs: { has: certidao.cnpj } }]
        }
      },
      select: {
        id: true,
        name: true,
        email: true,
        phone: true,
        whatsappNumber: true,
        emailVerifiedAt: true
      }
    });

    const daysUntil = Math.ceil(
      (certidao.validade.getTime() - now.getTime()) / (1000 * 60 * 60 * 24)
    );
    const level = toAlertLevel(daysUntil);
    const message = buildCertidaoAlertMessage({
      tipo: certidao.tipo,
      empresa: certidao.empresaNome ?? formatCnpj(certidao.cnpj),
      daysUntil
    });

    for (const user of affectedUsers) {
      processed += 1;
      const notification = await createUserNotification({
        userId: user.id,
        type: "SYSTEM",
        title: "Alerta de vencimento de certidao",
        message,
        linkUrl: "/ferramentas/habilitacao",
        metadata: {
          cnpj: certidao.cnpj,
          tipo: certidao.tipo,
          validade: certidao.validade.toISOString(),
          level
        }
      });

      if (notification?.id) {
        notifications += 1;
      }

      if (user.emailVerifiedAt) {
        try {
          await sendEmail({
            to: user.email,
            subject: "LicitaCheck | Alerta de vencimento de certidao",
            text: `${message}\n\nAbra o centro de habilitacao: ${serverEnv.APP_BASE_URL}/ferramentas/habilitacao`,
            html: `<p>${message}</p><p><a href="${serverEnv.APP_BASE_URL}/ferramentas/habilitacao">Abrir centro de habilitação</a></p>`
          });
          emails += 1;
        } catch (error) {
          certidoesLogger.warn("certificate_expiration_email_failed", {
            userId: user.id,
            error
          });
        }
      }

      const whatsappEvent = buildUnifiedEvent({
        source: "api",
        portal: "licitacheck-certidoes",
        eventType: "notification",
        title: "Alerta de vencimento de certidao",
        description: message,
        message,
        detectedCompany: true,
        detectedBy: "keyword",
        severity: daysUntil < 0 ? "critical" : daysUntil <= 7 ? "high" : "medium",
        sourceUrl: `${serverEnv.APP_BASE_URL}/ferramentas/habilitacao`,
        rawData: {
          cnpj: certidao.cnpj,
          tipo: certidao.tipo,
          level
        }
      });
      const whatsappResult = await sendWhatsappMonitoringAlert({
        event: whatsappEvent,
        userPhone: user.phone,
        userWhatsappNumber: user.whatsappNumber
      });
      if (whatsappResult.delivered > 0) {
        whatsapp += 1;
      }
    }
  }

  return {
    processed,
    notifications,
    emails,
    whatsapp
  };
}
