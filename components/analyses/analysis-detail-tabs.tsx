"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { ExternalLink, FileText } from "lucide-react";

import { CompliancePanel } from "@/components/analyses/compliance-panel";
import { DownloadAiLabReportButton } from "@/components/analyses/download-ai-lab-report-button";
import { DocumentsPanel } from "@/components/analyses/documents-panel";
import { EditalDossierPanel } from "@/components/analyses/edital-dossier-panel";
import { RequirementsPanel } from "@/components/analyses/requirements-panel";
import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { SourceModeBadge } from "@/components/shared/source-mode-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCompanyIdentifier, formatDateTime, formatOfficialSessionDateTime } from "@/lib/format";
import { getPublicSourceConfig } from "@/lib/public-source";
import type { AnalysisDetailView } from "@/types/view-models";

const AnalysisChatPanel = dynamic(
  () => import("@/components/analyses/analysis-chat-panel").then((mod) => mod.AnalysisChatPanel),
  { loading: () => <div className="h-72 animate-pulse rounded-lg border border-border bg-white" /> }
);

export function AnalysisDetailTabs({ analysis }: { analysis: AnalysisDetailView }) {
  const isOpportunity = analysis.kind === "OPPORTUNITY_SCOUT";
  const latestReport = analysis.generatedReports[0];
  const latestAiInsight = latestReport?.aiInsight;
  const canDownloadAiLabPdf =
    Boolean(latestAiInsight?.aiLabPdfAvailable) ||
    Boolean(latestAiInsight?.aiLabAnalysisRunId) ||
    Boolean(latestAiInsight?.aiLabProfessionalReport);
  const parsedFields =
    analysis.parsedDocument && typeof analysis.parsedDocument === "object" && "fields" in analysis.parsedDocument
      ? ((analysis.parsedDocument as { fields?: Record<string, { displayValue?: string; status?: string }> }).fields ?? {})
      : {};
  const parsedFieldValue = (key: string) => {
    const field = parsedFields[key];
    return field?.status === "extracted" && field.displayValue ? field.displayValue : "Não encontrado";
  };
  const sessionFieldValue = () => {
    const session = parsedFieldValue("session_datetime");
    if (session !== "Não encontrado") {
      return session;
    }

    const proposalDeadline = parsedFieldValue("proposal_deadline");
    return proposalDeadline !== "Não encontrado" ? proposalDeadline : formatOfficialSessionDateTime(analysis.sessionDate);
  };

  const complianceCounts = analysis.extractedRequirements.reduce(
    (accumulator, requirement) => {
      const status = requirement.requirementMatch?.status;

      if (status) {
        accumulator[status] += 1;
      }

      return accumulator;
    },
    {
      COMPLIANT: 0,
      PARTIALLY_COMPLIANT: 0,
      NON_COMPLIANT: 0,
      MANUAL_REVIEW: 0
    }
  );

  const publicAlerts = analysis.publicSourceChecks.filter(
    (source) => source.status === "ALERT" || source.status === "RESTRICTED"
  ).length;
  const extractionPending = analysis.uploadedDocuments.filter(
    (document) => document.extractionStatus !== "EXTRACTED" || document.unreadable
  ).length;
  const priorityRequirements = analysis.extractedRequirements
    .filter(
      (requirement) =>
        requirement.requirementMatch?.status === "NON_COMPLIANT" ||
        requirement.requirementMatch?.status === "MANUAL_REVIEW"
    )
    .slice(0, 6);

  return (
    <Tabs defaultValue="summary" className="space-y-4">
      <TabsList className="sticky top-[88px] z-10">
        <TabsTrigger value="summary">Resumo</TabsTrigger>
        <TabsTrigger value="dossier">Dossiê</TabsTrigger>
        <TabsTrigger value="checklist">Checklist</TabsTrigger>
        <TabsTrigger value="report">Relatório</TabsTrigger>
      </TabsList>

      <TabsContent value="summary" className="space-y-4">
        <TabHeader
          title="Leitura operacional do caso"
          description="Resumo rápido para identificar riscos, pendências documentais e próximo passo."
        />

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Conformes" value={String(complianceCounts.COMPLIANT)} />
          <StatTile label="Parciais" value={String(complianceCounts.PARTIALLY_COMPLIANT)} />
          <StatTile label="Não conformes" value={String(complianceCounts.NON_COMPLIANT)} />
          <StatTile label="Revisão manual" value={String(complianceCounts.MANUAL_REVIEW)} />
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.15fr)_minmax(320px,0.85fr)]">
          <section className="rounded-lg border border-border bg-white p-4">
            <h3 className="text-base font-semibold text-foreground">Resumo do caso</h3>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <InfoRow label="Caso" value={analysis.caseName} />
              <InfoRow label="Órgão" value={analysis.agency} />
              <InfoRow label="Edital/Pregão" value={analysis.editalNumber} />
              {analysis.pncpControlNumber ? (
                <InfoRow label="ID PNCP" value={analysis.pncpControlNumber} />
              ) : null}
              <InfoRow label="Sessão" value={sessionFieldValue()} />
              {isOpportunity ? (
                <>
                  <InfoRow label="Início propostas" value={parsedFieldValue("proposal_start")} />
                  <InfoRow label="Fim propostas" value={parsedFieldValue("proposal_deadline")} />
                  <InfoRow label="Sessão identificada" value={parsedFieldValue("session_datetime")} />
                  <InfoRow label="Critério" value={parsedFieldValue("judgment_criteria")} />
                  <InfoRow label="Modo disputa" value={parsedFieldValue("dispute_mode")} />
                  <InfoRow label="Plataforma" value={parsedFieldValue("platform")} />
                  <InfoRow label="Exclusivo ME/EPP" value={parsedFieldValue("exclusive_me_epp")} />
                  <InfoRow label="Itens/lotes" value={parsedFieldValue("divided_items")} />
                </>
              ) : null}
              <InfoRow label="Competidor" value={formatCompanyIdentifier(analysis.competitorCnpj)} />
              <InfoRow label="Fontes consultadas" value={String(analysis.publicSourceChecks.length)} />
            </div>

            <div className="mt-4 grid gap-3 md:grid-cols-2">
              <TextCard
                title="Sintese empresarial"
                value={
                  analysis.companyCheck?.riskSummary ??
                  "Sintese empresarial indisponivel nesta rodada."
                }
              />
              <TextCard
                title="Observações internas"
                value={analysis.notes ?? "Sem observações adicionais."}
              />
            </div>
          </section>

          <div className="space-y-4">
            <section className="rounded-lg border border-border bg-white p-4">
              <h3 className="text-base font-semibold text-foreground">Prioridades imediatas</h3>
              <div className="mt-3 space-y-2">
                <InfoRow label="Alertas em fontes publicas" value={String(publicAlerts)} />
                <InfoRow label="Documentos com ressalva" value={String(extractionPending)} />
                <InfoRow label="Itens criticos" value={String(priorityRequirements.length)} />
              </div>
            </section>

            <section className="rounded-lg border border-border bg-white p-4">
              <h3 className="text-base font-semibold text-foreground">Ultimo relatorio</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {latestReport?.summary ?? "Ainda sem consolidação de relatório para este caso."}
              </p>
              {latestAiInsight ? (
                <div className="mt-3 rounded-md border border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30 px-3 py-2">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                    Assistente
                  </p>
                  <p className="mt-1 text-sm text-blue-600 dark:text-blue-400">{latestAiInsight.executiveSummary}</p>
                </div>
              ) : null}
              <Button asChild variant="outline" className="mt-3 w-full border-border">
                <Link href={`/analyses/${analysis.id}/report`} className="gap-2">
                  Abrir relatorio
                  <FileText className="h-4 w-4" />
                </Link>
              </Button>
            </section>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="dossier" className="space-y-4">
        <TabHeader
          title="Dossie e fontes oficiais"
          description="Checklist automático do edital com consulta cadastral e evidências públicas no mesmo fluxo."
        />

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Dossie automatico do edital</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Checklist acionavel com prontidao, pendencias criticas e proximos passos.
            </p>
          </div>
          <EditalDossierPanel analysis={analysis} />
        </section>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.8fr)]">
          <section className="rounded-lg border border-border bg-white p-4">
            <h3 className="text-base font-semibold text-foreground">
              {isOpportunity ? "Perfil da empresa e fontes" : "Consulta cadastral e fontes"}
            </h3>
            <div className="mt-3 grid gap-2 md:grid-cols-2">
              <InfoRow
                label="Razão social"
                value={analysis.companyCheck?.companyName ?? "Não localizada"}
              />
              <InfoRow
                label="Nome fantasia"
                value={analysis.companyCheck?.tradeName ?? "Não informado"}
              />
              <InfoRow
                label="CNPJ"
                value={
                  analysis.companyCheck?.cnpj ?? formatCompanyIdentifier(analysis.competitorCnpj)
                }
              />
              <InfoRow
                label="Situação"
                value={analysis.companyCheck?.registrationStatus ?? "Não informada"}
              />
              <InfoRow
                label="Natureza jurídica"
                value={analysis.companyCheck?.legalNature ?? "Não informada"}
              />
              <InfoRow
                label="Atividade principal"
                value={analysis.companyCheck?.primaryActivity ?? "Não informada"}
              />
              <InfoRow
                label="Endereço"
                value={analysis.companyCheck?.address ?? "Não informado"}
              />
              <InfoRow
                label="Consultado em"
                value={
                  analysis.companyCheck
                    ? formatDateTime(analysis.companyCheck.checkedAt)
                    : "Sem consulta registrada"
                }
              />
            </div>
          </section>

          <section className="rounded-lg border border-border bg-white p-4">
            <h3 className="text-base font-semibold text-foreground">Red flags</h3>
            {analysis.companyCheck?.redFlags.length ? (
              <div className="mt-3 space-y-2">
                {analysis.companyCheck.redFlags.map((flag) => (
                  <div
                    key={flag}
                    className="rounded-md border border-[#FDE68A] bg-[#FFFBEB] px-3 py-2 text-sm text-amber-700 dark:text-amber-300"
                  >
                    {flag}
                  </div>
                ))}
              </div>
            ) : (
              <EmptyPanel text="Nenhum red flag adicional registrado para este CNPJ." />
            )}
          </section>
        </div>

        {analysis.publicSourceChecks.length === 0 ? (
          <EmptyPanel text="Nenhuma fonte publica consolidada nesta rodada." />
        ) : (
          <div className="grid gap-4 xl:grid-cols-2">
            {analysis.publicSourceChecks.map((source) => {
              const sourceConfig = getPublicSourceConfig(source.source);
              return (
                <article key={source.id} className="rounded-lg border border-border bg-white p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-base font-semibold text-foreground">{source.source}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{source.summary}</p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <SourceModeBadge mode={sourceConfig.mode} />
                      <StatusBadge status={source.status} />
                    </div>
                  </div>

                  {source.findings.length > 0 ? (
                    <div className="mt-3 space-y-2">
                      {source.findings.map((finding) => (
                        <div
                          key={finding}
                          className="rounded-md border border-border bg-background px-3 py-2 text-sm text-muted-foreground"
                        >
                          {finding}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="mt-3 rounded-md border border-border bg-background px-3 py-2">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                      Uso da fonte
                    </p>
                    <p className="mt-1 text-sm text-muted-foreground">{sourceConfig.queryHint}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{sourceConfig.evidenceHint}</p>
                  </div>

                  <div className="mt-3 flex flex-wrap gap-2">
                    {sourceConfig.links.map((link) => (
                      <Button
                        key={link.url}
                        asChild
                        size="sm"
                        variant={sourceConfig.mode === "assisted" ? "default" : "outline"}
                      >
                        <a href={link.url} target="_blank" rel="noreferrer" className="gap-2">
                          {link.label}
                          <ExternalLink className="h-4 w-4" />
                        </a>
                      </Button>
                    ))}
                  </div>

                  <p className="mt-3 text-xs text-muted-foreground">
                    Consultado em {formatDateTime(source.checkedAt)}
                  </p>
                </article>
              );
            })}
          </div>
        )}
      </TabsContent>

      <TabsContent value="checklist" className="space-y-4">
        <TabHeader
          title="Checklist documental"
          description="Requisitos, documentos e matriz de conformidade reunidos para fechamento da análise."
        />

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Conformes" value={String(complianceCounts.COMPLIANT)} />
          <StatTile label="Parciais" value={String(complianceCounts.PARTIALLY_COMPLIANT)} />
          <StatTile label="Não conformes" value={String(complianceCounts.NON_COMPLIANT)} />
          <StatTile label="Revisão manual" value={String(complianceCounts.MANUAL_REVIEW)} />
        </div>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Documentos do caso</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Upload, classificação e evidências usadas na auditoria.
            </p>
          </div>
          <DocumentsPanel analysis={analysis} />
        </section>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Requisitos identificados</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Checklist estruturado para revisar exigências e aderência documental.
            </p>
          </div>
          <RequirementsPanel analysis={analysis} />
        </section>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Matriz de conformidade</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Comparação direta entre exigências e documentos do caso.
            </p>
          </div>
          <CompliancePanel analysis={analysis} />
        </section>
      </TabsContent>

      <TabsContent value="report" className="space-y-4">
        <TabHeader
          title="Relatório executivo"
          description="Síntese final do caso com prioridades de revisão e apoio do assistente."
        />

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.1fr)_minmax(320px,0.9fr)]">
          <section className="rounded-lg border border-border bg-white p-4">
            <h3 className="text-base font-semibold text-foreground">Leitura do relatorio</h3>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              {latestReport?.summary ?? "Relatório ainda não consolidado para este caso."}
            </p>
            {latestAiInsight ? (
              <div className="mt-3 rounded-md border border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30 px-3 py-2">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#2563EB]">
                  Assistente local
                </p>
                <p className="mt-1 text-sm text-blue-600 dark:text-blue-400">{latestAiInsight.executiveSummary}</p>
                <p className="mt-1 text-xs text-[#2563EB]">Modelo {latestAiInsight.model}</p>
              </div>
            ) : null}
          </section>

          <section className="rounded-lg border border-border bg-white p-4">
            <h3 className="text-base font-semibold text-foreground">Prioridades de revisão</h3>
            {priorityRequirements.length > 0 ? (
              <div className="mt-3 space-y-2">
                {priorityRequirements.map((requirement) => (
                  <article
                    key={requirement.id}
                    className="rounded-md border border-border bg-background p-3"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="text-sm font-semibold text-foreground">{requirement.title}</p>
                      <StatusBadge status={requirement.requirementMatch?.status ?? "MANUAL_REVIEW"} />
                    </div>
                    <p className="mt-2 text-sm text-muted-foreground">
                      {requirement.requirementMatch?.explanation ??
                        "Aguardando nova comparação documental."}
                    </p>
                    <div className="mt-2">
                      <ConfidenceIndicator
                        value={requirement.requirementMatch?.confidenceScore ?? 0.35}
                      />
                    </div>
                  </article>
                ))}
              </div>
            ) : (
              <EmptyPanel text="Nenhuma prioridade critica destacada nesta rodada." />
            )}
          </section>
        </div>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Assistente</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Chat com contexto dos documentos enviados e resposta orientada para decisao.
            </p>
          </div>
          <AnalysisChatPanel analysisId={analysis.id} />
        </section>

        <Button asChild variant="outline" className="border-border">
          <Link href={`/analyses/${analysis.id}/report`} className="gap-2">
            Abrir versão imprimível
            <FileText className="h-4 w-4" />
          </Link>
        </Button>

        {canDownloadAiLabPdf ? (
          <DownloadAiLabReportButton
            analysisId={analysis.id}
            variant="outline"
            className="border-border"
          />
        ) : null}
      </TabsContent>
    </Tabs>
  );
}

function TabHeader({
  title,
  description
}: {
  title: string;
  description: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-white px-4 py-3">
      <p className="text-lg font-semibold text-foreground">{title}</p>
      <p className="mt-1 text-sm text-muted-foreground">{description}</p>
    </div>
  );
}

function StatTile({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-lg border border-border bg-white px-4 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-foreground">{value}</p>
    </div>
  );
}

function InfoRow({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-sm text-foreground">{value}</p>
    </div>
  );
}

function TextCard({
  title,
  value
}: {
  title: string;
  value: string;
}) {
  return (
    <div className="rounded-md border border-border bg-background px-3 py-2">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">{title}</p>
      <p className="mt-1 text-sm leading-6 text-muted-foreground">{value}</p>
    </div>
  );
}

function EmptyPanel({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-[#D0D5DD] bg-background px-3 py-3 text-sm text-muted-foreground">
      {text}
    </div>
  );
}
