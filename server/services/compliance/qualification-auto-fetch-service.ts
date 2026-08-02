import type { DocumentCategory, SourceStatus, SourceType } from "@prisma/client";

import { cnpjToHash, formatCnpj, isValidCnpj } from "@/lib/cnpj";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import type { CertidaoResult } from "@/src/lib/certidoes/types";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { resolveBusinessProfileSnapshotByCnpj } from "@/server/services/account/user-business-profile-service";
import {
  consultarCertidoesEmpresa,
} from "@/server/services/certidoes/certidoes-engine";
import { companyCheckService } from "@/server/services/company-check-service";
import { fetchSicafCrcByCnpj, SICAF_CRC_URL } from "@/server/infra/clients/sicaf";
import {
  qualificationTrackedCategories,
  uploadCompanyQualificationDocument
} from "@/server/services/compliance/qualification-center-service";

type AutoFetchCategoryStatus = "FOUND" | "REQUIRES_UPLOAD";
type AutoFetchSource = SourceType | "BRASILAPI" | "MANUAL" | "RECEITA_PGFN" | "FGTS_CAIXA" | "CNDT_TST";

type AutoFetchCategoryResult = {
  category: DocumentCategory;
  categoryLabel: string;
  status: AutoFetchCategoryStatus;
  source: AutoFetchSource;
  summary: string;
  referenceUrl: string | null;
  persistedDocumentId: string | null;
};

type AutoFetchSourceResult = {
  source: AutoFetchSource;
  status: SourceStatus;
  summary: string;
  referenceUrl: string | null;
};

type AutoFetchEvidence = {
  category: DocumentCategory;
  source: AutoFetchSource;
  summary: string;
  referenceUrl: string | null;
  fileName: string;
  mimeType: string;
  content: Buffer;
  extractedText: string | null;
  issueDate: Date | null;
  expiryDate: Date | null;
};

type PersistedDocument = {
  documentId: string;
  category: DocumentCategory;
  originalName: string;
};

export type QualificationAutoFetchResult = {
  cnpj: string;
  checkedAt: string;
  sourceChecks: AutoFetchSourceResult[];
  categories: AutoFetchCategoryResult[];
  persisted: {
    documentCount: number;
    documents: PersistedDocument[];
  };
  workerResult: Awaited<ReturnType<typeof consultarCertidoesEmpresa>>;
};

function pickCompanyCnpj(
  input: { cnpj?: string | null; additionalCnpjs?: string[] | null } | null
) {
  if (!input) {
    return null;
  }

  const primary = typeof input.cnpj === "string" ? input.cnpj.trim() : "";
  if (primary.length > 0) {
    return primary;
  }

  for (const value of input.additionalCnpjs ?? []) {
    const normalized = typeof value === "string" ? value.trim() : "";
    if (normalized.length > 0) {
      return normalized;
    }
  }

  return null;
}

function sourceLink(source: AutoFetchSource) {
  if (source === "PNCP" || source === "BRASILAPI") {
    return "https://dadosabertos.compras.gov.br/modulo-fornecedor/1_consultarFornecedor";
  }

  if (source === "TCU") {
    return "https://certidoes-apf.apps.tcu.gov.br/";
  }

  if (source === "CEIS_CNEP") {
    return "https://portaldatransparencia.gov.br/sancoes/consulta?cadastro=1";
  }

  if (source === "SICAF") {
    return SICAF_CRC_URL;
  }

  if (source === "RECEITA_PGFN") {
    return "https://www.gov.br/receitafederal/pt-br/servicos/certidoes/emitir-certidao";
  }

  if (source === "CNDT_TST") {
    return "https://www.tst.jus.br/certidao1";
  }

  if (source === "FGTS_CAIXA") {
    return "https://consulta-crf.caixa.gov.br/";
  }

  return null;
}

function certidaoToCategory(certidao: CertidaoResult): DocumentCategory | null {
  if (certidao.tipo === "FEDERAL") return "CERTIDAO_FEDERAL";
  if (certidao.tipo === "FGTS") return "FGTS";
  if (certidao.tipo === "CNDT") return "CNDT";
  if (certidao.tipo === "ESTADUAL") return "CERTIDAO_ESTADUAL";
  if (certidao.tipo === "MUNICIPAL") return "CERTIDAO_MUNICIPAL";
  if (certidao.tipo === "FALENCIA") return "FALENCIA_CONCORDATA";
  return null;
}

function certidaoSource(certidao: CertidaoResult): AutoFetchSource {
  if (certidao.fonte === "RECEITA_PGFN") return "RECEITA_PGFN";
  if (certidao.fonte === "FGTS_CAIXA") return "FGTS_CAIXA";
  if (certidao.fonte === "CNDT_TST") return "CNDT_TST";
  if (certidao.fonte === "SICAF") return "SICAF";
  return "MANUAL";
}

