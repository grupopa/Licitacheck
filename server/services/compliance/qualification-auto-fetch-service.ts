import type {
  DocumentCategory,
  ExtractionStatus,
  SourceStatus,
  SourceType
} from "@prisma/client";

import { formatCnpj, isValidCnpj } from "@/lib/cnpj";
import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { resolveBusinessProfileSnapshotByCnpj } from "@/server/services/account/user-business-profile-service";
import { companyCheckService } from "@/server/services/company-check-service";
import { qualificationTrackedCategories } from "@/server/services/compliance/qualification-center-service";
import { fileStorage } from "@/server/services/storage/file-storage";

type AutoFetchCategoryStatus = "FOUND" | "REQUIRES_UPLOAD" | "UNAVAILABLE";
type AutoFetchSource = SourceType | "BRASILAPI" | "MANUAL";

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
    analysisId: string | null;
    documentCount: number;
    documents: PersistedDocument[];
  };
};

const SICAF_CRC_URL =
  "https://www3.comprasnet.gov.br/sicaf-web/public/pages/consultas/consultarCRC.jsf";
const SICAF_HCAPTCHA_SITEKEY = "3a6ab5a4-9b2c-4a9e-991a-f05c799e1e00";
const sicafCoveredCategories: DocumentCategory[] = [
  "CERTIDAO_FEDERAL",
  "CERTIDAO_ESTADUAL",
  "CERTIDAO_MUNICIPAL",
  "FGTS",
  "CNDT"
];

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

  return null;
}

function parseMessages(html: string) {
  return [...html.matchAll(/summary:"((?:\\.|[^"\\])*)"/g)]
    .map((entry) =>
      entry[1]
        .replace(/\\u([0-9A-Fa-f]{4})/g, (_, hex) => String.fromCharCode(Number.parseInt(hex, 16)))
        .replaceAll("\\n", " ")
        .replaceAll('\\"', '"')
        .trim()
    )
    .filter((message) => message.length > 0);
}

function extractValue(html: string, pattern: RegExp) {
  const match = pattern.exec(html);
  return match?.[1]?.trim() || null;
}

function hasCaptchaError(messages: string[]) {
  return messages.some((message) => /captcha.+nao foi validado/i.test(message));
}

function hasNotFound(messages: string[]) {
  return messages.some((message) =>
    /(nao encontrado|nao foi encontrado|nao localizado|inexistente)/i.test(message)
  );
}

async function solve2Captcha(sitekey: string) {
  const apiKey = serverEnv.monitoringCaptchaApiKey;
  if (!apiKey) {
    return {
      token: null,
      summary:
        "MONITORING_CAPTCHA_API_KEY nao configurada. A consulta automatica no SICAF exige 2captcha."
    };
  }

  try {
    const created = await fetch("https://2captcha.com/in.php", {
      method: "POST",
      headers: {
        "Content-Type": "application/x-www-form-urlencoded;charset=UTF-8"
      },
      body: new URLSearchParams({
        key: apiKey,
        method: "hcaptcha",
        sitekey,
        pageurl: SICAF_CRC_URL,
        json: "1"
      }).toString(),
      cache: "no-store"
    });
    const createdPayload = (await created.json().catch(() => null)) as
      | { status?: number; request?: string }
      | null;

    if (createdPayload?.status !== 1 || !createdPayload.request) {
      return {
        token: null,
        summary: "2captcha nao aceitou a tarefa de captcha para o SICAF."
      };
    }

    for (let i = 0; i < 24; i += 1) {
      await new Promise<void>((resolve) => setTimeout(resolve, 5_000));
      const resultUrl = new URL("https://2captcha.com/res.php");
      resultUrl.searchParams.set("key", apiKey);
      resultUrl.searchParams.set("action", "get");
      resultUrl.searchParams.set("id", createdPayload.request);
      resultUrl.searchParams.set("json", "1");
      const result = await fetch(resultUrl.toString(), {
        method: "GET",
        cache: "no-store"
      });
      const resultPayload = (await result.json().catch(() => null)) as
        | { status?: number; request?: string }
        | null;

      if (resultPayload?.status === 0 && resultPayload.request === "CAPCHA_NOT_READY") {
        continue;
      }

      if (resultPayload?.status === 1 && resultPayload.request) {
        return {
          token: resultPayload.request,
          summary: "Captcha resolvido automaticamente via 2captcha."
        };
      }

      return {
        token: null,
        summary: "2captcha retornou erro na resolucao do captcha do SICAF."
      };
    }

    return {
      token: null,
      summary: "Timeout aguardando resposta do 2captcha para o SICAF."
    };
  } catch {
    return {
      token: null,
      summary: "Falha de rede ao consultar 2captcha."
    };
  }
}

