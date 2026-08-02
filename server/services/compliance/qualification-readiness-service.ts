import type { DocumentCategory } from "@prisma/client";
import {
  FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT,
  REQUIREMENT_RULES
} from "@/server/services/procurement/procurement-rules";

import { DOCUMENT_CATEGORY_LABELS } from "@/lib/constants";
import { normalizeSearchText } from "@/lib/text";
import { prisma } from "@/server/infra/database/db";
import { qualificationTrackedCategories, type QualificationDocumentRow } from "@/server/services/compliance/qualification-center-service";
import { parseDocumentOperationalMetadata, type QualificationValidationStatus } from "@/server/services/compliance/document-operational-metadata";
import { hasMeaningfulExtractedText } from "@/server/services/extraction/pdf-text-extractor";

type ChecklistStatus = "OK" | "ATENCAO" | "VENCIDO" | "FALTANTE";
type ReadinessLevel = "OK" | "ATENCAO" | "CRITICO" | "PENDENTE";

type RequirementRuleMatch = (typeof REQUIREMENT_RULES)[number];

type ReadinessDocument = QualificationDocumentRow & {
  extractedText: string | null;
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

  if (input.validationStatus !== "VALIDADO") {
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

function resolveReadinessStatus(row: ReadinessDocument | null): ChecklistStatus {
  if (!row) {
    return "FALTANTE";
  }

  return row.status;
}

function isExpiredDate(value: string | null, now: Date) {
  if (!value) {
    return false;
  }

  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.getTime() < now.getTime();
}

function choosePreferredDocument(current: ReadinessDocument | undefined, candidate: ReadinessDocument) {
  if (!current) {
    return candidate;
  }

  const validationWeight = (value: QualificationValidationStatus) =>
    value === "VALIDADO" ? 3 : value === "PENDENTE" ? 2 : 1;

  const currentValidationWeight = validationWeight(current.validationStatus);
  const candidateValidationWeight = validationWeight(candidate.validationStatus);
  if (candidateValidationWeight !== currentValidationWeight) {
    return candidateValidationWeight > currentValidationWeight ? candidate : current;
  }

  const currentExpired = isExpiredDate(current.expiryDate, new Date());
  const candidateExpired = isExpiredDate(candidate.expiryDate, new Date());
  if (currentExpired !== candidateExpired) {
    return candidateExpired ? current : candidate;
  }

  const currentHasText = hasMeaningfulExtractedText(current.extractedText ?? "");
  const candidateHasText = hasMeaningfulExtractedText(candidate.extractedText ?? "");
  if (currentHasText !== candidateHasText) {
    return candidateHasText ? candidate : current;
  }

  const currentExpiry = current.expiryDate ? new Date(current.expiryDate).getTime() : -1;
  const candidateExpiry = candidate.expiryDate ? new Date(candidate.expiryDate).getTime() : -1;
  if (candidateExpiry !== currentExpiry) {
    return candidateExpiry > currentExpiry ? candidate : current;
  }

  return new Date(candidate.uploadedAt).getTime() > new Date(current.uploadedAt).getTime()
    ? candidate
    : current;
}

function matchRulesForCategory(
  category: DocumentCategory,
  requirements: Array<{
    category: keyof typeof FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT;
    title: string;
    description: string;
  }>
) {
  const matchedRules: RequirementRuleMatch[] = [];

  for (const requirement of requirements) {
    const normalizedRequirement = normalizeSearchText(
      `${requirement.title} ${requirement.description}`
    );

    for (const rule of REQUIREMENT_RULES) {
      if (!rule.expectedCategories.includes(category)) {
        continue;
      }

      const hasMatch = rule.editalSignals.some((signal) =>
        normalizedRequirement.includes(normalizeSearchText(signal))
      );

      if (hasMatch && !matchedRules.some((item) => item.key === rule.key)) {
        matchedRules.push(rule);
      }
    }
  }

  return matchedRules;
}

function resolveRequirementSpecificAttention(input: {
  row: ReadinessDocument | null;
  rules: RequirementRuleMatch[];
}) {
  if (!input.row || input.rules.length === 0) {
    return null;
  }

  const normalizedDocument = normalizeSearchText(
    `${input.row.originalName} ${input.row.extractedText ?? ""}`
  );
  if (!hasMeaningfulExtractedText(normalizedDocument)) {
    return "Documento sem texto extraído suficiente para confirmar o conteúdo exigido.";
  }

  const requiredSignals = [...new Set(input.rules.flatMap((rule) => rule.documentSignals))];
  if (requiredSignals.length === 0) {
    return null;
  }

  const hasSpecificSignal = requiredSignals.some((signal) =>
    normalizedDocument.includes(normalizeSearchText(signal))
  );

  if (!hasSpecificSignal) {
    return "Documento encontrado na categoria, mas sem sinais textuais suficientes do requisito do edital.";
  }

  return null;
}

function buildReadinessSummary(input: {
  analysisId: string;
  requiredCategories: DocumentCategory[];
  documentsByCategory: Map<DocumentCategory, ReadinessDocument>;
  requirements: Array<{
    category: keyof typeof FALLBACK_DOCUMENT_CATEGORIES_BY_REQUIREMENT;
    title: string;
    description: string;
  }>;
}): QualificationReadinessSummary {
  const rows: QualificationReadinessRow[] = input.requiredCategories.map((category) => {
    const row = input.documentsByCategory.get(category) ?? null;
    const matchedRules = matchRulesForCategory(category, input.requirements);
    const ruleAttention = resolveRequirementSpecificAttention({
      row,
      rules: matchedRules
    });
    const baseStatus = resolveReadinessStatus(row);
    const status = baseStatus === "OK" && ruleAttention ? "ATENCAO" : baseStatus;
    const reason =
      status === "FALTANTE"
        ? "Documento obrigatorio ausente para este edital."
        : status === "VENCIDO"
          ? "Documento localizado, mas vencido para a janela da disputa."
          : status === "ATENCAO"
            ? ruleAttention ??
              (row?.validationStatus !== "VALIDADO"
                ? "Documento localizado, mas ainda nao validado manualmente."
                : "Documento localizado com atencao operacional.")
            : "Documento validado e com sinais aderentes ao requisito do edital.";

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
        extractedText: true,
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

  const requirements = analysis.extractedRequirements.map((requirement) => ({
    category: requirement.category,
    title: requirement.title,
    description: requirement.description
  }));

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
      extractedText: row.extractedText,
      issueDate: toIso(row.issueDate),
      expiryDate: toIso(row.expiryDate),
      uploadedAt: row.uploadedAt.toISOString(),
      status,
      daysUntilExpiry,
      validationStatus,
      internalNote: row.internalNote,
      notes: metadata.cleanedNotes
    } satisfies ReadinessDocument;
  });

  const documentsByCategory = new Map<DocumentCategory, ReadinessDocument>();
  for (const row of documents) {
    documentsByCategory.set(
      row.category,
      choosePreferredDocument(documentsByCategory.get(row.category), row)
    );
  }

  const requiredCategories = resolveRequiredCategories(requirements);

  return buildReadinessSummary({
    analysisId: analysis.id,
    requiredCategories,
    documentsByCategory,
    requirements
  });
}