function certidaoStatusToSourceStatus(certidao: CertidaoResult): SourceStatus {
  if (certidao.status === "OK") {
    return "CLEAR";
  }

  if (certidao.status === "IRREGULAR" || certidao.status === "VENCIDA") {
    return "ALERT";
  }

  if (certidao.status === "NAO_ENCONTRADO") {
    return "NOT_FOUND";
  }

  return "MANUAL_REVIEW";
}

async function persistEvidence(input: {
  userId: string;
  checkedAt: string;
  evidences: AutoFetchEvidence[];
}) {
  if (input.evidences.length === 0) {
    return {
      documents: [] as PersistedDocument[]
    };
  }

  const documents: PersistedDocument[] = [];
  for (const evidence of input.evidences) {
    try {
      const created = await uploadCompanyQualificationDocument({
        userId: input.userId,
        category: evidence.category,
        originalName: evidence.fileName,
        mimeType: evidence.mimeType,
        buffer: evidence.content,
        issueDate: evidence.issueDate,
        expiryDate: evidence.expiryDate
      });

      documents.push({
        documentId: created.id,
        category: evidence.category,
        originalName: evidence.fileName
      });
    } catch {
      continue;
    }
  }

  return {
    documents
  };
}

function buildBusinessProfileEvidence(input: {
  checkedAt: string;
  cnpj: string;
  companyName: string | null;
  tradeName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  locationCity: string | null;
  locationUf: string | null;
}) {
  const companyName = input.companyName || input.tradeName || "Nao informado";
  const text = [
    "Comprovante cadastral obtido automaticamente",
    `CNPJ: ${formatCnpj(input.cnpj)}`,
    `Razao social: ${companyName}`,
    `Nome fantasia: ${input.tradeName ?? "Nao informado"}`,
    `CNAE principal: ${input.primaryCnaeCode ?? "Nao informado"} - ${input.primaryCnaeDescription ?? "Nao informado"}`,
    `Cidade/UF: ${input.locationCity ?? "Nao informado"} / ${input.locationUf ?? "Nao informado"}`,
    `Coletado em: ${input.checkedAt}`
  ].join("\n");

  return {
    category: "CARTAO_CNPJ" as const,
    source: "BRASILAPI" as const,
    summary: "Cartao CNPJ gerado automaticamente a partir do cadastro empresarial.",
    referenceUrl: sourceLink("BRASILAPI"),
    fileName: `auto_cartao_cnpj_${cnpjToHash(input.cnpj)}.txt`,
    mimeType: "text/plain",
    content: Buffer.from(text, "utf-8"),
    extractedText: text,
    issueDate: new Date(),
    expiryDate: null
  };
}

function certidaoToCategoryResult(
  certidao: CertidaoResult,
  persistedByCategory: Map<DocumentCategory, string>
): AutoFetchCategoryResult | null {
  const category = certidaoToCategory(certidao);
  if (!category) {
    return null;
  }

  return {
    category,
    categoryLabel: DOCUMENT_CATEGORY_LABELS[category] ?? category,
    status: certidao.status === "OK" ? "FOUND" : "REQUIRES_UPLOAD",
    source: certidaoSource(certidao),
    summary: certidao.mensagem,
    referenceUrl: certidao.url_emissao ?? sourceLink(certidaoSource(certidao)),
    persistedDocumentId: persistedByCategory.get(category) ?? null
  };
}

function fallbackCategoryStatus(
  category: DocumentCategory
): AutoFetchCategoryResult {
  return {
    category,
    categoryLabel: DOCUMENT_CATEGORY_LABELS[category] ?? category,
    status: "REQUIRES_UPLOAD",
    source: "MANUAL",
    summary:
      "Envie o documento em PDF para validacao automatica ou conclua a emissao assistida no portal oficial correspondente.",
    referenceUrl: null,
    persistedDocumentId: null
  };
}

