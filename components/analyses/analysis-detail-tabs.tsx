"use client";

import Link from "next/link";
import { ExternalLink, FileText } from "lucide-react";

import { CompliancePanel } from "@/components/analyses/compliance-panel";
import { DocumentsPanel } from "@/components/analyses/documents-panel";
import { RequirementsPanel } from "@/components/analyses/requirements-panel";
import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { SourceModeBadge } from "@/components/shared/source-mode-badge";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCompanyIdentifier, formatDateTime } from "@/lib/format";
import { getPublicSourceConfig } from "@/lib/public-source";
import type { AnalysisDetailView } from "@/types/view-models";

export function AnalysisDetailTabs({ analysis }: { analysis: AnalysisDetailView }) {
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

  const latestReport = analysis.generatedReports[0];
  const latestAiInsight = latestReport?.aiInsight;

  const priorityRequirements = analysis.extractedRequirements
    .filter(
      (requirement) =>
        requirement.requirementMatch?.status === "NON_COMPLIANT" ||
        requirement.requirementMatch?.status === "MANUAL_REVIEW"
    )
    .slice(0, 4);

  return (
    <Tabs defaultValue="overview" className="space-y-6">
      <TabsList className="sticky top-[108px] z-10">
        <TabsTrigger value="overview">Visão geral</TabsTrigger>
        <TabsTrigger value="cnpj">Consulta CNPJ</TabsTrigger>
        <TabsTrigger value="documents">Documentos</TabsTrigger>
        <TabsTrigger value="requirements">Requisitos</TabsTrigger>
        <TabsTrigger value="compliance">Conformidade</TabsTrigger>
        <TabsTrigger value="report">Relatório</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-6">
        <div className="grid gap-4 xl:grid-cols-4">
          <MetricCard
            title="Status do caso"
            value={<StatusBadge status={analysis.status} />}
            description="Situação operacional da análise."
          />
          <MetricCard
            title="Risco geral"
            value={<StatusBadge status={analysis.overallRisk} />}
            description="Síntese preliminar calculada pelo motor de regras."
          />
          <MetricCard
            title="Itens críticos"
            value={`${complianceCounts.NON_COMPLIANT}`}
            description="Itens com aparente não conformidade."
          />
          <MetricCard
            title="Revisão manual"
            value={`${complianceCounts.MANUAL_REVIEW}`}
            description="Itens que exigem leitura humana."
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-[1.1fr_0.9fr]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Identificação</p>
              <CardTitle className="mt-2">Dados do caso</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <InfoItem label="Caso" value={analysis.caseName} />
              <InfoItem label="Órgão" value={analysis.agency} />
              <InfoItem label="Edital" value={analysis.editalNumber} />
              <InfoItem label="Sessão" value={formatDateTime(analysis.sessionDate)} />
              <InfoItem
                label="Competidor"
                value={formatCompanyIdentifier(analysis.competitorCnpj)}
              />
              <InfoItem
                label="Documentos enviados"
                value={String(analysis.uploadedDocuments.length)}
              />
            </CardContent>
          </Card>

          <Card className="overflow-hidden bg-slate-900 text-white">
            <CardHeader>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
                Contexto
              </p>
              <CardTitle className="mt-2 text-white">Leitura executiva</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <p className="text-sm leading-6 text-slate-300">
                {analysis.notes || "Nenhuma observação informada."}
              </p>

              <div className="rounded-[26px] border border-white/10 bg-white/5 p-5">
                <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-slate-400">
                  Último relatório
                </p>
                <p className="mt-3 text-sm leading-6 text-slate-300">
                  {latestReport?.summary ??
                    "O relatório será consolidado após upload e comparação documental."}
                </p>

                {latestAiInsight ? (
                  <div className="mt-4 rounded-[20px] border border-cyan-400/20 bg-cyan-400/10 p-4">
                    <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-cyan-100">
                      Assistente de IA local
                    </p>
                    <p className="mt-2 text-sm leading-6 text-slate-200">
                      {latestAiInsight.executiveSummary}
                    </p>
                    <p className="mt-3 text-xs text-slate-400">
                      Modelo local: {latestAiInsight.model}
                    </p>
                  </div>
                ) : null}

                <Button asChild variant="secondary" className="mt-5">
                  <Link href={`/analyses/${analysis.id}/report`} className="gap-2">
                    Abrir relatório
                    <FileText className="h-4 w-4" />
                  </Link>
                </Button>
              </div>
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="cnpj" className="space-y-6">
        <div className="grid gap-4 xl:grid-cols-[1fr_1fr]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Perfil</p>
              <CardTitle className="mt-2">Empresa consultada</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5 md:grid-cols-2">
              <InfoItem
                label="Razão social"
                value={analysis.companyCheck?.companyName ?? "Não localizado"}
              />
              <InfoItem
                label="Nome fantasia"
                value={analysis.companyCheck?.tradeName ?? "Não informado"}
              />
              <InfoItem
                label="CNPJ"
                value={
                  analysis.companyCheck?.cnpj ??
                  formatCompanyIdentifier(analysis.competitorCnpj)
                }
              />
              <InfoItem
                label="Situação"
                value={analysis.companyCheck?.registrationStatus ?? "Não informada"}
              />
              <InfoItem
                label="Natureza jurídica"
                value={analysis.companyCheck?.legalNature ?? "Não informada"}
              />
              <InfoItem
                label="Atividade principal"
                value={analysis.companyCheck?.primaryActivity ?? "Não informada"}
              />
              <InfoItem
                label="Endereço"
                value={analysis.companyCheck?.address ?? "Não informado"}
              />
              <InfoItem
                label="Consulta"
                value={
                  analysis.companyCheck
                    ? formatDateTime(analysis.companyCheck.checkedAt)
                    : "Sem consulta"
                }
              />
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Sinais</p>
              <CardTitle className="mt-2">Red flags resumidos</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {(analysis.companyCheck?.redFlags ?? []).map((flag) => (
                <div
                  key={flag}
                  className="rounded-[24px] border border-warning/25 bg-warning/10 p-4 text-sm leading-6 text-slate-700"
                >
                  {flag}
                </div>
              ))}
              {!analysis.companyCheck?.redFlags.length ? (
                <div className="rounded-[24px] border border-border bg-secondary/35 p-4 text-sm leading-6 text-muted-foreground">
                  Nenhum alerta resumido disponível.
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {analysis.publicSourceChecks.map((source) => {
            const sourceConfig = getPublicSourceConfig(source.source);

            return (
              <Card key={source.id} className="surface-strong">
                <CardHeader>
                  <div className="flex items-start justify-between gap-4">
                    <div>
                      <p className="panel-label">Fonte pública</p>
                      <CardTitle className="mt-2">{source.source}</CardTitle>
                    </div>
                    <div className="flex flex-wrap justify-end gap-2">
                      <SourceModeBadge mode={sourceConfig.mode} />
                      <StatusBadge status={source.status} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm leading-6 text-slate-700">{source.summary}</p>

                  <div
                    className={`rounded-[24px] border p-4 text-sm leading-6 ${
                      sourceConfig.mode === "assisted"
                        ? "border-warning/20 bg-warning/5 text-slate-700"
                        : "border-success/20 bg-success/5 text-slate-700"
                    }`}
                  >
                    <p className="font-semibold text-slate-900">{sourceConfig.portalLabel}</p>
                    <p className="mt-2">{sourceConfig.queryHint}</p>
                    <p className="mt-2">{sourceConfig.evidenceHint}</p>
                  </div>

                  <ul className="space-y-2 text-sm text-muted-foreground">
                    {source.findings.map((finding) => (
                      <li key={finding} className="rounded-[22px] bg-secondary/35 px-4 py-3">
                        {finding}
                      </li>
                    ))}
                  </ul>

                  <div className="flex flex-wrap gap-3">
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

                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    Consultado em {formatDateTime(source.checkedAt)}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </TabsContent>

      <TabsContent value="documents" className="space-y-6">
        <DocumentsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="requirements" className="space-y-6">
        <Card className="surface-strong">
          <CardHeader>
            <p className="panel-label">Checklist</p>
            <CardTitle className="mt-2">Checklist estruturado do edital</CardTitle>
          </CardHeader>
          <CardContent>
            <p className="text-sm leading-6 text-muted-foreground">
              Revise os itens extraídos e ajuste manualmente quando a redação do edital exigir
              interpretação mais fina.
            </p>
          </CardContent>
        </Card>
        <RequirementsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="compliance" className="space-y-6">
        <div className="grid gap-4 xl:grid-cols-4">
          <MetricCard
            title="Conformes"
            value={`${complianceCounts.COMPLIANT}`}
            description="Atendidos com aderência preliminar."
          />
          <MetricCard
            title="Parciais"
            value={`${complianceCounts.PARTIALLY_COMPLIANT}`}
            description="Há documentação, mas com ressalvas."
          />
          <MetricCard
            title="Não conformes"
            value={`${complianceCounts.NON_COMPLIANT}`}
            description="Possíveis inconsistências mais relevantes."
          />
          <MetricCard
            title="Revisão manual"
            value={`${complianceCounts.MANUAL_REVIEW}`}
            description="Itens com incerteza de leitura ou aderência."
          />
        </div>
        <CompliancePanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="report" className="space-y-6">
        {latestAiInsight ? (
          <Card className="surface-strong border-cyan-200/70 bg-gradient-to-br from-cyan-50 via-white to-slate-50">
            <CardHeader>
              <p className="panel-label">Assistente de IA local</p>
              <CardTitle className="mt-2">Leitura assistida da análise</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-5 xl:grid-cols-[1.1fr_0.9fr]">
              <div>
                <p className="text-sm leading-7 text-slate-700">
                  {latestAiInsight.executiveSummary}
                </p>
                <p className="mt-4 text-xs uppercase tracking-[0.18em] text-muted-foreground">
                  Modelo local {latestAiInsight.model}
                </p>
                <p className="mt-2 text-sm leading-6 text-muted-foreground">
                  {latestAiInsight.cautionNote}
                </p>
              </div>
              <div className="grid gap-4 md:grid-cols-2">
                <InsightListCard
                  title="Achados prioritários"
                  items={latestAiInsight.criticalFindings}
                  emptyText="Nenhum achado adicional resumido pela IA."
                />
                <InsightListCard
                  title="Próximos passos"
                  items={latestAiInsight.nextSteps}
                  emptyText="Nenhuma ação complementar resumida pela IA."
                />
              </div>
            </CardContent>
          </Card>
        ) : null}

        <div className="grid gap-4 xl:grid-cols-[1.05fr_0.95fr]">
          <Card className="overflow-hidden bg-slate-900 text-white">
            <CardHeader>
              <p className="text-[11px] font-semibold uppercase tracking-[0.24em] text-slate-400">
                Relatório
              </p>
              <CardTitle className="mt-2 text-white">Resumo executivo</CardTitle>
            </CardHeader>
            <CardContent className="space-y-5">
              <p className="text-sm leading-6 text-slate-300">
                {latestReport?.summary ??
                  "O relatório será consolidado após a comparação dos documentos com o checklist extraído."}
              </p>
              <Button asChild variant="secondary">
                <Link href={`/analyses/${analysis.id}/report`} className="gap-2">
                  Abrir versão imprimível
                  <FileText className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Prioridades</p>
              <CardTitle className="mt-2">Áreas que merecem atenção</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {latestAiInsight?.manualReviewFocus.length ? (
                <div className="rounded-[24px] border border-border bg-secondary/35 p-4">
                  <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
                    Focos de revisão manual sugeridos pela IA
                  </p>
                  <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
                    {latestAiInsight.manualReviewFocus.map((item) => (
                      <li key={item} className="rounded-[18px] bg-white px-3 py-2">
                        {item}
                      </li>
                    ))}
                  </ul>
                </div>
              ) : null}

              {priorityRequirements.length > 0 ? (
                priorityRequirements.map((requirement) => (
                  <div
                    key={requirement.id}
                    className="rounded-[24px] border border-border bg-secondary/35 p-4"
                  >
                    <div className="mb-3 flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-900">{requirement.title}</p>
                      <StatusBadge
                        status={requirement.requirementMatch?.status ?? "MANUAL_REVIEW"}
                      />
                    </div>
                    <p className="text-sm leading-6 text-muted-foreground">
                      {requirement.requirementMatch?.explanation}
                    </p>
                    <div className="mt-4">
                      <ConfidenceIndicator
                        value={requirement.requirementMatch?.confidenceScore ?? 0.35}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <div className="rounded-[24px] border border-border bg-secondary/35 p-4 text-sm leading-6 text-muted-foreground">
                  Nenhuma prioridade crítica foi destacada até o momento.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>
    </Tabs>
  );
}

function MetricCard({
  title,
  value,
  description
}: {
  title: string;
  value: React.ReactNode;
  description: string;
}) {
  return (
    <Card className="surface-strong bg-gradient-to-br from-white via-white to-slate-50/80">
      <CardContent className="space-y-3 p-6">
        <p className="panel-label">{title}</p>
        <div className="text-3xl font-semibold tracking-tight text-slate-900">{value}</div>
        <p className="text-sm leading-6 text-muted-foreground">{description}</p>
      </CardContent>
    </Card>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-white/75 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-3 text-sm leading-6 text-slate-800">{value}</p>
    </div>
  );
}

function InsightListCard({
  title,
  items,
  emptyText
}: {
  title: string;
  items: string[];
  emptyText: string;
}) {
  return (
    <div className="rounded-[24px] border border-border/70 bg-white/85 p-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.22em] text-muted-foreground">
        {title}
      </p>
      <ul className="mt-3 space-y-2 text-sm leading-6 text-slate-700">
        {items.length > 0 ? (
          items.map((item) => (
            <li key={item} className="rounded-[18px] bg-secondary/40 px-3 py-2">
              {item}
            </li>
          ))
        ) : (
          <li className="rounded-[18px] bg-secondary/40 px-3 py-2 text-muted-foreground">
            {emptyText}
          </li>
        )}
      </ul>
    </div>
  );
}