async function requestSicafCrc(cnpj: string) {
  let cookie = "";
  const request = async (url: string, method: "GET" | "POST", body?: string) => {
    const response = await fetch(url, {
      method,
      headers: {
        accept:
          "text/html,application/xhtml+xml,application/xml;q=0.9,application/pdf,*/*;q=0.8",
        ...(method === "POST"
          ? { "content-type": "application/x-www-form-urlencoded" }
          : undefined),
        ...(cookie ? { cookie } : undefined)
      },
      body,
      cache: "no-store"
    });
    const setCookie = response.headers.get("set-cookie");
    if (setCookie) {
      cookie = setCookie.split(";")[0]?.trim() ?? cookie;
    }
    return response;
  };

  try {
    const first = await request(SICAF_CRC_URL, "GET");
    if (!first.ok) {
      return {
        source: "SICAF" as const,
        status: "MANUAL_REVIEW" as SourceStatus,
        summary: "Portal SICAF indisponivel para consulta automatica no momento.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null as Buffer | null
      };
    }

    const firstHtml = await first.text();
    const action = extractValue(firstHtml, /<form id="f"[^>]*action="([^"]+)"/i);
    const viewState = extractValue(
      firstHtml,
      /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i
    );
    const sitekey =
      extractValue(firstHtml, /sitekey:\s*'([^']+)'/i) ?? SICAF_HCAPTCHA_SITEKEY;

    if (!action || !viewState) {
      return {
        source: "SICAF" as const,
        status: "MANUAL_REVIEW" as SourceStatus,
        summary: "Falha ao interpretar o formulario do SICAF.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null as Buffer | null
      };
    }

    const actionUrl = new URL(action, SICAF_CRC_URL).toString();
    const captcha = await solve2Captcha(sitekey);
    if (!captcha.token) {
      return {
        source: "SICAF" as const,
        status: "MANUAL_REVIEW" as SourceStatus,
        summary: captcha.summary,
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null as Buffer | null
      };
    }

    const cnpjMasked = formatCnpj(cnpj);
    const submitBody = new URLSearchParams({
      f: "f",
      "f:j_idt47:tipoPessoaPesquisa": "PESSOA_JURIDICA",
      "f:j_idt47:cnpjPesquisa": cnpjMasked,
      "h-captcha-response": captcha.token,
      "g-recaptcha-response": captcha.token,
      "f:j_idt47:btnCarregarDadosRelatorio": "f:j_idt47:btnCarregarDadosRelatorio",
      "javax.faces.ViewState": viewState
    }).toString();

    const submitted = await request(actionUrl, "POST", submitBody);
    const submittedHtml = await submitted.text();
    const submittedMessages = parseMessages(submittedHtml);

    if (hasCaptchaError(submittedMessages)) {
      return {
        source: "SICAF" as const,
        status: "MANUAL_REVIEW" as SourceStatus,
        summary: "SICAF rejeitou o captcha automaticamente.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null as Buffer | null
      };
    }

    if (hasNotFound(submittedMessages)) {
      return {
        source: "SICAF" as const,
        status: "NOT_FOUND" as SourceStatus,
        summary: "CNPJ nao localizado na consulta CRC do SICAF.",
        referenceUrl: SICAF_CRC_URL,
        reportPdf: null as Buffer | null
      };
    }

    const nextViewState =
      extractValue(submittedHtml, /name="javax\.faces\.ViewState"[^>]*value="([^"]+)"/i) ??
      viewState;
    const reportBody = new URLSearchParams({
      f: "f",
      "f:j_idt47:tipoPessoaPesquisa": "PESSOA_JURIDICA",
      "f:j_idt47:cnpjPesquisa": cnpjMasked,
      "f:j_idt140:abrirRelatorio": "f:j_idt140:abrirRelatorio",
      "javax.faces.ViewState": nextViewState
    }).toString();

    const report = await request(actionUrl, "POST", reportBody);
    const contentType = (report.headers.get("content-type") ?? "").toLowerCase();
    const disposition = (report.headers.get("content-disposition") ?? "").toLowerCase();
    if (contentType.includes("application/pdf") || disposition.includes(".pdf")) {
      const reportPdf = Buffer.from(await report.arrayBuffer());
      if (reportPdf.byteLength > 0) {
        return {
          source: "SICAF" as const,
          status: "CLEAR" as SourceStatus,
          summary: "CRC do SICAF obtido automaticamente.",
          referenceUrl: SICAF_CRC_URL,
          reportPdf
        };
      }
    }

    return {
      source: "SICAF" as const,
      status: "MANUAL_REVIEW" as SourceStatus,
      summary:
        "Consulta SICAF concluida sem arquivo CRC. Realize validacao manual e upload.",
      referenceUrl: SICAF_CRC_URL,
      reportPdf: null as Buffer | null
    };
  } catch {
    return {
      source: "SICAF" as const,
      status: "MANUAL_REVIEW" as SourceStatus,
      summary: "Falha tecnica na consulta automatica do SICAF.",
      referenceUrl: SICAF_CRC_URL,
      reportPdf: null as Buffer | null
    };
  }
}

