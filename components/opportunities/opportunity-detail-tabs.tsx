"use client";

import Link from "next/link";
import { FileText, LineChart, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

import { CompliancePanel } from "@/components/analyses/compliance-panel";
import { DocumentsPanel } from "@/components/analyses/documents-panel";
import { RequirementsPanel } from "@/components/analyses/requirements-panel";
import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCurrencyBRL, formatPercent } from "@/lib/format";
import type { AnalysisDetailView, OpportunityFindingView } from "@/types/view-models";

const COMPETITION_LABELS = {
  LOW: "Baixa",
  MEDIUM: "Média",
  HIGH: "Alta",
  MANUAL_REVIEW: "Revisão manual"
} as const;

export function OpportunityDetailTabs({ analysis }: { analysis: AnalysisDetailView }) {
  const opportunity = analysis.opportunityAssessment;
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
  const items = opportunity?.items ?? [];
  const pricingInsights = opportunity?.pricingInsights ?? [];
  const clarificationPoints = opportunity?.clarificationPoints ?? [];
  const impugnationPoints = opportunity?.impugnationPoints ?? [];

  return (
    <Tabs defaultValue="overview" className="space-y-5">
      <TabsList className="sticky top-[104px] z-10">
        <TabsTrigger value="overview">Visão geral</TabsTrigger>
        <TabsTrigger value="documents">Documentos</TabsTrigger>
        <TabsTrigger value="requirements">Requisitos</TabsTrigger>
        <TabsTrigger value="qualification">Habilitação</TabsTrigger>
        <TabsTrigger value="strategy">Estratégia</TabsTrigger>
        <TabsTrigger value="report">Relatório</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-5">
        <SectionIntro
          eyebrow="Leitura do certame"
          title="Objeto, mercado e viabilidade operacional"
          description="Concentre aqui a primeira leitura da oportunidade, os itens detectados e a referência histórica local de preço e concorrência."
        />

        <div className="grid gap-4 xl:grid-cols-4">
          <MetricCard
            title="Itens detectados"
            value={String(items.length)}
            description="Itens ou lotes extraídos do edital e do termo."
          />
          <MetricCard
            title="Esclarecimentos"
            value={String(clarificationPoints.length)}
            description="Pontos que merecem pergunta formal ao órgão."
          />
          <MetricCard
            title="Impugnação"
            value={String(impugnationPoints.length)}
            description="Pontos com potencial de questionamento mais forte."
          />
          <MetricCard
            title="Documentos-chave"
            value={String(opportunity?.requiredDocumentHighlights.length ?? 0)}
            description="Destaques da habilitação e qualificação."
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Síntese do objeto</p>
              <CardTitle className="mt-2">Oportunidade em leitura</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <InfoBlock
                label="Objeto da contratação"
                value={
                  opportunity?.procurementObject ??
                  "Envie edital e termo de referência para estruturar o objeto."
                }
              />
              <InfoBlock
                label="Contexto operacional"
                value={
                  opportunity?.procurementContext ??
                  "Cronograma, execução e entrega ainda dependem de leitura estruturada."
                }
              />
              <div className="grid gap-4 md:grid-cols-2">
                <InfoBlock
                  label="Competitividade estimada"
                  value={
                    opportunity
                      ? `${COMPETITION_LABELS[opportunity.competitionLevel]} — ${opportunity.competitionSummary ?? "Sem síntese consolidada."}`
                      : "Ainda sem base suficiente."
                  }
                />
                <InfoBlock
                  label="Valor referencial estimado"
                  value={
                    opportunity?.estimatedTotalValueCents
                      ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                      : "Sem total estimado confiável."
                  }
                />
              </div>
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Direcionamento inicial</p>
              <CardTitle className="mt-2">Leitura executiva</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="workspace-note">
                <p className="panel-label">Concorrência</p>
                <p className="mt-2">
                  {opportunity?.competitionSummary ??
                    "A concorrência passa a ser estimada após a leitura do edital e do termo."}
                </p>
              </div>
              <div className="workspace-note">
                <p className="panel-label">Qualificação técnica</p>
                <p className="mt-2">
                  {opportunity?.technicalQualificationNote ??
                    "A nota técnica será gerada quando a habilitação for estruturada."}
                </p>
              </div>
              <Button asChild variant="outline">
                <Link href={`/opportunities/${analysis.id}/report`} className="gap-2">
                  Abrir relatório imprimível
                  <FileText className="h-4 w-4" />
                </Link>
              </Button>
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(320px,0.95fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Itens e quantitativos</p>
              <CardTitle className="mt-2">Leitura estruturada do escopo</CardTitle>
            </CardHeader>
            <CardContent>
              {items.length > 0 ? (
                <div className="space-y-3">
                  {items.map((item) => (
                    <div
                      key={`${item.itemLabel}-${item.unit ?? "na"}`}
                      className="rounded-[22px] border border-border/70 bg-white/85 px-4 py-4"
                    >
                      <div className="flex flex-col gap-3 md:flex-row md:items-start md:justify-between">
                        <div className="min-w-0">
                          <p className="font-semibold text-slate-900">{item.itemLabel}</p>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {item.quantity
                              ? `${item.quantity} ${item.unit ?? "unidade(s)"}`
                              : "Quantidade não estruturada com segurança."}
                          </p>
                        </div>
                        <div className="min-w-[180px]">
                          <ConfidenceIndicator value={item.confidence} />
                        </div>
                      </div>
                      {item.notes.length > 0 ? (
                        <div className="mt-3 flex flex-wrap gap-2">
                          {item.notes.map((note) => (
                            <span
                              key={note}
                              className="rounded-full border border-border/70 bg-secondary/35 px-3 py-1 text-xs text-slate-700"
                            >
                              {note}
                            </span>
                          ))}
                        </div>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyOpportunityMessage message="Envie edital e termo de referência para extrair itens, quantitativos e unidade de medida." />
              )}
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="panel-label">Preço e concorrência</p>
                  <CardTitle className="mt-2">Histórico local de referência</CardTitle>
                </div>
                <LineChart className="h-5 w-5 text-primary" />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {pricingInsights.length > 0 ? (
                pricingInsights.map((insight) => (
                  <div
                    key={`${insight.familyKey}-${insight.itemTitle}`}
                    className="rounded-[22px] border border-border/70 bg-white/85 px-4 py-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-slate-900">{insight.itemTitle}</p>
                        <p className="mt-1 text-sm text-muted-foreground">
                          {insight.familyLabel}
                        </p>
                      </div>
                      <StatusBadge status={mapCompetitionRisk(insight.competitionLevel)} />
                    </div>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <MiniInfo
                        label="Média unitária"
                        value={
                          insight.averageUnitPriceCents
                            ? formatCurrencyBRL(insight.averageUnitPriceCents)
                            : "Sem faixa"
                        }
                      />
                      <MiniInfo
                        label="Fornecedores publicados"
                        value={
                          insight.averagePublishedSuppliers
                            ? String(insight.averagePublishedSuppliers)
                            : "Sem base"
                        }
                      />
                      <MiniInfo
                        label="Amostras"
                        value={String(insight.referenceCount)}
                      />
                      <MiniInfo
                        label="Faixa histórica"
                        value={
                          insight.priceRangeMinCents && insight.priceRangeMaxCents
                            ? `${formatCurrencyBRL(insight.priceRangeMinCents)} a ${formatCurrencyBRL(insight.priceRangeMaxCents)}`
                            : "Sem faixa"
                        }
                      />
                      <MiniInfo
                        label="Confiança"
                        value={formatPercent(insight.confidence)}
                      />
                    </div>
                    <p className="mt-3 text-sm leading-6 text-slate-700">{insight.summary}</p>
                    <div className="mt-3 grid gap-3 sm:grid-cols-2">
                      <MiniInfo
                        label="Última referência"
                        value={insight.lastReferenceDate ?? "Sem data consolidada"}
                      />
                      <MiniInfo
                        label="Fonte"
                        value={insight.source === "pncp_api" ? "PNCP oficial" : "Base comparativa local"}
                      />
                    </div>
                    {insight.matchedItemLabel ? (
                      <p className="mt-3 text-xs leading-5 text-muted-foreground">
                        Item de referência: {insight.matchedItemLabel}
                      </p>
                    ) : null}
                    {insight.officialSourceUrl ? (
                      <Button asChild variant="ghost" className="mt-2 h-auto px-0 py-0 text-sm">
                        <a href={insight.officialSourceUrl} target="_blank" rel="noreferrer">
                          Abrir referência oficial no PNCP
                        </a>
                      </Button>
                    ) : null}
                  </div>
                ))
              ) : (
                <EmptyOpportunityMessage message="As referências históricas locais aparecerão aqui após a leitura do objeto e dos itens." />
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="documents" className="space-y-5">
        <SectionIntro
          eyebrow="Carga documental"
          title="Edital, termo e anexos de participação"
          description="Suba o edital, o termo de referência e os documentos que vão sustentar a decisão de entrar ou não na disputa."
        />
        <DocumentsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="requirements" className="space-y-5">
        <SectionIntro
          eyebrow="Checklist do edital"
          title="Exigências estruturadas"
          description="Revise a extração das cláusulas de habilitação, qualificação e declarações antes de montar a estratégia de participação."
        />
        <RequirementsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="qualification" className="space-y-5">
        <SectionIntro
          eyebrow="Habilitação"
          title="Matriz documental da participação"
          description="Compare as exigências detectadas com os documentos já enviados para identificar lacunas, prioridades e pontos frágeis."
        />

        <div className="grid gap-4 xl:grid-cols-4">
          <MetricCard
            title="Conformes"
            value={String(complianceCounts.COMPLIANT)}
            description="Itens da habilitação com aderência preliminar."
          />
          <MetricCard
            title="Parciais"
            value={String(complianceCounts.PARTIALLY_COMPLIANT)}
            description="Há documento, mas ainda com ressalva relevante."
          />
          <MetricCard
            title="Não conformes"
            value={String(complianceCounts.NON_COMPLIANT)}
            description="Pontos que podem impedir ou enfraquecer a participação."
          />
          <MetricCard
            title="Revisão manual"
            value={String(complianceCounts.MANUAL_REVIEW)}
            description="Itens que precisam de leitura humana antes da decisão."
          />
        </div>

        <CompliancePanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="strategy" className="space-y-5">
        <SectionIntro
          eyebrow="Clareza e reação"
          title="Esclarecimentos, impugnação e plano de ação"
          description="Veja os pontos que merecem pergunta formal, os sinais com potencial de impugnação e uma trilha objetiva para preparar a entrada no certame."
        />

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Esclarecimentos</p>
              <CardTitle className="mt-2">Pontos que merecem pergunta formal</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {clarificationPoints.length > 0 ? (
                clarificationPoints.map((finding) => (
                  <FindingCard key={finding.title} finding={finding} />
                ))
              ) : (
                <EmptyOpportunityMessage message="Nenhum ponto forte de esclarecimento foi detectado automaticamente no texto atual." />
              )}
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="panel-label">Impugnação</p>
                  <CardTitle className="mt-2">Sinais que merecem análise mais dura</CardTitle>
                </div>
                <ShieldAlert className="h-5 w-5 text-warning" />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {impugnationPoints.length > 0 ? (
                impugnationPoints.map((finding) => (
                  <FindingCard key={finding.title} finding={finding} />
                ))
              ) : (
                <EmptyOpportunityMessage message="Nenhum ponto crítico de impugnação automática apareceu no texto atual. A revisão jurídica continua recomendável." />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Plano de ação</p>
              <CardTitle className="mt-2">Como entrar melhor preparado</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {opportunity?.strategyActions.length ? (
                opportunity.strategyActions.map((action) => (
                  <div
                    key={action}
                    className="rounded-[20px] border border-border/70 bg-white/85 px-4 py-4 text-sm leading-6 text-slate-700"
                  >
                    {action}
                  </div>
                ))
              ) : (
                <EmptyOpportunityMessage message="As ações sugeridas aparecerão aqui após a leitura do edital e do termo." />
              )}
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Documentos críticos</p>
              <CardTitle className="mt-2">O que separar primeiro</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {opportunity?.requiredDocumentHighlights.length ? (
                opportunity.requiredDocumentHighlights.map((item) => (
                  <div
                    key={item}
                    className="rounded-[20px] border border-border/70 bg-secondary/35 px-4 py-3 text-sm text-slate-700"
                  >
                    {item}
                  </div>
                ))
              ) : (
                <EmptyOpportunityMessage message="Os destaques documentais aparecerão quando a habilitação for estruturada." />
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="report" className="space-y-5">
        <SectionIntro
          eyebrow="Leitura executiva"
          title="Resumo da oportunidade"
          description="Abra a versão estruturada para impressão ou PDF quando precisar compartilhar internamente a leitura do certame."
          action={
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}/report`} className="gap-2">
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
                  "O relatório será consolidado assim que edital, termo e habilitação forem processados."}
              </p>

              {latestAiInsight ? (
                <div className="workspace-note border-primary/15 bg-primary/5">
                  <p className="panel-label text-primary">Assistente local</p>
                  <p className="mt-2">{latestAiInsight.executiveSummary}</p>
                </div>
              ) : null}
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Foco imediato</p>
              <CardTitle className="mt-2">Pontos para agir agora</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              {(clarificationPoints.length > 0 || impugnationPoints.length > 0) ? (
                [...clarificationPoints.slice(0, 2), ...impugnationPoints.slice(0, 2)].map(
                  (finding) => (
                    <div
                      key={finding.title}
                      className="rounded-[22px] border border-border/70 bg-secondary/35 px-4 py-4"
                    >
                      <p className="font-semibold text-slate-900">{finding.title}</p>
                      <p className="mt-2 text-sm leading-6 text-muted-foreground">
                        {finding.suggestedAction}
                      </p>
                    </div>
                  )
                )
              ) : (
                <EmptyOpportunityMessage message="Nenhuma prioridade automática adicional foi destacada. Use a revisão humana para decidir a entrada na disputa." />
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

function InfoBlock({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-white/85 px-4 py-4">
      <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-sm leading-6 text-slate-800">{value}</p>
    </div>
  );
}

function MiniInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-[18px] bg-secondary/35 px-3 py-3">
      <p className="text-[11px] font-semibold uppercase tracking-[0.18em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-2 text-sm font-medium text-slate-900">{value}</p>
    </div>
  );
}

function FindingCard({
  finding
}: {
  finding: OpportunityFindingView;
}) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-white/85 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-slate-900">{finding.title}</p>
        <StatusBadge status={finding.severity === "critical" ? "HIGH" : "MEDIUM"} />
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-700">{finding.description}</p>
      <div className="mt-3 grid gap-3">
        <InfoBlock label="Ação sugerida" value={finding.suggestedAction} />
        <InfoBlock label="Leitura normativa" value={finding.legalBasis} />
      </div>
    </div>
  );
}

function EmptyOpportunityMessage({ message }: { message: string }) {
  return (
    <div className="workspace-note">
      {message}
    </div>
  );
}

function mapCompetitionRisk(level: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW") {
  switch (level) {
    case "HIGH":
      return "HIGH" as const;
    case "LOW":
      return "LOW" as const;
    default:
      return "MEDIUM" as const;
  }
}
