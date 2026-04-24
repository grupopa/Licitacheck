import type { DocumentCategory } from "@prisma/client";
import {
  FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT,
  REQUIREMENT_RULES
} from "@/server/services/procurement/procurement-rules";

import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import { normalizeSearchText } from "@/lib/text";
import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import {
  buildDocumentOperationalNotes,
  parseDocumentOperationalMetadata,
  type QualificationValidationStatus
} from "@/server/services/compliance/document-operational-metadata";
import { syncCertidaoEmpresaFromUploadedDocument } from "@/server/services/certidoes/certidoes-engine";

type ChecklistStatus = "OK" | "ATENCAO" | "VENCIDO" | "FALTANTE";
type ReadinessLevel = "OK" | "ATENCAO" | "CRITICO" | "PENDENTE";

export type QualificationDocumentRow = {
  id: string;
  analysisId: string;
  caseName: string;
  agency: string;
  category: DocumentCategory;
  categoryLabel: string;
  originalName: string;
  issueDate: string | null;
  expiryDate: string | null;
  uploadedAt: string;
  status: Exclude<ChecklistStatus, "FALTANTE">;
  daysUntilExpiry: number | null;
  validationStatus: QualificationValidationStatus;
  internalNote: string | null;
  notes: string | null;
};

export type QualificationChecklistRow = {
  key: string;
  label: string;
  categories: DocumentCategory[];
  status: ChecklistStatus;
  documentId: string | null;
  documentName: string | null;
  expiryDate: string | null;
  daysUntilExpiry: number | null;
  validationStatus: QualificationValidationStatus | null;
};

export type QualificationReadinessRow = {
  category: DocumentCategory;
  categoryLabel: string;
  status: ChecklistStatus;
  reason: string;
  documentId: string | null;
  documentName: string | null;
  expiryDate: string | null;
  daysUntilExpiry: number | null;
  validationStatus: QualificationValidationStatus | null;
};

export type QualificationReadinessSummary = {
  analysisId: string;
  readinessScore: number | null;
  level: ReadinessLevel;
  requiredCount: number;
  okCount: number;
  attentionCount: number;
  expiredCount: number;
  missingCount: number;
  missingCategories: string[];
  expiringCategories: string[];
  rows: QualificationReadinessRow[];
};

export type QualificationCenterSnapshot = {
  company: {
    cnpj: string | null;
    companyName: string | null;
    tradeName: string | null;
  };
  analysisOptions: Array<{
    analysisId: string;
    caseName: string;
    agency: string;
  }>;
  counters: {
    totalDocuments: number;
    expiringToday: number;
    expiringNext7Days: number;
    expired: number;
    attention: number;
  };
  trafficLight: {
    status: ReadinessLevel;
    label: string;
  };
  checklist: QualificationChecklistRow[];
  documents: QualificationDocumentRow[];
  readinessByAnalysis: QualificationReadinessSummary | null;
};

export const qualificationTrackedCategories: DocumentCategory[] = [
  "CERTIDAO_FEDERAL",
  "CERTIDAO_ESTADUAL",
  "CERTIDAO_MUNICIPAL",
  "FGTS",
  "CNDT",
  "FALENCIA_CONCORDATA",
  "CONTRATO_SOCIAL",
  "BALANCO_PATRIMONIAL",
  "DECLARACAO",
  "ATESTADO_CAPACIDADE_TECNICA",
  "CARTAO_CNPJ"
];

const qualificationChecklistCatalog: Array<{
  key: string;
  label: string;
  categories: DocumentCategory[];
}> = [
  { key: "cnd_federal", label: "CND Federal", categories: ["CERTIDAO_FEDERAL"] },
  { key: "fgts", label: "FGTS", categories: ["FGTS"] },
  { key: "trabalhista", label: "Trabalhista (CNDT)", categories: ["CNDT"] },
  { key: "estadual", label: "Estadual", categories: ["CERTIDAO_ESTADUAL"] },
  { key: "municipal", label: "Municipal", categories: ["CERTIDAO_MUNICIPAL"] },
  {
    key: "falencia_concordata",
    label: "Falencia e concordata",
    categories: ["FALENCIA_CONCORDATA"]
  },
  { key: "contrato_social", label: "Contrato social", categories: ["CONTRATO_SOCIAL"] },
  { key: "balanco", label: "Balanco", categories: ["BALANCO_PATRIMONIAL"] },
  { key: "procuracoes", label: "Procuracoes/Declaracoes", categories: ["DECLARACAO"] },
  {
    key: "complementares",
    label: "Documentos complementares",
    categories: ["ATESTADO_CAPACIDADE_TECNICA", "CARTAO_CNPJ"]
  }
];

