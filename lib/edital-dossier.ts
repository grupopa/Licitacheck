import type {
  AnalysisDetailView,
  ExtractedRequirementView,
  RequirementMatchView,
  UploadedDocumentView
} from "@/types/view-models";

export type EditalDossierActionPriority = "ALTA" | "MEDIA" | "BAIXA";
export type EditalDossierChecklistStatus = "PENDENTE" | "EM_ANDAMENTO" | "CONCLUIDO";
export type EditalDossierRiskSeverity = "ALTO" | "MEDIO" | "BAIXO";

type EditalDossierOwner =
  | "Jurídico"
  | "Fiscal"
  | "Financeiro"
  | "Técnico"
  | "Compliance"
  | "Comercial";

export type EditalDossierChecklistItem = {
  id: string;
  title: string;
  detail: string;
  priority: EditalDossierActionPriority;
  owner: EditalDossierOwner;
  status: EditalDossierChecklistStatus;
};

export type EditalDossierDeadline = {
  id: string;
  title: string;
  source: string;
  referenceDate: string;
  daysRemaining: number | null;
  priority: EditalDossierActionPriority;
};

export type EditalDossierRequiredDocument = {
  id: string;
  title: string;
  category: ExtractedRequirementView["category"];
  status: RequirementMatchView["status"];
  confidence: number;
  matchedDocuments: string[];
  warnings: string[];
  riskSeverity: EditalDossierRiskSeverity;
};

export type EditalDossierIneligibilityRisk = {
  id: string;
  title: string;
  detail: string;
  severity: EditalDossierRiskSeverity;
  source: string;
};

export type EditalDossierSummary = {
  readinessScore: number;
  requiredTotal: number;
  compliantRequired: number;
  partiallyRequired: number;
  nonCompliantRequired: number;
  manualReviewRequired: number;
  pendingExtractions: number;
  unreadableDocuments: number;
  missingDocumentTitles: string[];
  warningHighlights: string[];
  daysUntilSession: number | null;
  requiredDocuments: EditalDossierRequiredDocument[];
  deadlines: EditalDossierDeadline[];
  ineligibilityRisks: EditalDossierIneligibilityRisk[];
  checklist: EditalDossierChecklistItem[];
};

const CATEGORY_LABELS: Record<ExtractedRequirementView["category"], string> = {
  HABILITACAO_JURIDICA: "Habilitação jurídica",
  REGULARIDADE_FISCAL_TRABALHISTA: "Regularidade fiscal/trabalhista",
  QUALIFICACAO_ECONOMICO_FINANCEIRA: "Qualificação econômico-financeira",
  QUALIFICACAO_TECNICA: "Qualificação técnica",
  DECLARACOES: "Declarações",
  OUTROS: "Outros"
};

const CATEGORY_OWNER: Record<ExtractedRequirementView["category"], EditalDossierOwner> = {
  HABILITACAO_JURIDICA: "Jurídico",
  REGULARIDADE_FISCAL_TRABALHISTA: "Fiscal",
  QUALIFICACAO_ECONOMICO_FINANCEIRA: "Financeiro",
  QUALIFICACAO_TECNICA: "Técnico",
  DECLARACOES: "Compliance",
  OUTROS: "Comercial"
};

function requirementStatus(requirement: ExtractedRequirementView): RequirementMatchView["status"] {
  return requirement.requirementMatch?.status ?? "MANUAL_REVIEW";
}

function normalizeText(value: string | null | undefined) {
  return String(value ?? "")
    .trim()
    .replace(/\s+/g, " ");
}

function toLocalDateFromParts(day: number, month: number, year: number) {
  const normalizedYear = year < 100 ? 2000 + year : year;
  const parsed = new Date(normalizedYear, month - 1, day, 12, 0, 0, 0);
  if (Number.isNaN(parsed.getTime())) {
    return null;
  }
  return parsed;
}

