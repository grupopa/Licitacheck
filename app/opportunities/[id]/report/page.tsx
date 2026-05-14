import Link from "next/link";
import { ArrowLeft, Download, ExternalLink, FileText } from "lucide-react";
import { notFound, redirect } from "next/navigation";

import { GenerateAiReportButton } from "@/components/analyses/generate-ai-report-button";
import { ReportPrintToolbar } from "@/components/report/report-print-toolbar";
import { CorrectEditalUploadButton } from "@/components/analyses/correct-edital-upload-button";
import {
  AiLabNarrativeReport,
  hasAiLabNarrativeReport
} from "@/components/report/ai-lab-narrative-report";
import { DatabaseUnavailableState } from "@/components/shared/database-unavailable-state";
import { Button } from "@/components/ui/button";
import { buildCanonicalFinalDecisionFromAssessment } from "@/lib/final-decision";
import { parseReportSnapshot, readAiInsightFromSnapshot } from "@/lib/report-snapshot";
import { requireCurrentUser } from "@/server/auth/session";
import { getAnalysisDetail, getAnalysisDocumentDiagnostic } from "@/server/services/analysis-service";

export const dynamic = "force-dynamic";

type Params = {
  params: Promise<{
    id: string;
  }>;
};

function formatAnalysisStatusDescription(status?: string | null) {
  if (status === "deep_analysis_partial") {
    return "Análise parcial realizada com documento técnico. As regras de habilitação e condições jurídicas podem estar no edital principal.";
  }

  if (status === "user_uploaded_edital") {
    return "Análise atualizada com edital enviado.";
  }

  if (status === "extraction_failed") {
    return "Não foi possível ler o documento automaticamente. Envie o edital correto para atualizar a análise.";
  }

  return "Análise preliminar concluída. Não foi possível identificar com segurança o edital principal entre os documentos disponíveis automaticamente. Para analisar habilitação, prazos de entrega, exigências especiais e termo de referência completo, envie o edital correto.";
}

function readOfficialLinks(sourceReferences: unknown) {
  if (!Array.isArray(sourceReferences)) {
    return {
      primaryDocument: null as { label: string; url: string } | null,
      pncpUrl: null as string | null,
      processUrl: null as string | null
    };
  }

  const references = sourceReferences
    .filter((item): item is Record<string, unknown> => Boolean(item) && typeof item === "object")
    .map((item) => ({
      label: typeof item.label === "string" ? item.label : "Fonte",
      url:
        typeof item.documentUrl === "string"
          ? item.documentUrl
          : typeof item.url === "string"
            ? item.url
            : "",
      type: typeof item.type === "string" ? item.type : "",
      source: typeof item.source === "string" ? item.source : "",
      fileName: typeof item.fileName === "string" ? item.fileName : "",
      isPrimary: item.isPrimary === true
    }))
    .filter((item) => item.url);
  const primaryDocument =
    references
      .filter((item) => {
        const normalized = `${item.type} ${item.label} ${item.fileName}`.toLowerCase();
        return item.type === "document" || normalized.includes("arquivo") || normalized.includes("edital");
      })
      .sort((left, right) => scoreOfficialDocument(right) - scoreOfficialDocument(left))[0] ?? null;
  const pncpUrl = references.find(
    (item) => item.source === "pncp" || item.label.toLowerCase().includes("pncp")
  )?.url ?? null;
  const processUrl = references.find((item) => item.label.toLowerCase().includes("processo"))?.url ?? null;

  return {
    primaryDocument: primaryDocument ? { label: primaryDocument.label, url: primaryDocument.url } : null,
    pncpUrl,
    processUrl
  };
}

function scoreOfficialDocument(item: {
  label: string;
  type: string;
  fileName: string;
  isPrimary: boolean;
}) {
  const normalized = `${item.type} ${item.label} ${item.fileName}`
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();
  let score = item.isPrimary ? 1000 : 0;

  if (normalized.includes("edital")) score += 220;
  if (normalized.includes("instrumento convocatorio")) score += 210;
  if (normalized.includes("aviso de contratacao") || normalized.includes("aviso contratacao")) {
    score += 180;
  }
  if (normalized.includes("termo de referencia") || normalized.includes("termo referencia")) {
    score += 160;
  }
  if (normalized.includes("estudo tecnico") || normalized.includes("etp")) score += 80;
  if (normalized.includes(".pdf")) score += 30;
  if (normalized.includes(".docx") || normalized.includes(".doc")) score += 15;
  if (normalized.includes("declaracao")) score -= 80;
  if (normalized.includes("parentesco") || normalized.includes("menor")) score -= 60;

  return score;
}