function toIso(value: Date | null | undefined) {
  return value ? value.toISOString() : null;
}

function pickCompanyCnpj(input: {
  cnpj?: string | null;
  additionalCnpjs?: string[] | null;
} | null) {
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

function startOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(0, 0, 0, 0);
  return copy;
}

function endOfDay(date: Date) {
  const copy = new Date(date);
  copy.setHours(23, 59, 59, 999);
  return copy;
}

function addDays(date: Date, days: number) {
  const copy = new Date(date);
  copy.setDate(copy.getDate() + days);
  return copy;
}

function toDaysUntil(date: Date, now: Date) {
  return Math.ceil((date.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

function resolveDocumentStatus(input: {
  expiryDate: Date | null;
  validationStatus: QualificationValidationStatus;
  now: Date;
}): Exclude<ChecklistStatus, "FALTANTE"> {
  if (input.expiryDate && input.expiryDate.getTime() < input.now.getTime()) {
    return "VENCIDO";
  }

  if (input.validationStatus === "REJEITADO") {
    return "ATENCAO";
  }

  if (!input.expiryDate) {
    return "ATENCAO";
  }

  const daysUntilExpiry = toDaysUntil(input.expiryDate, input.now);
  if (daysUntilExpiry <= 7) {
    return "ATENCAO";
  }

  return "OK";
}

function resolveTrafficLight(input: {
  expired: number;
  attention: number;
  missing: number;
}): QualificationCenterSnapshot["trafficLight"] {
  if (input.expired > 0 || input.missing > 0) {
    return {
      status: "CRITICO",
      label: "Critico"
    };
  }

  if (input.attention > 0) {
    return {
      status: "ATENCAO",
      label: "Atencao"
    };
  }

  return {
    status: "OK",
    label: "OK"
  };
}

function buildChecklist(
  documentsByCategory: Map<DocumentCategory, QualificationDocumentRow>
): QualificationChecklistRow[] {
  return qualificationChecklistCatalog.map((item) => {
    const latestDocument = item.categories
      .map((category) => documentsByCategory.get(category) ?? null)
      .filter((row): row is QualificationDocumentRow => Boolean(row))
      .sort((left, right) => new Date(right.uploadedAt).getTime() - new Date(left.uploadedAt).getTime())[0];

    if (!latestDocument) {
      return {
        key: item.key,
        label: item.label,
        categories: item.categories,
        status: "FALTANTE",
        documentId: null,
        documentName: null,
        expiryDate: null,
        daysUntilExpiry: null,
        validationStatus: null
      };
    }

    return {
      key: item.key,
      label: item.label,
      categories: item.categories,
      status: latestDocument.status,
      documentId: latestDocument.id,
      documentName: latestDocument.originalName,
      expiryDate: latestDocument.expiryDate,
      daysUntilExpiry: latestDocument.daysUntilExpiry,
      validationStatus: latestDocument.validationStatus
    };
  });
}

function resolveRequiredCategories(requirements: Array<{
  category: keyof typeof FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT;
  title: string;
  description: string;
}>) {
  const categorySet = new Set<DocumentCategory>();

  for (const requirement of requirements) {
    for (const category of FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT[requirement.category] ?? []) {
      if (qualificationTrackedCategories.includes(category)) {
        categorySet.add(category);
      }
    }

    const normalizedRequirement = normalizeSearchText(
      `${requirement.title} ${requirement.description}`
    );

    for (const rule of REQUIREMENT_RULES) {
      const hasMatch = rule.editalSignals.some((signal) =>
        normalizedRequirement.includes(normalizeSearchText(signal))
      );

      if (!hasMatch) {
        continue;
      }

      for (const category of rule.expectedCategories) {
        if (qualificationTrackedCategories.includes(category)) {
          categorySet.add(category);
        }
      }
    }
  }

  return [...categorySet];
}

function resolveReadinessStatus(
  row: QualificationDocumentRow | null
): ChecklistStatus {
  if (!row) {
    return "FALTANTE";
  }

  return row.status;
}

function buildReadinessSummary(input: {
  analysisId: string;
  requiredCategories: DocumentCategory[];
  documentsByCategory: Map<DocumentCategory, QualificationDocumentRow>;
}): QualificationReadinessSummary {
  const rows: QualificationReadinessRow[] = input.requiredCategories.map((category) => {
    const row = input.documentsByCategory.get(category) ?? null;
    const status = resolveReadinessStatus(row);
    const reason =
      status === "FALTANTE"
        ? "Documento obrigatorio ausente para este edital."
        : status === "VENCIDO"
          ? "Documento localizado, mas vencido."
          : status === "ATENCAO"
            ? "Documento localizado com atencao operacional."
            : "Documento apto para a janela atual.";

    return {
      category,
      categoryLabel: DOCUMENT_CATEGORY_LABELS[category] ?? category,
      status,
      reason,
      documentId: row?.id ?? null,
      documentName: row?.originalName ?? null,
      expiryDate: row?.expiryDate ?? null,
      daysUntilExpiry: row?.daysUntilExpiry ?? null,
      validationStatus: row?.validationStatus ?? null
    };
  });

  if (rows.length === 0) {
    return {
      analysisId: input.analysisId,
      readinessScore: null,
      level: "PENDENTE",
      requiredCount: 0,
      okCount: 0,
      attentionCount: 0,
      expiredCount: 0,
      missingCount: 0,
      missingCategories: [],
      expiringCategories: [],
      rows
    };
  }

  const okCount = rows.filter((row) => row.status === "OK").length;
  const attentionCount = rows.filter((row) => row.status === "ATENCAO").length;
  const expiredCount = rows.filter((row) => row.status === "VENCIDO").length;
  const missingCount = rows.filter((row) => row.status === "FALTANTE").length;
  const weightedPoints = okCount + attentionCount * 0.5;
  const readinessScore = Math.round((weightedPoints / rows.length) * 100);
  const level: ReadinessLevel =
    expiredCount > 0 || missingCount > 0
      ? "CRITICO"
      : attentionCount > 0
        ? "ATENCAO"
        : "OK";

  return {
    analysisId: input.analysisId,
    readinessScore,
    level,
    requiredCount: rows.length,
    okCount,
    attentionCount,
    expiredCount,
    missingCount,
    missingCategories: rows
      .filter((row) => row.status === "FALTANTE")
      .map((row) => row.categoryLabel),
    expiringCategories: rows
      .filter((row) => row.status === "ATENCAO")
      .map((row) => row.categoryLabel),
    rows
  };
}

export async function getQualificationCenterSnapshot(input: {
  userId: string;
  analysisId?: string | null;
  category?: DocumentCategory | "ALL";
  status?: ChecklistStatus | "ALL";
  expiryWindow?: "ALL" | "HOJE" | "PROXIMOS_7_DIAS" | "VENCIDAS";
  search?: string;
}) {
  const now = new Date();
  const todayStart = startOfDay(now);
  const todayEnd = endOfDay(now);
  const sevenDaysAhead = endOfDay(addDays(todayStart, 7));
  const normalizedSearch = normalizeSearchText(input.search ?? "");

  const [profile, documentRows, analysisRows] = await Promise.all([
    prisma.userBusinessProfile.findUnique({
      where: {
        userId: input.userId
      },
      select: {
        cnpj: true,
        additionalCnpjs: true,
        companyName: true,
        tradeName: true
      }
    }),
    prisma.uploadedDocument.findMany({
      where: {
        analysis: {
          userId: input.userId
        },
        bucket: "QUALIFICACAO",
        category: {
          in: qualificationTrackedCategories
        }
      },
      orderBy: [
        {
          uploadedAt: "desc"
        }
      ],
      select: {
        id: true,
        analysisId: true,
        category: true,
        originalName: true,
        parsedIssueDate: true,
        parsedExpiryDate: true,
        uploadedAt: true,
        notes: true,
        analysis: {
          select: {
            caseName: true,
            agency: true
          }
        }
      }
    }),
    prisma.analysis.findMany({
      where: {
        userId: input.userId
      },
      orderBy: [
        {
          updatedAt: "desc"
        }
      ],
      select: {
        id: true,
        caseName: true,
        agency: true
      }
    })
  ]);

  const documents = documentRows.map((row) => {
    const metadata = parseDocumentOperationalMetadata(row.notes);
    const daysUntilExpiry = row.parsedExpiryDate ? toDaysUntil(row.parsedExpiryDate, now) : null;
    const status = resolveDocumentStatus({
      expiryDate: row.parsedExpiryDate,
      validationStatus: metadata.validationStatus,
      now
    });

    return {
      id: row.id,
      analysisId: row.analysisId,
      caseName: row.analysis.caseName,
      agency: row.analysis.agency,
      category: row.category,
      categoryLabel: DOCUMENT_CATEGORY_LABELS[row.category] ?? row.category,
      originalName: row.originalName,
      issueDate: toIso(row.parsedIssueDate),
      expiryDate: toIso(row.parsedExpiryDate),
      uploadedAt: row.uploadedAt.toISOString(),
      status,
      daysUntilExpiry,
      validationStatus: metadata.validationStatus,
      internalNote: metadata.internalNote,
      notes: metadata.cleanedNotes
    } satisfies QualificationDocumentRow;
  });

  const filteredDocuments = documents.filter((row) => {
    if (input.category && input.category !== "ALL" && row.category !== input.category) {
      return false;
    }

    if (input.status && input.status !== "ALL" && row.status !== input.status) {
      return false;
    }

    if (input.expiryWindow && input.expiryWindow !== "ALL") {
      if (!row.expiryDate) {
        return false;
      }

      const expiryDate = new Date(row.expiryDate);

      if (input.expiryWindow === "VENCIDAS") {
        if (expiryDate.getTime() >= now.getTime()) {
          return false;
        }
      } else if (input.expiryWindow === "HOJE") {
        if (expiryDate.getTime() < todayStart.getTime() || expiryDate.getTime() > todayEnd.getTime()) {
          return false;
        }
      } else if (input.expiryWindow === "PROXIMOS_7_DIAS") {
        if (expiryDate.getTime() <= todayEnd.getTime() || expiryDate.getTime() > sevenDaysAhead.getTime()) {
          return false;
        }
      }
    }

    if (!normalizedSearch) {
      return true;
    }

    const haystack = normalizeSearchText(
      `${row.originalName} ${row.caseName} ${row.agency} ${row.categoryLabel}`
    );
    return haystack.includes(normalizedSearch);
  });

  const documentsByCategory = new Map<DocumentCategory, QualificationDocumentRow>();
  for (const row of documents) {
    if (!documentsByCategory.has(row.category)) {
      documentsByCategory.set(row.category, row);
    }
  }

  const checklist = buildChecklist(documentsByCategory);
  const checklistMissing = checklist.filter((item) => item.status === "FALTANTE").length;

  const expiringToday = documents.filter((row) => {
    if (!row.expiryDate) {
      return false;
    }
    const date = new Date(row.expiryDate);
    return date.getTime() >= todayStart.getTime() && date.getTime() <= todayEnd.getTime();
  }).length;

  const expiringNext7Days = documents.filter((row) => {
    if (!row.expiryDate) {
      return false;
    }

    const date = new Date(row.expiryDate);
    return date.getTime() > todayEnd.getTime() && date.getTime() <= sevenDaysAhead.getTime();
  }).length;

  const expired = documents.filter((row) => row.status === "VENCIDO").length;
  const attention = documents.filter((row) => row.status === "ATENCAO").length;

  let readinessByAnalysis: QualificationReadinessSummary | null = null;
  if (input.analysisId) {
    const analysis = await prisma.analysis.findFirst({
      where: {
        id: input.analysisId,
        userId: input.userId
      },
      select: {
        id: true,
        extractedRequirements: {
          select: {
            category: true,
            title: true,
            description: true
          }
        }
      }
    });

    if (analysis) {
      const requiredCategories = resolveRequiredCategories(
        analysis.extractedRequirements.map((requirement) => ({
          category: requirement.category,
          title: requirement.title,
          description: requirement.description
        }))
      );

      readinessByAnalysis = buildReadinessSummary({
        analysisId: analysis.id,
        requiredCategories,
        documentsByCategory
      });
    }
  }

  return {
    company: {
      cnpj: pickCompanyCnpj(profile),
      companyName: profile?.companyName ?? null,
      tradeName: profile?.tradeName ?? null
    },
    analysisOptions: analysisRows.map((analysis) => ({
      analysisId: analysis.id,
      caseName: analysis.caseName,
      agency: analysis.agency
    })),
    counters: {
      totalDocuments: documents.length,
      expiringToday,
      expiringNext7Days,
      expired,
      attention
    },
    trafficLight: resolveTrafficLight({
      expired,
      attention,
      missing: checklistMissing
    }),
    checklist,
    documents: filteredDocuments,
    readinessByAnalysis
  } satisfies QualificationCenterSnapshot;
}

export async function getQualificationReadinessByAnalysis(input: {
  userId: string;
  analysisId: string;
}) {
  const snapshot = await getQualificationCenterSnapshot({
    userId: input.userId,
    analysisId: input.analysisId
  });

  return snapshot.readinessByAnalysis;
}

export async function updateQualificationDocumentOperationalData(input: {
  userId: string;
  documentId: string;
  validationStatus?: QualificationValidationStatus;
  internalNote?: string | null;
  issueDate?: Date | null;
  expiryDate?: Date | null;
}) {
  const currentDocument = await prisma.uploadedDocument.findFirst({
    where: {
      id: input.documentId,
      analysis: {
        userId: input.userId
      },
      bucket: "QUALIFICACAO",
      category: {
        in: qualificationTrackedCategories
      }
    },
    select: {
      id: true,
      analysisId: true,
      notes: true,
      parsedIssueDate: true,
      parsedExpiryDate: true
    }
  });

  if (!currentDocument) {
    throw new AppError({
      message: "Documento de habilitacao nao encontrado para sua conta.",
      code: "QUALIFICATION_DOCUMENT_NOT_FOUND",
      statusCode: 404,
      exposeMessage: true
    });
  }

  const nextIssueDate = input.issueDate === undefined ? currentDocument.parsedIssueDate : input.issueDate;
  const nextExpiryDate =
    input.expiryDate === undefined ? currentDocument.parsedExpiryDate : input.expiryDate;

  if (
    nextIssueDate &&
    nextExpiryDate &&
    nextIssueDate.getTime() > nextExpiryDate.getTime()
  ) {
    throw new AppError({
      message: "A data de emissao nao pode ser maior que a data de vencimento.",
      code: "QUALIFICATION_INVALID_DATE_RANGE",
      statusCode: 400,
      exposeMessage: true
    });
  }

  const nextNotes = buildDocumentOperationalNotes({
    currentNotes: currentDocument.notes,
    validationStatus: input.validationStatus,
    internalNote: input.internalNote
  });

  const updated = await prisma.uploadedDocument.update({
    where: {
      id: currentDocument.id
    },
    data: {
      parsedIssueDate: nextIssueDate ?? null,
      parsedExpiryDate: nextExpiryDate ?? null,
      notes: nextNotes ?? null
    },
    select: {
      id: true,
      parsedIssueDate: true,
      parsedExpiryDate: true,
      notes: true
    }
  });

  await syncCertidaoEmpresaFromUploadedDocument({
    analysisId: currentDocument.analysisId,
    documentId: currentDocument.id
  }).catch(() => undefined);

  const metadata = parseDocumentOperationalMetadata(updated.notes);

  return {
    id: updated.id,
    issueDate: toIso(updated.parsedIssueDate),
    expiryDate: toIso(updated.parsedExpiryDate),
    validationStatus: metadata.validationStatus,
    internalNote: metadata.internalNote
  };
}