function extractDateCandidates(text: string) {
  if (!text) {
    return [] as Date[];
  }

  const matches = [...text.matchAll(/\b(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{2,4})\b/g)];
  const parsed: Date[] = [];

  for (const match of matches) {
    const day = Number(match[1]);
    const month = Number(match[2]);
    const year = Number(match[3]);
    if (!Number.isFinite(day) || !Number.isFinite(month) || !Number.isFinite(year)) {
      continue;
    }
    if (day < 1 || day > 31 || month < 1 || month > 12) {
      continue;
    }
    const candidate = toLocalDateFromParts(day, month, year);
    if (candidate) {
      parsed.push(candidate);
    }
  }

  return parsed;
}

function computeDaysUntil(date: Date) {
  const diffMs = date.getTime() - Date.now();
  return Math.ceil(diffMs / (24 * 60 * 60 * 1000));
}

function determineRequirementRisk(input: {
  status: RequirementMatchView["status"];
  warnings: string[];
  hasEvidence: boolean;
}) {
  if (input.status === "NON_COMPLIANT") {
    return "ALTO" as const;
  }

  if (!input.hasEvidence && (input.status === "PARTIALLY_COMPLIANT" || input.status === "MANUAL_REVIEW")) {
    return "ALTO" as const;
  }

  if (input.status === "MANUAL_REVIEW" || input.status === "PARTIALLY_COMPLIANT" || input.warnings.length > 0) {
    return "MEDIO" as const;
  }

  return "BAIXO" as const;
}

function computeReadinessScore(input: {
  requiredTotal: number;
  partiallyRequired: number;
  nonCompliantRequired: number;
  manualReviewRequired: number;
  pendingExtractions: number;
  unreadableDocuments: number;
  highRiskCount: number;
}) {
  if (input.requiredTotal <= 0) {
    return 40;
  }

  const nonCompliantPenalty = (input.nonCompliantRequired / input.requiredTotal) * 48;
  const manualPenalty = (input.manualReviewRequired / input.requiredTotal) * 22;
  const partialPenalty = (input.partiallyRequired / input.requiredTotal) * 14;
  const extractionPenalty = input.pendingExtractions > 0 ? 6 : 0;
  const unreadablePenalty = input.unreadableDocuments > 0 ? 8 : 0;
  const highRiskPenalty = Math.min(12, input.highRiskCount * 2);

  return Math.max(
    0,
    Math.min(
      100,
      Math.round(
        100 -
          nonCompliantPenalty -
          manualPenalty -
          partialPenalty -
          extractionPenalty -
          unreadablePenalty -
          highRiskPenalty
      )
    )
  );
}

function resolveChecklistStatus(input: {
  blockingCount: number;
  partialCount: number;
}) {
  if (input.blockingCount <= 0 && input.partialCount <= 0) {
    return "CONCLUIDO" as const;
  }

  if (input.blockingCount > 0) {
    return "PENDENTE" as const;
  }

  return "EM_ANDAMENTO" as const;
}

function statusPriority(status: EditalDossierChecklistStatus) {
  if (status === "PENDENTE") return 0;
  if (status === "EM_ANDAMENTO") return 1;
  return 2;
}

function priorityOrder(priority: EditalDossierActionPriority) {
  if (priority === "ALTA") return 0;
  if (priority === "MEDIA") return 1;
  return 2;
}

function buildRequirementDeadlines(requiredRequirements: ExtractedRequirementView[]) {
  const deadlines: EditalDossierDeadline[] = [];
  const seen = new Set<string>();

  for (const requirement of requiredRequirements) {
    const candidateTexts = [
      normalizeText(requirement.title),
      normalizeText(requirement.description),
      normalizeText(requirement.sourceExcerpt)
    ]
      .filter(Boolean)
      .slice(0, 3);

    for (const candidateText of candidateTexts) {
      const dates = extractDateCandidates(candidateText);
      for (const date of dates) {
        const days = computeDaysUntil(date);
        if (days < -45 || days > 365) {
          continue;
        }

        const key = `${requirement.id}:${date.toISOString().slice(0, 10)}`;
        if (seen.has(key)) {
          continue;
        }
        seen.add(key);

        const priority: EditalDossierActionPriority =
          days <= 7 ? "ALTA" : days <= 20 ? "MEDIA" : "BAIXA";

        deadlines.push({
          id: `req-deadline-${key}`,
          title: `${requirement.title}`,
          source: `Prazo citado em ${CATEGORY_LABELS[requirement.category].toLowerCase()}`,
          referenceDate: date.toISOString(),
          daysRemaining: days,
          priority
        });
      }
    }
  }

  return deadlines;
}