async function resolveTargetAnalysisId(userId: string, requestedAnalysisId?: string | null) {
  if (requestedAnalysisId) {
    const requested = await prisma.analysis.findFirst({
      where: {
        id: requestedAnalysisId,
        userId
      },
      select: {
        id: true
      }
    });

    if (!requested) {
      throw new AppError({
        message: "Analise selecionada nao encontrada para sua conta.",
        code: "QUALIFICATION_AUTO_FETCH_ANALYSIS_NOT_FOUND",
        statusCode: 404,
        exposeMessage: true
      });
    }

    return requested.id;
  }

  const latest = await prisma.analysis.findFirst({
    where: {
      userId
    },
    orderBy: {
      updatedAt: "desc"
    },
    select: {
      id: true
    }
  });

  return latest?.id ?? null;
}

async function persistEvidence(input: {
  userId: string;
  checkedAt: string;
  analysisId?: string | null;
  evidences: AutoFetchEvidence[];
}) {
  const analysisId = await resolveTargetAnalysisId(input.userId, input.analysisId);
  if (!analysisId || input.evidences.length === 0) {
    return {
      analysisId,
      documents: [] as PersistedDocument[]
    };
  }

  const documents: PersistedDocument[] = [];
  for (const evidence of input.evidences) {
    let storagePath: string | null = null;
    try {
      const savedFile = await fileStorage.save({
        analysisId,
        originalName: evidence.fileName,
        buffer: evidence.content
      });
      storagePath = savedFile.storagePath;
      const extractionStatus: ExtractionStatus =
        evidence.extractedText && evidence.extractedText.trim().length > 0
          ? "EXTRACTED"
          : "MANUAL_REVIEW";
      const notes = [
        `AUTO_FETCH:${evidence.source}`,
        `Coletado automaticamente em ${input.checkedAt}.`,
        evidence.referenceUrl ? `Fonte: ${evidence.referenceUrl}` : "",
        "Validacao manual: PENDENTE",
        "Nota interna: Documento coletado automaticamente. Conferir validade e aderencia."
      ]
        .filter(Boolean)
        .join(" | ");

      const created = await prisma.uploadedDocument.create({
        data: {
          analysisId,
          originalName: evidence.fileName,
          storagePath: savedFile.storagePath,
          mimeType: evidence.mimeType,
          bucket: "QUALIFICACAO",
          category: evidence.category,
          extractionStatus,
          classificationConfidence: 1,
          extractedText: evidence.extractedText,
          parsedIssueDate: evidence.issueDate,
          parsedExpiryDate: evidence.expiryDate,
          unreadable: false,
          fileSizeBytes: evidence.content.byteLength,
          notes
        },
        select: {
          id: true,
          category: true,
          originalName: true
        }
      });

      documents.push({
        documentId: created.id,
        category: created.category,
        originalName: created.originalName
      });
    } catch {
      if (storagePath) {
        await fileStorage.remove(storagePath).catch(() => undefined);
      }
    }
  }

  return {
    analysisId,
    documents
  };
}

