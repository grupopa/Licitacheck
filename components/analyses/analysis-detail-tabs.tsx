"use client";

import Link from "next/link";
import { ExternalLink, FileText, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

import { CompliancePanel } from "@/components/analyses/compliance-panel";
import { DocumentsPanel } from "@/components/analyses/documents-panel";
import { RequirementsPanel } from "@/components/analyses/requirements-panel";
import { AnalysisAssistantPanel } from "@/components/analyses/analysis-assistant-panel";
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
  const isOpportunity = analysis.kind === "OPPORTUNITY_SCOUT";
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
    .slice(0, 4);

  return (
    <Tabs defaultValue="overview" className="space-y-5">
      <TabsList className="sticky top-[104px] z-10">
        <TabsTrigger value="overview">Visão geral</TabsTrigger>
        <TabsTrigger value="cnpj">{isOpportunity ? "Fontes" : "Consulta CNPJ"}</TabsTrigger>
        <TabsTrigger value="documents">Documentos</TabsTrigger>
        <TabsTrigger value="requirements">Requisitos</TabsTrigger>
        <TabsTrigger value="compliance">Conformidade</TabsTrigger>
        <TabsTrigger value="assistant">Assistente</TabsTrigger>
        <TabsTrigger value="report">Relatorio</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-5">
        <SectionIntro
          eyebrow="Visão consolidada"
          title="Leitura rápida do caso"
          description="Priorize o que já está consistente, o que ainda depende de revisão humana e o que pede diligência adicional."
        />

        <div className="grid gap-4 xl:grid-cols-4">
          <MetricCard
            title="Itens conformes"
            value={String(complianceCounts.COMPLIANT)}
            description="Requisitos com aderência preliminar identificada."
          />
          <MetricCard
            title="Ressalvas"
            value={String(complianceCounts.PARTIALLY_COMPLIANT)}
            description="Há documento relacionado, mas com alertas relevantes."
          />
          <MetricCard
            title="Pontos críticos"
            value={String(complianceCounts.NON_COMPLIANT)}
            description="Possíveis inconsistências de maior prioridade."
          />
          <MetricCard
            title="Pendências de leitura"
            value={String(complianceCounts.MANUAL_REVIEW)}
            description="Itens ainda dependentes de revisão humana."
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(320px,0.92fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Resumo operacional</p>
              <CardTitle className="mt-2">Dados e contexto do caso</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4">
              <div className="grid gap-4 md:grid-cols-2">
                <InfoItem label="Caso" value={analysis.caseName} />
                <InfoItem label="Órgão" value={analysis.agency} />
                <InfoItem label="Edital" value={analysis.editalNumber} />
                <InfoItem label="Sessão" value={formatDateTime(analysis.sessionDate)} />
                <InfoItem
                  label="Competidor"
                  value={formatCompanyIdentifier(analysis.competitorCnpj)}
                />
                <InfoItem
                  label="Consultas públicas"
                  value={String(analysis.publicSourceChecks.length)}
                />
              </div>

              <div className="grid gap-4 lg:grid-cols-2">
                <div className="workspace-note">
                  <p className="panel-label">Síntese empresarial</p>
                  <p className="mt-2">
                    {analysis.companyCheck?.riskSummary ??
                      "A síntese empresarial será atualizada após a consulta do CNPJ e das fontes públicas."}
                  </p>
                </div>
                <div className="workspace-note">
                  <p className="panel-label">Observações internas</p>
                  <p className="mt-2">
                    {analysis.notes ?? "Nenhuma observação adicional registrada."}
                  </p>
                </div>
              </div>
            </CardContent>
          </Card>

          <div className="grid gap-4">
            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Prioridades da leitura</p>
                <CardTitle className="mt-2">Focos imediatos</CardTitle>
              </CardHeader>
              <CardContent className="grid gap-3">
                <PriorityBox
                  label="Alertas públicos"
                  value={String(publicAlerts)}
                  description="Ocorrências relevantes nas fontes oficiais e assistidas."
                />
                <PriorityBox
                  label="Documentos com ressalva"
                  value={String(extractionPending)}
                  description="Arquivos com baixa legibilidade ou extração pendente."
                />
                <PriorityBox
                  label="Itens para revisão"
                  value={String(priorityRequirements.length)}
                  description="Requisitos que merecem leitura humana primeiro."
                />
              </CardContent>
            </Card>

            <Card className="surface-strong">
              <CardHeader>
                <p className="panel-label">Relatório executivo</p>
                <CardTitle className="mt-2">Última leitura consolidada</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <p className="text-sm leading-7 text-slate-700">
                  {latestReport?.summary ??
                    "O relatório passa a consolidar o caso assim que os requisitos e os documentos forem comparados."}
                </p>

                {latestAiInsight ? (
                  <div className="workspace-note border-primary/15 bg-primary/5">
                    <p className="panel-label text-primary">Apoio assistido local</p>
                    <p className="mt-2">{latestAiInsight.executiveSummary}</p>
                  </div>
                ) : null}

                <Button asChild variant="outline">
                  <Link href={`/analyses/${analysis.id}/report`} className="gap-2">
                    Abrir relatório imprimível
                    <FileText className="h-4 w-4" />
                  </Link>
                </Button>
              </CardContent>
            </Card>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="cnpj" className="space-y-5">
        <SectionIntro
          eyebrow="Consulta de competidor"
          title="Leitura cadastral e fontes públicas"
          description="Revise o perfil do CNPJ, os sinais resumidos e a leitura consolidada de cada fonte consultada."
        />

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(300px,0.8fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Perfil cadastral</p>
              <CardTitle className="mt-2">Empresa consultada</CardTitle>
            </CardHeader>
            <CardContent className="grid gap-4 md:grid-cols-2">
              <InfoItem
                label="Razão social"
                value={analysis.companyCheck?.companyName ?? "Não localizada"}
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
                label="Consultado em"
                value={
                  analysis.companyCheck
                    ? formatDateTime(analysis.companyCheck.checkedAt)
                    : "Sem consulta registrada"
                }
              />
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Sinais resumidos</p>
              <CardTitle className="mt-2">Pontos que merecem leitura</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {analysis.companyCheck?.redFlags.length ? (
                analysis.companyCheck.redFlags.map((flag) => (
                  <div
                    key={flag}
                    className="rounded-[22px] border border-warning/20 bg-warning/10 px-4 py-4 text-sm leading-6 text-slate-700"
                  >
                    {flag}
                  </div>
                ))
              ) : (
                <div className="workspace-note">
                  Nenhum alerta resumido adicional foi registrado para este CNPJ.
                </div>
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-2">
          {analysis.publicSourceChecks.map((source) => {
            const sourceConfig = getPublicSourceConfig(source.source);

            return (
              <Card key={source.id} className="surface-strong">
                <CardHeader>
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div>
                      <p className="panel-label">Fonte pública</p>
                      <CardTitle className="mt-2">{source.source}</CardTitle>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <SourceModeBadge mode={sourceConfig.mode} />
                      <StatusBadge status={source.status} />
                    </div>
                  </div>
                </CardHeader>
                <CardContent className="space-y-4">
                  <p className="text-sm leading-7 text-slate-700">{source.summary}</p>

                  {source.findings.length > 0 ? (
                    <div className="space-y-2">
                      {source.findings.map((finding) => (
                        <div key={finding} className="workspace-note bg-secondary/30">
                          {finding}
                        </div>
                      ))}
                    </div>
                  ) : null}

                  <div className="workspace-note">
                    <p className="panel-label">Uso da fonte</p>
                    <p className="mt-2">{sourceConfig.queryHint}</p>
                    <p className="mt-2 text-muted-foreground">{sourceConfig.evidenceHint}</p>
                  </div>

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

                  <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
                    Consultado em {formatDateTime(source.checkedAt)}
                  </p>
                </CardContent>
              </Card>
            );
          })}
        </div>
      </TabsContent>

      <TabsContent value="documents" className="space-y-5">
        <SectionIntro
          eyebrow="Carga documental"
          title="Upload e classificação"
          description="Centralize edital, termo, habilitação e evidências complementares em uma mesma trilha de trabalho."
        />
        <DocumentsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="requirements" className="space-y-5">
        <SectionIntro
          eyebrow="Checklist do edital"
          title="Requisitos estruturados"
          description="Revise os itens extraídos e ajuste a redação sempre que a interpretação do edital exigir refinamento humano."
        />
        <RequirementsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="compliance" className="space-y-5">
        <SectionIntro
          eyebrow="Comparação documental"
          title="Matriz de conformidade"
          description="Veja rapidamente o que está aderente, o que ainda tem ressalvas e onde concentrar a revisão manual."
        />

        <div className="grid gap-4 xl:grid-cols-4">
          <MetricCard
            title="Conformes"
            value={String(complianceCounts.COMPLIANT)}
            description="Atendidos com aderência preliminar."
          />
          <MetricCard
            title="Parciais"
            value={String(complianceCounts.PARTIALLY_COMPLIANT)}
            description="Há documentação, mas com ressalvas."
          />
          <MetricCard
            title="Não conformes"
            value={String(complianceCounts.NON_COMPLIANT)}
            description="Possíveis inconsistências mais relevantes."
          />
          <MetricCard
            title="Revisão manual"
            value={String(complianceCounts.MANUAL_REVIEW)}
            description="Itens com incerteza de leitura ou aderência."
          />
        </div>

        <CompliancePanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="assistant" className="space-y-5">
        <SectionIntro
          eyebrow="Assistente de linguagem natural"
          title="Pergunte sobre o edital e os documentos"
          description="Digite sua pergunta livremente para gerar checklist, pendencias e acoes recomendadas com base no caso atual."
        />
        <AnalysisAssistantPanel analysisId={analysis.id} analysisKind={analysis.kind} />
      </TabsContent>

      <TabsContent value="report" className="space-y-5">
        <SectionIntro
          eyebrow="Leitura executiva"
          title="Resumo e encaminhamento"
          description="Consuma a síntese do caso aqui e abra a versão imprimível quando precisar compartilhar ou salvar em PDF."
          action={
            <Button asChild variant="outline">
              <Link href={`/analyses/${analysis.id}/report`} className="gap-2">
                Abrir versão imprimível
                <FileText className="h-4 w-4" />
              </Link>
            </Button>
          }
        />

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(320px,0.92fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Resumo consolidado</p>
              <CardTitle className="mt-2">Leitura do relatório</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-7 text-slate-700">
                {latestReport?.summary ??
                  "O relatório será consolidado assim que a comparação documental for concluída."}
              </p>

              {latestAiInsight ? (
                <div className="workspace-note border-primary/15 bg-primary/5">
                  <p className="panel-label text-primary">Assistente local</p>
                  <p className="mt-2">{latestAiInsight.executiveSummary}</p>
                  <p className="mt-3 text-xs text-muted-foreground">
                    Modelo {latestAiInsight.model}
                  </p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Áreas de atenção</p>
              <CardTitle className="mt-2">O que revisar primeiro</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {latestAiInsight?.manualReviewFocus.length ? (
                <div className="workspace-note border-primary/10 bg-primary/5">
                  <p className="panel-label text-primary">Focos sugeridos pela IA</p>
                  <ul className="mt-3 space-y-2">
                    {latestAiInsight.manualReviewFocus.map((item) => (
                      <li key={item} className="rounded-[18px] bg-white px-3 py-2 text-sm leading-6">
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
                    className="rounded-[24px] border border-border/70 bg-secondary/35 p-4"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <p className="font-semibold text-slate-900">{requirement.title}</p>
                      <StatusBadge
                        status={requirement.requirementMatch?.status ?? "MANUAL_REVIEW"}
                      />
                    </div>
                    <p className="mt-3 text-sm leading-6 text-muted-foreground">
                      {requirement.requirementMatch?.explanation ??
                        "Item aguardando nova comparação documental."}
                    </p>
                    <div className="mt-4">
                      <ConfidenceIndicator
                        value={requirement.requirementMatch?.confidenceScore ?? 0.35}
                      />
                    </div>
                  </div>
                ))
              ) : (
                <div className="workspace-note">
                  Nenhuma prioridade crítica adicional foi destacada até o momento.
                </div>
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>
    </Tabs>
  );
}

function SectionIntro({
  eyebrow,
  title,
  description,
  action
}: {
  eyebrow: string;
  title: string;
  description: string;
  action?: ReactNode;
}) {
  return (
    <section className="workspace-intro">
      <div className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div className="max-w-3xl">
          <p className="panel-label">{eyebrow}</p>
          <h3 className="mt-2 text-2xl font-semibold md:text-[32px]">{title}</h3>
          <p className="mt-2 text-sm leading-7 text-muted-foreground">{description}</p>
        </div>
        {action ? <div className="shrink-0">{action}</div> : null}
      </div>
    </section>
  );
}

function MetricCard({
  title,
  value,
  description
}: {
  title: string;
  value: string;
  description: string;
}) {
  return (
    <div className="workspace-stat-card">
      <p className="panel-label">{title}</p>
      <p className="mt-3 text-3xl font-semibold tracking-tight text-slate-900">{value}</p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{description}</p>
    </div>
  );
}

function PriorityBox({
  label,
  value,
  description
}: {
  label: string;
  value: string;
  description: string;
}) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-secondary/30 px-4 py-4">
      <div className="flex items-center justify-between gap-4">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          {label}
        </p>
        <p className="text-2xl font-semibold tracking-tight text-slate-900">{value}</p>
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-700">{description}</p>
    </div>
  );
}

function InfoItem({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-white/85 px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-sm leading-6 text-slate-800">{value}</p>
    </div>
  );
}