export async function runQualificationAutoFetch(input: {
  userId: string;
}): Promise<QualificationAutoFetchResult> {
  const profile = await prisma.userBusinessProfile.findUnique({
    where: {
      userId: input.userId
    },
    select: {
      cnpj: true,
      additionalCnpjs: true,
      companyName: true,
      tradeName: true
    }
  });
  const cnpj = pickCompanyCnpj(profile);

  if (!cnpj) {
    throw new AppError({
      message: "CNPJ não encontrado no cadastro da empresa. Atualize o cadastro para busca automática.",
      code: "QUALIFICATION_AUTO_FETCH_CNPJ_MISSING",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (!isValidCnpj(cnpj)) {
    throw new AppError({
      message: "CNPJ informado no cadastro está inválido. Corrija para executar a busca automática.",
      code: "QUALIFICATION_AUTO_FETCH_CNPJ_INVALID",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const [checkResult, businessSnapshot, sicaf] = await Promise.all([
    companyCheckService.run(cnpj),
    resolveBusinessProfileSnapshotByCnpj(cnpj).catch(() => null),
    fetchSicafCrcByCnpj(cnpj)
  ]);

  const checkedAt = new Date().toISOString();
  const workerResult = await consultarCertidoesEmpresa({
    cnpj,
    empresa:
      businessSnapshot?.companyName ??
      businessSnapshot?.tradeName ??
      profile?.companyName ??
      profile?.tradeName ??
      undefined,
    estado: businessSnapshot?.locationUf ?? undefined,
    municipio: businessSnapshot?.locationCity ?? undefined
  });

  const evidences: AutoFetchEvidence[] = [];
  if (businessSnapshot) {
    evidences.push(
      buildBusinessProfileEvidence({
        checkedAt,
        cnpj,
        companyName: businessSnapshot.companyName ?? null,
        tradeName: businessSnapshot.tradeName ?? null,
        primaryCnaeCode: businessSnapshot.primaryCnaeCode ?? null,
        primaryCnaeDescription: businessSnapshot.primaryCnaeDescription ?? null,
        locationCity: businessSnapshot.locationCity ?? null,
        locationUf: businessSnapshot.locationUf ?? null
      })
    );
  }

  if (sicaf.reportPdf?.byteLength) {
    for (const certidao of workerResult.certidoes) {
      const category = certidaoToCategory(certidao);
      if (!category || certidao.status === "OK") {
        continue;
      }

      evidences.push({
        category,
        source: "SICAF",
        summary:
          "CRC do SICAF coletado automaticamente como evidencia complementar. Use este arquivo para conferencias internas e preferencialmente anexe a certidao oficial especifica quando disponivel.",
        referenceUrl: SICAF_CRC_URL,
        fileName: `auto_sicaf_crc_${cnpjToHash(cnpj)}_${category.toLowerCase()}.pdf`,
        mimeType: "application/pdf",
        content: sicaf.reportPdf,
        extractedText: null,
        issueDate: new Date(),
        expiryDate: null
      });
    }
  }

  const persisted = await persistEvidence({
    userId: input.userId,
    checkedAt,
    evidences
  });

  const persistedByCategory = new Map<DocumentCategory, string>();
  for (const row of persisted.documents) {
    if (!persistedByCategory.has(row.category)) {
      persistedByCategory.set(row.category, row.documentId);
    }
  }

  const sourceChecks = [
    ...checkResult.publicSources.map((item) => ({
      source: item.source,
      status: item.status,
      summary: item.summary,
      referenceUrl: sourceLink(item.source)
    })),
    {
      source: "SICAF" as const,
      status: sicaf.status,
      summary: sicaf.summary,
      referenceUrl: sicaf.referenceUrl
    },
    {
      source: "BRASILAPI" as const,
      status: businessSnapshot ? ("CLEAR" as SourceStatus) : ("MANUAL_REVIEW" as SourceStatus),
      summary: businessSnapshot
        ? "Cadastro empresarial obtido automaticamente para apoiar o cartao CNPJ."
        : "Nao foi possivel obter cadastro empresarial automaticamente nesta tentativa.",
      referenceUrl: sourceLink("BRASILAPI")
    },
    ...workerResult.certidoes.map((certidao) => ({
      source: certidaoSource(certidao),
      status: certidaoStatusToSourceStatus(certidao),
      summary: certidao.mensagem,
      referenceUrl: certidao.url_emissao ?? sourceLink(certidaoSource(certidao))
    }))
  ];

  const sourceUniq = new Map<string, AutoFetchSourceResult>();
  for (const source of sourceChecks) {
    sourceUniq.set(`${source.source}:${source.status}:${source.referenceUrl ?? ""}`, source);
  }

  const categoryMap = new Map<DocumentCategory, AutoFetchCategoryResult>();
  for (const certidao of workerResult.certidoes) {
    const mapped = certidaoToCategoryResult(certidao, persistedByCategory);
    if (mapped) {
      categoryMap.set(mapped.category, mapped);
    }
  }

  if (persistedByCategory.has("CARTAO_CNPJ")) {
    categoryMap.set("CARTAO_CNPJ", {
      category: "CARTAO_CNPJ",
      categoryLabel: DOCUMENT_CATEGORY_LABELS.CARTAO_CNPJ,
      status: "FOUND",
      source: "BRASILAPI",
      summary: "Cartao CNPJ gerado automaticamente a partir do cadastro empresarial.",
      referenceUrl: sourceLink("BRASILAPI"),
      persistedDocumentId: persistedByCategory.get("CARTAO_CNPJ") ?? null
    });
  }

  const categories = qualificationTrackedCategories.map((category) => {
    const existing = categoryMap.get(category);
    if (existing) {
      return existing;
    }

    const fallback = fallbackCategoryStatus(category);
    fallback.persistedDocumentId = persistedByCategory.get(category) ?? null;
    return fallback;
  });

  return {
    cnpj: formatCnpj(cnpj),
    checkedAt,
    sourceChecks: [...sourceUniq.values()],
    categories,
    persisted: {
      documentCount: persisted.documents.length,
      documents: persisted.documents
    },
    workerResult
  };
}