export function buildEditalDossierSummary(analysis: AnalysisDetailView): EditalDossierSummary {
  const requiredRequirements = analysis.extractedRequirements.filter((requirement) => requirement.isRequired);
  const compliantRequired = requiredRequirements.filter(
    (requirement) => requirementStatus(requirement) === "COMPLIANT"
  ).length;
  const partiallyRequired = requiredRequirements.filter(
    (requirement) => requirementStatus(requirement) === "PARTIALLY_COMPLIANT"
  ).length;
  const nonCompliantRequired = requiredRequirements.filter(
    (requirement) => requirementStatus(requirement) === "NON_COMPLIANT"
  ).length;
  const manualReviewRequired = requiredRequirements.filter(
    (requirement) => requirementStatus(requirement) === "MANUAL_REVIEW"
  ).length;

  const pendingExtractions = analysis.uploadedDocuments.filter(
    (document) => document.extractionStatus !== "EXTRACTED"
  ).length;
  const unreadableDocuments = analysis.uploadedDocuments.filter((document) => document.unreadable).length;

  const documentNameById = new Map(analysis.uploadedDocuments.map((document) => [document.id, document.originalName]));

  const requiredDocuments: EditalDossierRequiredDocument[] = requiredRequirements.map((requirement) => {
    const status = requirementStatus(requirement);
    const matchedDocumentIds = requirement.requirementMatch?.matchedDocumentIds ?? [];
    const matchedDocuments = matchedDocumentIds
      .map((documentId) => documentNameById.get(documentId) ?? documentId)
      .slice(0, 6);
    const warnings = (requirement.requirementMatch?.warnings ?? []).map(normalizeText).filter(Boolean);
    const hasEvidence = matchedDocuments.length > 0;

    return {
      id: requirement.id,
      title: requirement.title,
      category: requirement.category,
      status,
      confidence: requirement.confidence,
      matchedDocuments,
      warnings: warnings.slice(0, 4),
      riskSeverity: determineRequirementRisk({
        status,
        warnings,
        hasEvidence
      })
    };
  });

  const missingDocumentTitles = requiredDocuments
    .filter((document) => document.matchedDocuments.length === 0 || document.status === "NON_COMPLIANT")
    .map((document) => document.title)
    .slice(0, 10);

  const warningHighlights = Array.from(
    new Set(requiredDocuments.flatMap((document) => document.warnings))
  ).slice(0, 10);

  const sessionDate = new Date(analysis.sessionDate);
  const daysUntilSession = Number.isFinite(sessionDate.getTime()) ? computeDaysUntil(sessionDate) : null;

  const deadlines: EditalDossierDeadline[] = [];
  if (daysUntilSession !== null) {
    deadlines.push({
      id: "session-deadline",
      title: "Sessão pública do edital",
      source: "Data da sessão cadastrada no caso",
      referenceDate: sessionDate.toISOString(),
      daysRemaining: daysUntilSession,
      priority: daysUntilSession <= 7 ? "ALTA" : daysUntilSession <= 15 ? "MEDIA" : "BAIXA"
    });
  }

  deadlines.push(...buildRequirementDeadlines(requiredRequirements));

  const documentExpiryDeadlines = analysis.uploadedDocuments
    .filter((document) => Boolean(document.parsedExpiryDate))
    .map((document) => {
      const expiryDate = new Date(document.parsedExpiryDate as string);
      const daysRemaining = Number.isFinite(expiryDate.getTime()) ? computeDaysUntil(expiryDate) : null;
      return {
        id: `doc-expiry-${document.id}`,
        title: `Validade do documento: ${document.originalName}`,
        source: "Data de validade identificada automaticamente",
        referenceDate: expiryDate.toISOString(),
        daysRemaining,
        priority:
          typeof daysRemaining === "number" && daysRemaining <= 7
            ? "ALTA"
            : typeof daysRemaining === "number" && daysRemaining <= 20
              ? "MEDIA"
              : "BAIXA"
      } satisfies EditalDossierDeadline;
    })
    .filter((deadline) => deadline.daysRemaining !== null && (deadline.daysRemaining as number) <= 120);

  deadlines.push(...documentExpiryDeadlines);

  deadlines.sort((left, right) => {
    const leftDays = left.daysRemaining ?? Number.POSITIVE_INFINITY;
    const rightDays = right.daysRemaining ?? Number.POSITIVE_INFINITY;
    if (leftDays !== rightDays) {
      return leftDays - rightDays;
    }
    return priorityOrder(left.priority) - priorityOrder(right.priority);
  });

  const ineligibilityRisks: EditalDossierIneligibilityRisk[] = [];

  for (const requirement of requiredDocuments) {
    if (requirement.status === "NON_COMPLIANT") {
      ineligibilityRisks.push({
        id: `risk-non-compliant-${requirement.id}`,
        title: `Exigência não conforme: ${requirement.title}`,
        detail:
          requirement.warnings[0] ??
          "Requisito obrigatório sem aderência documental comprovada para habilitação.",
        severity: "ALTO",
        source: CATEGORY_LABELS[requirement.category]
      });
      continue;
    }

    if (requirement.status === "MANUAL_REVIEW" && requirement.warnings.length > 0) {
      ineligibilityRisks.push({
        id: `risk-manual-${requirement.id}`,
        title: `Revisão manual pendente: ${requirement.title}`,
        detail: requirement.warnings[0],
        severity: "MEDIO",
        source: CATEGORY_LABELS[requirement.category]
      });
    }
  }

  const documentExpiryRisks: EditalDossierIneligibilityRisk[] = [];
  for (const document of analysis.uploadedDocuments) {
    if (!document.parsedExpiryDate) {
      continue;
    }

    const expiryDate = new Date(document.parsedExpiryDate);
    const daysRemaining = Number.isFinite(expiryDate.getTime()) ? computeDaysUntil(expiryDate) : null;
    if (daysRemaining === null || daysRemaining > 20) {
      continue;
    }

    documentExpiryRisks.push({
      id: `risk-expiry-${document.id}`,
      title:
        daysRemaining < 0
          ? `Documento vencido: ${document.originalName}`
          : `Documento próximo do vencimento: ${document.originalName}`,
      detail:
        daysRemaining < 0
          ? `Validade expirou há ${Math.abs(daysRemaining)} dia(s).`
          : `Validade em ${daysRemaining} dia(s), com impacto direto na habilitação.`,
      severity: daysRemaining < 0 ? "ALTO" : "MEDIO",
      source: "Validade documental"
    });
  }

  ineligibilityRisks.push(...documentExpiryRisks);

  if (unreadableDocuments > 0) {
    ineligibilityRisks.push({
      id: "risk-unreadable-documents",
      title: "Documentos com legibilidade insuficiente",
      detail: `${unreadableDocuments} arquivo(s) com leitura crítica podem invalidar comprovação de exigências.`,
      severity: "ALTO",
      source: "Extração de documentos"
    });
  }

  const impugnationRiskPoints = analysis.opportunityAssessment?.impugnationPoints ?? [];
  for (const finding of impugnationRiskPoints.slice(0, 4)) {
    ineligibilityRisks.push({
      id: `risk-impugnation-${normalizeText(finding.title).toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      title: finding.title,
      detail: finding.description,
      severity: finding.severity === "critical" ? "ALTO" : "MEDIO",
      source: "Leitura jurídica do edital"
    });
  }

  ineligibilityRisks.sort((left, right) => {
    const leftOrder = left.severity === "ALTO" ? 0 : left.severity === "MEDIO" ? 1 : 2;
    const rightOrder = right.severity === "ALTO" ? 0 : right.severity === "MEDIO" ? 1 : 2;
    return leftOrder - rightOrder;
  });

  const requirementsByOwner = requiredDocuments.reduce(
    (accumulator, requirement) => {
      const owner = CATEGORY_OWNER[requirement.category];
      const bucket = accumulator.get(owner) ?? {
        blockingCount: 0,
        partialCount: 0
      };

      if (requirement.status === "NON_COMPLIANT") {
        bucket.blockingCount += 1;
      } else if (
        requirement.status === "PARTIALLY_COMPLIANT" ||
        requirement.status === "MANUAL_REVIEW"
      ) {
        bucket.partialCount += 1;
      }

      accumulator.set(owner, bucket);
      return accumulator;
    },
    new Map<EditalDossierOwner, { blockingCount: number; partialCount: number }>()
  );

  const checklist: EditalDossierChecklistItem[] = [];

  for (const [owner, counts] of requirementsByOwner.entries()) {
    const status = resolveChecklistStatus({
      blockingCount: counts.blockingCount,
      partialCount: counts.partialCount
    });
    const priority: EditalDossierActionPriority =
      counts.blockingCount > 0 ? "ALTA" : counts.partialCount > 0 ? "MEDIA" : "BAIXA";

    checklist.push({
      id: `checklist-owner-${owner}`,
      title: `Fechar pendências de ${owner.toLowerCase()}`,
      detail:
        counts.blockingCount > 0
          ? `${counts.blockingCount} exigência(s) crítica(s) sem cobertura.`
          : counts.partialCount > 0
            ? `${counts.partialCount} exigência(s) em revisão para concluir habilitação.`
            : "Sem pendências abertas nesta categoria.",
      owner,
      priority,
      status
    });
  }

  checklist.push({
    id: "checklist-doc-validity",
    title: "Revalidar documentos com risco de expiração",
    detail:
      documentExpiryRisks.length > 0
        ? `${documentExpiryRisks.length} documento(s) exigem renovação ou nova comprovação de validade.`
        : "Sem riscos imediatos de validade documental.",
    owner: "Compliance",
    priority: documentExpiryRisks.some((risk) => risk.severity === "ALTO") ? "ALTA" : "MEDIA",
    status: documentExpiryRisks.length === 0 ? "CONCLUIDO" : "PENDENTE"
  });

  checklist.push({
    id: "checklist-final-review",
    title: "Concluir revisão final pré-sessão",
    detail:
      daysUntilSession == null
        ? "Data de sessão não definida. Defina o prazo para travar o plano de envio."
        : daysUntilSession < 0
          ? "Sessão já ocorreu. Revalidar cronograma do caso."
          : daysUntilSession <= 7
            ? `Sessão em ${daysUntilSession} dia(s). Priorizar pacote final agora.`
            : `Sessão em ${daysUntilSession} dia(s). Manter fechamento progressivo até D-3.`,
    owner: "Comercial",
    priority:
      daysUntilSession == null || daysUntilSession < 0 || daysUntilSession <= 7
        ? "ALTA"
        : daysUntilSession <= 15
          ? "MEDIA"
          : "BAIXA",
    status:
      typeof daysUntilSession === "number" && daysUntilSession >= 0 && daysUntilSession > 7
        ? "EM_ANDAMENTO"
        : "PENDENTE"
  });

  checklist.sort((left, right) => {
    const statusDelta = statusPriority(left.status) - statusPriority(right.status);
    if (statusDelta !== 0) {
      return statusDelta;
    }
    return priorityOrder(left.priority) - priorityOrder(right.priority);
  });

  const highRiskCount = ineligibilityRisks.filter((risk) => risk.severity === "ALTO").length;

  return {
    readinessScore: computeReadinessScore({
      requiredTotal: requiredRequirements.length,
      partiallyRequired,
      nonCompliantRequired,
      manualReviewRequired,
      pendingExtractions,
      unreadableDocuments,
      highRiskCount
    }),
    requiredTotal: requiredRequirements.length,
    compliantRequired,
    partiallyRequired,
    nonCompliantRequired,
    manualReviewRequired,
    pendingExtractions,
    unreadableDocuments,
    missingDocumentTitles,
    warningHighlights,
    daysUntilSession,
    requiredDocuments,
    deadlines,
    ineligibilityRisks,
    checklist
  };
}
