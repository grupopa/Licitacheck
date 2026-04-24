import type { DocumentCategory } from "@prisma/client";
import {
  FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT,
  REQUIREMENT_RULES
} from "@/server/services/procurement/procurement-rules";

import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import { normalizeSearchText } from "@/lib/text";
import { prisma } from "@/server/db";
import { qualificationTrackedCategories, type QualificationDocumentRow } from "@/server/services/compliance/qualification-center-service";
import { parseDocumentOperationalMetadata, type QualificationValidationStatus } from "@/server/services/compliance/document-operational-metadata";

type ChecklistStatus = "OK" | "ATENCAO" | "VENCIDO" | "FALTANTE";
type ReadinessLevel = "OK" | "ATENCAO" | "CRITICO" | "PENDENTE";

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

function toIso(value: Date | null | undefined) {
  return value ? value.toISOString() : null;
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

function resolveReadinessStatus(row: QualificationDocumentRow | null): ChecklistStatus {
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

export async function getQualificationReadinessByAnalysis(input: {
  userId: string;
  analysisId: string;
}) {
  const now = new Date();

  const [analysis, documentRows] = await Promise.all([
    prisma.analysis.findFirst({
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
    }),
    prisma.companyQualificationDocument.findMany({
      where: {
        userId: input.userId,
        category: {
          in: qualificationTrackedCategories
        }
      },
      orderBy: {
        uploadedAt: "desc"
      },
      select: {
        id: true,
        category: true,
        originalName: true,
        issueDate: true,
        expiryDate: true,
        uploadedAt: true,
        validationStatus: true,
        internalNote: true,
        notes: true
      }
    })
  ]);

  if (!analysis) {
    return null;
  }

  const documents = documentRows.map((row) => {
    const metadata = parseDocumentOperationalMetadata(row.notes);
    const daysUntilExpiry = row.expiryDate ? toDaysUntil(row.expiryDate, now) : null;
    const validationStatus = row.validationStatus as QualificationValidationStatus;
    const status = resolveDocumentStatus({
      expiryDate: row.expiryDate,
      validationStatus,
      now
    });

    return {
      id: row.id,
      category: row.category,
      categoryLabel: DOCUMENT_CATEGORY_LABELS[row.category] ?? row.category,
      originalName: row.originalName,
      issueDate: toIso(row.issueDate),
      expiryDate: toIso(row.expiryDate),
      uploadedAt: row.uploadedAt.toISOString(),
      status,
      daysUntilExpiry,
      validationStatus,
      internalNote: row.internalNote,
      notes: metadata.cleanedNotes
    } satisfies QualificationDocumentRow;
  });

  const documentsByCategory = new Map<DocumentCategory, QualificationDocumentRow>();
  for (const row of documents) {
    if (!documentsByCategory.has(row.category)) {
      documentsByCategory.set(row.category, row);
    }
  }

  const requiredCategories = resolveRequiredCategories(
    analysis.extractedRequirements.map((requirement) => ({
      category: requirement.category,
      title: requirement.title,
      description: requirement.description
    }))
  );

  return buildReadinessSummary({
    analysisId: analysis.id,
    requiredCategories,
    documentsByCategory
  });
}
