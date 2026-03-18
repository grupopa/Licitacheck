import { notFound } from "next/navigation";

import { AnalysisDetailTabs } from "@/components/analyses/analysis-detail-tabs";
import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent } from "@/components/ui/card";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail } from "@/server/services/analysis-service";
import type { AnalysisDetailView } from "@/types/view-models";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

export default async function AnalysisDetailPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const detail = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (detail === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!detail) {
    notFound();
  }

  const analysis = serializeAnalysis(detail);

  return (
    <div className="space-y-6">
      <Card className="overflow-hidden bg-slate-900 text-white">
        <CardContent className="grid gap-6 p-7 lg:grid-cols-[1.2fr_0.8fr]">
          <div className="max-w-3xl">
            <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
              Caso
            </p>
            <h2 className="mt-3 text-3xl font-semibold text-white md:text-[40px]">
              {analysis.caseName}
            </h2>
            <p className="mt-3 text-sm leading-6 text-slate-300">
              {analysis.agency} • Edital {analysis.editalNumber} • Sessão em{" "}
              {formatDateTime(analysis.sessionDate)}
            </p>
            <div className="mt-5">
              <RerunAnalysisButton
                analysisId={analysis.id}
                variant="secondary"
                size="lg"
                className="w-full justify-center sm:w-auto"
                errorClassName="text-slate-300"
              />
              <p className="mt-2 text-xs text-slate-400">
                Atualiza consulta CNPJ, fontes públicas, requisitos extraídos e
                matriz de conformidade.
              </p>
            </div>
          </div>
          <div className="grid gap-3 rounded-[28px] border border-white/10 bg-white/5 p-5">
            <div className="flex items-center justify-between gap-3 rounded-[20px] border border-white/5 bg-black/10 px-4 py-3">
              <span className="text-sm text-slate-300">Competidor</span>
              <span className="font-semibold">
                {formatCompanyIdentifier(analysis.competitorCnpj)}
              </span>
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[20px] border border-white/5 bg-black/10 px-4 py-3">
              <span className="text-sm text-slate-300">Status</span>
              <StatusBadge status={analysis.status} />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-[20px] border border-white/5 bg-black/10 px-4 py-3">
              <span className="text-sm text-slate-300">Risco</span>
              <StatusBadge status={analysis.overallRisk} />
            </div>
          </div>
        </CardContent>
      </Card>

      <AnalysisDetailTabs analysis={analysis} />
    </div>
  );
}

function serializeAnalysis(
  detail: NonNullable<Awaited<ReturnType<typeof getAnalysisDetail>>>
): AnalysisDetailView {
  return {
    id: detail.id,
    caseName: detail.caseName,
    agency: detail.agency,
    editalNumber: detail.editalNumber,
    sessionDate: detail.sessionDate.toISOString(),
    competitorCnpj: detail.competitorCnpj,
    notes: detail.notes,
    status: detail.status,
    overallRisk: detail.overallRisk,
    companyCheck: detail.companyCheck
      ? {
          cnpj: detail.companyCheck.cnpj,
          companyName: detail.companyCheck.companyName,
          tradeName: detail.companyCheck.tradeName,
          legalNature: detail.companyCheck.legalNature,
          primaryActivity: detail.companyCheck.primaryActivity,
          registrationStatus: detail.companyCheck.registrationStatus,
          address: detail.companyCheck.address,
          riskSummary: detail.companyCheck.riskSummary,
          redFlags: Array.isArray(detail.companyCheck.redFlags)
            ? (detail.companyCheck.redFlags as string[])
            : [],
          checkedAt: detail.companyCheck.checkedAt.toISOString()
        }
      : null,
    publicSourceChecks: detail.publicSourceChecks.map((check) => ({
      id: check.id,
      source: check.source,
      status: check.status,
      summary: check.summary,
      findings: Array.isArray(check.findings) ? (check.findings as string[]) : [],
      checkedAt: check.checkedAt.toISOString()
    })),
    uploadedDocuments: detail.uploadedDocuments.map((document) => ({
      id: document.id,
      originalName: document.originalName,
      storagePath: document.storagePath,
      mimeType: document.mimeType,
      bucket: document.bucket,
      category: document.category,
      extractionStatus: document.extractionStatus,
      classificationConfidence: document.classificationConfidence,
      parsedIssueDate: document.parsedIssueDate?.toISOString() ?? null,
      parsedExpiryDate: document.parsedExpiryDate?.toISOString() ?? null,
      unreadable: document.unreadable,
      fileSizeBytes: document.fileSizeBytes,
      notes: document.notes,
      uploadedAt: document.uploadedAt.toISOString()
    })),
    extractedRequirements: detail.extractedRequirements.map((requirement) => ({
      id: requirement.id,
      category: requirement.category,
      title: requirement.title,
      description: requirement.description,
      sourceSection: requirement.sourceSection,
      sourceExcerpt: requirement.sourceExcerpt,
      isRequired: requirement.isRequired,
      confidence: requirement.confidence,
      manualEdited: requirement.manualEdited,
      requirementMatch: requirement.requirementMatch
        ? {
            status: requirement.requirementMatch.status,
            matchedDocumentIds: Array.isArray(
              requirement.requirementMatch.matchedDocumentIds
            )
              ? (requirement.requirementMatch.matchedDocumentIds as string[])
              : [],
            explanation: requirement.requirementMatch.explanation,
            confidenceScore: requirement.requirementMatch.confidenceScore,
            warnings: Array.isArray(requirement.requirementMatch.warnings)
              ? (requirement.requirementMatch.warnings as string[])
              : []
          }
        : null
    })),
    generatedReports: detail.generatedReports.map((report) => ({
      id: report.id,
      title: report.title,
      summary: report.summary,
      generatedAt: report.generatedAt?.toISOString() ?? null,
      storagePath: report.storagePath,
      aiInsight: report.contentSnapshot
        ? readAiInsightFromSnapshot(report.contentSnapshot)
        : null
    }))
  };
}
