import { notFound } from "next/navigation";
import type { ReactNode } from "react";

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
  const latestReport = analysis.generatedReports[0];
  const latestInsight = latestReport?.aiInsight;
  const requirementCount = analysis.extractedRequirements.length;
  const documentCount = analysis.uploadedDocuments.length;

  return (
    <div className="space-y-5">
      <section className="hero-panel px-7 py-7">
        <div className="grid gap-6 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <div className="min-w-0">
            <p className="panel-label">Caso em andamento</p>
            <h2 className="mt-2 text-3xl font-semibold md:text-[38px]">{analysis.caseName}</h2>
            <p className="mt-3 max-w-3xl text-sm leading-7 text-muted-foreground">
              {analysis.agency} • Edital {analysis.editalNumber} • Sessão em{" "}
              {formatDateTime(analysis.sessionDate)}
            </p>
            <div className="mt-5 grid gap-3 sm:grid-cols-3">
              <QuickFact
                label="Competidor"
                value={formatCompanyIdentifier(analysis.competitorCnpj)}
              />
              <QuickFact label="Documentos" value={String(documentCount)} />
              <QuickFact label="Requisitos" value={String(requirementCount)} />
            </div>
            {analysis.notes ? (
              <div className="workspace-note mt-5 max-w-3xl">
                <p className="panel-label">Observações do caso</p>
                <p className="mt-2">{analysis.notes}</p>
              </div>
            ) : null}
          </div>

          <Card className="surface border-border/70 bg-white/82 shadow-none">
            <CardContent className="grid gap-4 p-5">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="panel-label">Resumo operacional</p>
                  <h3 className="mt-2 text-xl font-semibold">Leitura preliminar</h3>
                </div>
                <StatusBadge status={analysis.overallRisk} />
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <InlineMeta label="Status do caso" valueNode={<StatusBadge status={analysis.status} />} />
                <InlineMeta label="Risco geral" valueNode={<StatusBadge status={analysis.overallRisk} />} />
                <InlineMeta
                  label="Último relatório"
                  value={latestReport?.generatedAt ? formatDateTime(latestReport.generatedAt) : "Ainda não gerado"}
                />
                <InlineMeta
                  label="Síntese"
                  value={latestInsight ? "Com apoio assistido local" : "Determinística"}
                />
              </div>

              <div className="workspace-note">
                <p className="panel-label">Próximo movimento</p>
                <p className="mt-2">
                  Reprocesse quando houver novos documentos ou quando quiser atualizar as consultas
                  públicas, o checklist e a matriz de conformidade.
                </p>
              </div>

              <RerunAnalysisButton
                analysisId={analysis.id}
                size="lg"
                className="w-full justify-center"
              />
            </CardContent>
          </Card>
        </div>
      </section>

      <AnalysisDetailTabs analysis={analysis} />
    </div>
  );
}

function QuickFact({ label, value }: { label: string; value: string }) {
  return (
    <div className="workspace-stat-card-muted">
      <p className="panel-label">{label}</p>
      <p className="mt-2 text-base font-semibold text-slate-900">{value}</p>
    </div>
  );
}

function InlineMeta({
  label,
  value,
  valueNode
}: {
  label: string;
  value?: string;
  valueNode?: ReactNode;
}) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-white/90 px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <div className="mt-2 text-sm font-medium text-slate-900">{valueNode ?? value}</div>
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