function fallbackCategoryStatus(
  category: DocumentCategory,
  sourceByType: Map<AutoFetchSource, AutoFetchSourceResult>
) {
  const categoryLabel = DOCUMENT_CATEGORY_LABELS[category] ?? category;
  const sicaf = sourceByType.get("SICAF");

  if (
    category === "CERTIDAO_FEDERAL" ||
    category === "CERTIDAO_ESTADUAL" ||
    category === "CERTIDAO_MUNICIPAL" ||
    category === "FGTS" ||
    category === "CNDT" ||
    category === "FALENCIA_CONCORDATA"
  ) {
    return {
      category,
      categoryLabel,
      status: sicaf?.status === "MANUAL_REVIEW" ? "UNAVAILABLE" : "REQUIRES_UPLOAD",
      source: sicaf ? "SICAF" : "MANUAL",
      summary:
        "Documento exige upload manual com data de validade quando nao encontrado automaticamente.",
      referenceUrl: sourceLink("SICAF"),
      persistedDocumentId: null
    } satisfies AutoFetchCategoryResult;
  }

  return {
    category,
    categoryLabel,
    status: "REQUIRES_UPLOAD",
    source: "MANUAL",
    summary: "Categoria sem fonte automatica. Envie documento manualmente.",
    referenceUrl: null,
    persistedDocumentId: null
  } satisfies AutoFetchCategoryResult;
}