function hasStrategyMarker(value: unknown, marker: string) {
  return Array.isArray(value)
    ? value.some((item) => String(item).trim().toLowerCase() === marker)
    : false;
}

export default async function OpportunityReportPage({ params }: Params) {
  const { id } = await params;
  const user = await requireCurrentUser();
  const analysis = await getAnalysisDetail(user.id, id).catch(() => undefined);

  if (analysis === undefined) {
    return <DatabaseUnavailableState />;
  }

  if (!analysis) {
    notFound();
  }

  if (analysis.kind !== "OPPORTUNITY_SCOUT") {
    redirect(`/analyses/${analysis.id}/report`);
  }

  // Run both queries in parallel — getAnalysisDocumentDiagnostic is an
  // independent second DB round-trip and does not need analysis first.
  const [latestReport, documentDiagnostic] = await Promise.all([
    Promise.resolve(analysis.generatedReports[0]),
    getAnalysisDocumentDiagnostic(user.id, id).catch(() => null)
  ]);

  const aiInsight = latestReport?.contentSnapshot
    ? readAiInsightFromSnapshot(latestReport.contentSnapshot)
    : null;
  const assessmentFinalDecision = analysis.opportunityAssessment
    ? buildCanonicalFinalDecisionFromAssessment(analysis.opportunityAssessment, {
        agency: analysis.agency,
        sessionDate: analysis.sessionDate.toISOString()
      })
    : null;
  const aiLabFinalDecision = aiInsight?.model === "ai-lab" ? aiInsight.finalDecision : null;
  const finalDecision =
    aiLabFinalDecision ??
    assessmentFinalDecision ??
    (latestReport?.contentSnapshot
      ? parseReportSnapshot(latestReport.contentSnapshot)?.opportunity?.finalDecision
      : null) ??
    aiInsight?.finalDecision;
  const hasPartialDocumentEnrichment = hasStrategyMarker(
    analysis.opportunityAssessment?.strategyActions,
    "analysis_stage:failed_enrichment"
  );
  const needsCorrectEditalUpload =
    documentDiagnostic?.manualCorrectionAction === "UPLOAD_CORRECT_EDITAL";

  const fullReport = aiInsight?.fullReport?.trim() ?? "";
  const hasAiNarrative = hasAiLabNarrativeReport(aiInsight, fullReport);
  // true when AI Lab ran but returned empty narrative fields (partial/fallback result)
  const hasAiLabModelOnly = aiInsight?.model === "ai-lab" && !hasAiNarrative;
  const reportReady = fullReport.length > 0 || Boolean(finalDecision?.summary) || hasAiNarrative || hasAiLabModelOnly;
  const officialLinks = readOfficialLinks(analysis.sourceReferences);

  return (
    <div className="mx-auto w-full max-w-[1040px] space-y-5 px-3 pb-8 sm:px-4 lg:px-6">
      <section className="workspace-intro print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <p className="panel-label">Relatório da licitação</p>
            <h1 className="mt-1 text-2xl font-semibold text-foreground">
              Decisão da licitação
            </h1>
            <p className="mt-2 text-sm text-muted-foreground">
              Visão curta, objetiva e pronta para decisão.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {officialLinks.primaryDocument ? (
              <Button asChild>
                <a href={officialLinks.primaryDocument.url} target="_blank" rel="noreferrer" className="gap-2">
                  <Download className="h-4 w-4" />
                  Baixar edital
                </a>
              </Button>
            ) : null}
            {officialLinks.processUrl ? (
              <Button asChild variant="outline">
                <a href={officialLinks.processUrl} target="_blank" rel="noreferrer" className="gap-2">
                  <ExternalLink className="h-4 w-4" />
                  Processo
                </a>
              </Button>
            ) : null}
            {officialLinks.pncpUrl ? (
              <Button asChild variant="outline">
                <a href={officialLinks.pncpUrl} target="_blank" rel="noreferrer" className="gap-2">
                  <ExternalLink className="h-4 w-4" />
                  Página oficial
                </a>
              </Button>
            ) : null}
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}`} className="gap-2">
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Link>
            </Button>
            <GenerateAiReportButton
              analysisId={analysis.id}
              idleLabel={hasAiNarrative ? "Atualizar AI Lab" : "Gerar com AI Lab"}
              pendingLabel="Analisando edital..."
              variant="outline"
              className="border-border"
              errorClassName="max-w-[220px]"
            />
            <ReportPrintToolbar />
          </div>
        </div>
      </section>

      <section className="surface rounded-[24px] border border-border/70 p-4 sm:p-6 print:border-none print:bg-white print:p-0">
        {!reportReady ? (
          <div className="min-h-[360px] rounded-[16px] border border-dashed border-border bg-card/70 p-6">
            <h2 className="text-lg font-semibold text-foreground">Nenhuma análise gerada</h2>
            <p className="mt-2 text-sm text-muted-foreground">
              Clique em <span className="font-semibold">Gerar com AI Lab</span> para analisar esta licitação.
            </p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="rounded-2xl border border-[#BFDBFE] bg-gradient-to-r from-[#EFF6FF] to-[#F8FAFC] p-5 dark:border-border dark:bg-none dark:from-transparent dark:to-transparent dark:bg-card/60">
              <p className="panel-label">Decisão executiva</p>
              <h2 className="mt-1 text-xl font-semibold text-foreground">
                {finalDecision?.decision ?? aiInsight?.executiveHeadline ?? "ANALISAR"}
              </h2>
              <p className="mt-2 text-sm leading-7 text-muted-foreground">
                {finalDecision?.summary ??
                  aiInsight?.executiveSummary ??
                  "Sem resumo consolidado nesta rodada."}
              </p>
              {hasPartialDocumentEnrichment ? (
                <p className="mt-3 inline-flex rounded-full border border-[#FDE68A] bg-[#FFFBEB] px-3 py-1 text-xs font-semibold text-[#92400E]">
                  Análise preliminar concluída. A recomendação considera as informações oficiais disponíveis.
                </p>
              ) : null}
              {needsCorrectEditalUpload ? (
                <div className="mt-4 rounded-xl border border-[#FDE68A] bg-[#FFFBEB] p-3">
                  <p className="text-sm font-semibold text-[#92400E]">
                    {formatAnalysisStatusDescription(documentDiagnostic.documentAnalysisStatus)}
                  </p>
                  <div className="mt-3">
                    <CorrectEditalUploadButton analysisId={analysis.id} variant="default" />
                  </div>
                </div>
              ) : null}
            </div>

            {hasAiNarrative && aiInsight ? (
              <AiLabNarrativeReport aiInsight={aiInsight} fullReport={fullReport} />
            ) : hasAiLabModelOnly ? (
              // AI Lab ran but returned a partial/fallback result without full narrative
              <div className="flex min-h-[200px] flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-[#FDE68A] bg-[#FFFBEB] p-8 text-center">
                <FileText className="h-10 w-10 text-[#D97706]/60" />
                <div>
                  <p className="text-sm font-semibold text-[#92400E]">Análise AI Lab incompleta</p>
                  <p className="mt-1 text-sm text-[#92400E]/80">
                    O AI Lab processou o edital mas não retornou a narrativa completa. Clique em <span className="font-semibold">Atualizar AI Lab</span> para tentar novamente.
                  </p>
                </div>
                <GenerateAiReportButton
                  analysisId={analysis.id}
                  idleLabel="Atualizar AI Lab"
                  pendingLabel="Analisando edital..."
                  variant="default"
                  errorClassName="max-w-[260px]"
                />
              </div>
            ) : (
              // AI Lab never ran for this analysis
              <div className="flex min-h-[200px] flex-col items-center justify-center gap-4 rounded-2xl border border-dashed border-border bg-card/50 p-8 text-center">
                <FileText className="h-10 w-10 text-muted-foreground/40" />
                <div>
                  <p className="text-sm font-semibold text-foreground">Relatório AI Lab não gerado</p>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Clique em <span className="font-semibold">Gerar com AI Lab</span> para obter a análise completa do edital.
                  </p>
                </div>
                <GenerateAiReportButton
                  analysisId={analysis.id}
                  idleLabel="Gerar com AI Lab"
                  pendingLabel="Analisando edital..."
                  variant="default"
                  errorClassName="max-w-[260px]"
                />
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