export async function runQualificationAutoFetch(input: {
  userId: string;
  analysisId?: string | null;
}): Promise<QualificationAutoFetchResult> {
  const profile = await prisma.userBusinessProfile.findUnique({
    where: {
      userId: input.userId
    },
    select: {
      cnpj: true,
      additionalCnpjs: true
    }
  });
  const cnpj = pickCompanyCnpj(profile);

  if (!cnpj) {
    throw new AppError({
      message: "CNPJ nao encontrado no cadastro da empresa. Atualize o cadastro para busca automatica.",
      code: "QUALIFICATION_AUTO_FETCH_CNPJ_MISSING",
      statusCode: 400,
      exposeMessage: true
    });
  }

  if (!isValidCnpj(cnpj)) {
    throw new AppError({
      message: "CNPJ informado no cadastro esta invalido. Corrija para executar a busca automatica.",
      code: "QUALIFICATION_AUTO_FETCH_CNPJ_INVALID",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const [checkResult, businessSnapshot, sicaf] = await Promise.all([
    companyCheckService.run(cnpj),
    resolveBusinessProfileSnapshotByCnpj(cnpj).catch(() => null),
    requestSicafCrc(cnpj)
  ]);
  const checkedAt = new Date().toISOString();
  const sourceByType = new Map<AutoFetchSource, AutoFetchSourceResult>(
    checkResult.publicSources.map((item) => [
      item.source,
      {
        source: item.source,
        status: item.status,
        summary: item.summary,
        referenceUrl: sourceLink(item.source)
      }
    ])
  );
  sourceByType.set("SICAF", {
    source: "SICAF",
    status: sicaf.status,
    summary: sicaf.summary,
    referenceUrl: sicaf.referenceUrl
  });
  sourceByType.set("BRASILAPI", {
    source: "BRASILAPI",
    status: businessSnapshot ? "CLEAR" : "MANUAL_REVIEW",
    summary: businessSnapshot
      ? "Cadastro empresarial obtido automaticamente para cartao CNPJ."
      : "Nao foi possivel obter cartao CNPJ automaticamente.",
    referenceUrl: sourceLink("BRASILAPI")
  });

  const evidences: AutoFetchEvidence[] = [];
  if (businessSnapshot) {
    const companyName =
      businessSnapshot.companyName || businessSnapshot.tradeName || "Nao informado";
    const text = [
      "Comprovante cadastral obtido automaticamente",
      `CNPJ: ${formatCnpj(cnpj)}`,
      `Razao social: ${companyName}`,
      `Nome fantasia: ${businessSnapshot.tradeName ?? "Nao informado"}`,
      `CNAE principal: ${businessSnapshot.primaryCnaeCode ?? "Nao informado"} - ${businessSnapshot.primaryCnaeDescription ?? "Nao informado"}`,
      `Cidade/UF: ${businessSnapshot.locationCity ?? "Nao informado"} / ${businessSnapshot.locationUf ?? "Nao informado"}`,
      `Coletado em: ${checkedAt}`
    ].join("\n");
    evidences.push({
      category: "CARTAO_CNPJ",
      source: "BRASILAPI",
      summary: "Cartao CNPJ gerado automaticamente a partir do cadastro empresarial.",
      referenceUrl: sourceLink("BRASILAPI"),
      fileName: `auto_cartao_cnpj_${cnpj}.txt`,
      mimeType: "text/plain",
      content: Buffer.from(text, "utf-8"),
      extractedText: text,
      issueDate: new Date(),
      expiryDate: null
    });
  }

  if (sicaf.reportPdf && sicaf.reportPdf.byteLength > 0) {
    for (const category of sicafCoveredCategories) {
      evidences.push({
        category,
        source: "SICAF",
        summary: "CRC do SICAF coletado automaticamente para validar regularidade.",
        referenceUrl: SICAF_CRC_URL,
        fileName: `auto_sicaf_crc_${cnpj}_${category.toLowerCase()}.pdf`,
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
    analysisId: input.analysisId,
    evidences
  });
  const evidenceByCategory = new Map<DocumentCategory, AutoFetchEvidence>();
  for (const evidence of evidences) {
    if (qualificationTrackedCategories.includes(evidence.category)) {
      evidenceByCategory.set(evidence.category, evidence);
    }
  }
  const persistedByCategory = new Map<DocumentCategory, string>();
  for (const row of persisted.documents) {
    if (!persistedByCategory.has(row.category)) {
      persistedByCategory.set(row.category, row.documentId);
    }
  }
  const categories = qualificationTrackedCategories.map((category) => {
    const automaticEvidence = evidenceByCategory.get(category);
    if (automaticEvidence) {
      return {
        category,
        categoryLabel: DOCUMENT_CATEGORY_LABELS[category] ?? category,
        status: "FOUND",
        source: automaticEvidence.source,
        summary: automaticEvidence.summary,
        referenceUrl: automaticEvidence.referenceUrl,
        persistedDocumentId: persistedByCategory.get(category) ?? null
      } satisfies AutoFetchCategoryResult;
    }

    return {
      ...fallbackCategoryStatus(category, sourceByType),
      persistedDocumentId: persistedByCategory.get(category) ?? null
    } satisfies AutoFetchCategoryResult;
  });
  const sourceChecks = [...sourceByType.values()].sort((left, right) => {
    const order: AutoFetchSource[] = ["BRASILAPI", "PNCP", "TCU", "CEIS_CNEP", "SICAF"];
    return order.indexOf(left.source) - order.indexOf(right.source);
  });

  return {
    cnpj: formatCnpj(cnpj),
    checkedAt,
    sourceChecks,
    categories,
    persisted: {
      analysisId: persisted.analysisId,
      documentCount: persisted.documents.length,
      documents: persisted.documents
    }
  };
}
