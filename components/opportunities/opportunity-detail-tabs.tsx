"use client";

import Link from "next/link";
import { FileText, LineChart, ShieldAlert } from "lucide-react";
import type { ReactNode } from "react";

import { CompliancePanel } from "@/components/analyses/compliance-panel";
import { AnalysisAssistantPanel } from "@/components/analyses/analysis-assistant-panel";
import { DocumentsPanel } from "@/components/analyses/documents-panel";
import { RequirementsPanel } from "@/components/analyses/requirements-panel";
import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { Badge } from "@/components/ui/badge";
import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCurrencyBRL, formatPercent } from "@/lib/format";
import type {
  AnalysisDetailView,
  OpportunityFindingView,
  OpportunityItemView,
  PricingInsightView
} from "@/types/view-models";

const COMPETITION_LABELS = {
  LOW: "Baixa",
  MEDIUM: "Media",
  HIGH: "Alta",
  MANUAL_REVIEW: "Revisao manual"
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
  const qualificationDocuments = analysis.uploadedDocuments.filter(
    (document) => document.bucket === "QUALIFICACAO"
  );
  const qualificationChecklistOnly = qualificationDocuments.length === 0;
  const pricingInsights = opportunity?.pricingInsights ?? [];
  const comparablePricingInsights = pricingInsights.filter(hasComparableMarketInsight);
  const manualPricingInsights = pricingInsights.filter(
    (insight) => !hasComparableMarketInsight(insight)
  );
  const clarificationPoints = opportunity?.clarificationPoints ?? [];
  const impugnationPoints = opportunity?.impugnationPoints ?? [];
  const technicalRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.category === "QUALIFICACAO_TECNICA"
  ).length;
  const declarationRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.category === "DECLARACOES"
  ).length;
  const fiscalRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.category === "REGULARIDADE_FISCAL_TRABALHISTA"
  ).length;
  const requirementCategoryCount = new Set(
    analysis.extractedRequirements.map((requirement) => requirement.category)
  ).size;

  return (
    <Tabs defaultValue="overview" className="space-y-5">
      <TabsList className="sticky top-[104px] z-10">
        <TabsTrigger value="overview">Visao geral</TabsTrigger>
        <TabsTrigger value="documents">Documentos</TabsTrigger>
        <TabsTrigger value="requirements">Requisitos</TabsTrigger>
        <TabsTrigger value="qualification">Habilitacao</TabsTrigger>
        <TabsTrigger value="strategy">Estrategia</TabsTrigger>
        <TabsTrigger value="assistant">Assistente</TabsTrigger>
        <TabsTrigger value="report">Relatorio</TabsTrigger>
      </TabsList>

      <TabsContent value="overview" className="space-y-5">
        <SectionIntro
          eyebrow="Leitura do certame"
          title="Objeto, mercado e viabilidade operacional"
          description="Concentre aqui a primeira leitura da oportunidade, os itens detectados, o status executivo e a referencia historica de preco e concorrencia."
        />

        <div className="grid gap-4 xl:grid-cols-5">
          <MetricCard
            title="Status executivo"
            value={mapExecutiveStatusLabel(opportunity?.executiveStatus ?? null)}
            description="Sinal de priorizacao comercial da oportunidade."
          />
          <MetricCard
            title="Itens detectados"
            value={String(items.length)}
            description="Itens ou lotes extraidos do edital e do termo."
          />
          <MetricCard
            title="Esclarecimentos"
            value={String(clarificationPoints.length)}
            description="Pontos que merecem pergunta formal ao orgao."
          />
          <MetricCard
            title="Impugnacao"
            value={String(impugnationPoints.length)}
            description="Pontos com potencial de questionamento mais forte."
          />
          <MetricCard
            title="Documentos-chave"
            value={String(opportunity?.requiredDocumentHighlights.length ?? 0)}
            description="Destaques da habilitacao e qualificacao."
          />
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Sintese do objeto</p>
              <CardTitle className="mt-2">Oportunidade em leitura</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <InfoBlock
                label="Objeto da contratacao"
                value={
                  opportunity?.procurementObject ??
                  "Envie edital e termo de referencia para estruturar o objeto."
                }
              />
              <InfoBlock
                label="Contexto operacional"
                value={
                  opportunity?.procurementContext ??
                  "Cronograma, execucao e entrega ainda dependem de leitura estruturada."
                }
              />
              <div className="grid gap-4 md:grid-cols-2">
                <InfoBlock
                  label="Competitividade estimada"
                  value={
                    opportunity
                      ? `${COMPETITION_LABELS[opportunity.competitionLevel]} - ${opportunity.competitionSummary ?? "Sem sintese consolidada."}`
                      : "Ainda sem base suficiente."
                  }
                />
                <InfoBlock
                  label="Valor referencial estimado"
                  value={
                    opportunity?.estimatedTotalValueCents
                      ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                      : "Sem total estimado confiavel."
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
                <p className="panel-label">Status executivo</p>
                <p className="mt-2">
                  {mapExecutiveStatusDescription(opportunity?.executiveStatus ?? null)}
                </p>
              </div>
              <div className="workspace-note">
                <p className="panel-label">Recomendacao comercial</p>
                <p className="mt-2">
                  {opportunity?.commercialRecommendation ??
                    "A recomendacao comercial aparecera quando a leitura de mercado e da habilitacao estiver consolidada."}
                </p>
              </div>
              <div className="workspace-note">
                <p className="panel-label">Origem da leitura comercial</p>
                <p className="mt-2">
                  {opportunity?.marketSourceSummary ??
                    "A origem da leitura comercial aparecera quando a base de mercado estiver consolidada."}
                </p>
              </div>
              <div className="workspace-note">
                <p className="panel-label">Qualificacao tecnica</p>
                <p className="mt-2">
                  {opportunity?.technicalQualificationNote ??
                    "A nota tecnica sera gerada quando a habilitacao for estruturada."}
                </p>
              </div>
              <Button asChild variant="outline">
                <Link href={`/opportunities/${analysis.id}/report`} className="gap-2">
                  Abrir relatorio imprimivel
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
                        <div className="min-w-0 space-y-2">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="rounded-full border border-border/70 bg-secondary/35 px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-700">
                              {buildItemBadgeLabel(item)}
                            </span>
                            <span className="rounded-full border border-border/70 bg-white px-3 py-1 text-[11px] font-semibold uppercase tracking-[0.18em] text-slate-700">
                              {item.source === "PNCP_STRUCTURED" ? "PNCP estruturado" : "Leitura do documento"}
                            </span>
                          </div>
                          <p className="font-semibold text-slate-900">{item.itemDescription}</p>
                          <p className="mt-2 text-sm leading-6 text-muted-foreground">
                            {item.quantity
                              ? `${item.quantity} ${item.unit ?? "unidade(s)"}`
                              : "Quantidade nao estruturada com seguranca."}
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
                      {item.sourceReference ? (
                        <Button asChild variant="ghost" className="mt-2 h-auto px-0 py-0 text-sm">
                          <a href={item.sourceReference} target="_blank" rel="noreferrer">
                            Abrir contratacao oficial no PNCP
                          </a>
                        </Button>
                      ) : null}
                    </div>
                  ))}
                </div>
              ) : (
                <EmptyOpportunityMessage message="Envie edital e termo de referencia para extrair itens, quantitativos e unidade de medida." />
              )}
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <div className="flex items-center justify-between gap-3">
                <div>
                  <p className="panel-label">Preco e concorrencia</p>
                  <CardTitle className="mt-2">Historico por familia equivalente</CardTitle>
                </div>
                <LineChart className="h-5 w-5 text-primary" />
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              {comparablePricingInsights.length > 0 ? (
                comparablePricingInsights.map((insight) => (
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
                        label="Media unitaria"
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
                      <MiniInfo label="Amostras" value={String(insight.referenceCount)} />
                      <MiniInfo
                        label="Homologacoes"
                        value={String(insight.homologatedReferenceCount)}
                      />
                      <MiniInfo
                        label="Faixa historica"
                        value={
                          insight.priceRangeMinCents && insight.priceRangeMaxCents
                            ? `${formatCurrencyBRL(insight.priceRangeMinCents)} a ${formatCurrencyBRL(insight.priceRangeMaxCents)}`
                            : "Sem faixa"
                        }
                      />
                      <MiniInfo
                        label="Comparacao"
                        value={`${insight.contractReferenceCount} contrat. / ${insight.ataReferenceCount} atas`}
                      />
                      <MiniInfo
                        label="Confianca"
                        value={formatPercent(insight.confidence)}
                      />
                      <MiniInfo
                        label="Fonte"
                        value={insight.source === "pncp_api" ? "PNCP oficial" : "Base comparativa local"}
                      />
                    </div>
                    <p className="mt-3 text-sm leading-6 text-slate-700">{insight.summary}</p>
                    {insight.familyAliases.length > 0 ? (
                      <p className="mt-3 text-xs leading-5 text-muted-foreground">
                        Aliases operacionais da familia: {insight.familyAliases.slice(0, 2).join(", ")}.
                      </p>
                    ) : null}
                    {insight.matchedItemLabel ? (
                      <p className="mt-2 text-xs leading-5 text-muted-foreground">
                        Item de referencia: {insight.matchedItemLabel}
                      </p>
                    ) : null}
                    {insight.officialSourceUrl ? (
                      <Button asChild variant="ghost" className="mt-2 h-auto px-0 py-0 text-sm">
                        <a href={insight.officialSourceUrl} target="_blank" rel="noreferrer">
                          Abrir referencia oficial no PNCP
                        </a>
                      </Button>
                    ) : null}
                  </div>
                ))
              ) : (
                <EmptyOpportunityMessage message="As referencias historicas aparecerao aqui apos a leitura do objeto e dos itens." />
              )}
              {manualPricingInsights.length > 0 ? (
                <div className="rounded-[22px] border border-dashed border-border/80 bg-secondary/25 px-4 py-4">
                  <p className="panel-label">Itens ainda sem base comparavel</p>
                  <div className="mt-3 space-y-2">
                    {manualPricingInsights.map((insight) => (
                      <div
                        key={`${insight.itemTitle}-manual`}
                        className="rounded-[18px] bg-white/85 px-3 py-3 text-sm leading-6 text-slate-700"
                      >
                        <p className="font-medium text-slate-900">{insight.itemTitle}</p>
                        <p className="mt-1 text-muted-foreground">{insight.summary}</p>
                      </div>
                    ))}
                  </div>
                </div>
              ) : null}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="documents" className="space-y-5">
        <SectionIntro
          eyebrow="Carga documental"
          title="Edital, termo e anexos de participacao"
          description="Suba o edital, o termo de referencia e os documentos que vao sustentar a decisao de entrar ou nao na disputa."
        />
        <DocumentsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="requirements" className="space-y-5">
        <SectionIntro
          eyebrow="Checklist do edital"
          title="Exigencias estruturadas"
          description="Revise a extracao das clausulas de habilitacao, qualificacao e declaracoes antes de montar a estrategia de participacao."
        />
        <RequirementsPanel analysis={analysis} />
      </TabsContent>

      <TabsContent value="qualification" className="space-y-5">
        <SectionIntro
          eyebrow="Habilitacao"
          title={
            qualificationChecklistOnly
              ? "Checklist documental da participacao"
              : "Matriz documental da participacao"
          }
          description={
            qualificationChecklistOnly
              ? "Sem documentos enviados, este bloco funciona como lista objetiva do que sua equipe precisa separar para participar do certame."
              : "Compare as exigencias detectadas com os documentos ja enviados para identificar lacunas, prioridades e pontos frageis."
          }
        />

        <div className="grid gap-4 xl:grid-cols-4">
          {qualificationChecklistOnly ? (
            <>
              <MetricCard
                title="Documentos exigidos"
                value={String(analysis.extractedRequirements.length)}
                description="Checklist minimo identificado no edital para preparar a habilitacao."
              />
              <MetricCard
                title="Categorias mapeadas"
                value={String(requirementCategoryCount)}
                description="Blocos do edital com exigencias estruturadas para participacao."
              />
              <MetricCard
                title="Qualificacao tecnica"
                value={String(technicalRequirementCount)}
                description="Itens tecnicos e atestados que merecem preparacao antecipada."
              />
              <MetricCard
                title="Certidoes e declaracoes"
                value={String(fiscalRequirementCount + declarationRequirementCount)}
                description="Certidoes fiscais, trabalhistas e declaracoes exigidas."
              />
            </>
          ) : (
            <>
              <MetricCard
                title="Conformes"
                value={String(complianceCounts.COMPLIANT)}
                description="Itens da habilitacao com aderencia preliminar."
              />
              <MetricCard
                title="Parciais"
                value={String(complianceCounts.PARTIALLY_COMPLIANT)}
                description="Ha documento, mas ainda com ressalva relevante."
              />
              <MetricCard
                title="Nao conformes"
                value={String(complianceCounts.NON_COMPLIANT)}
                description="Pontos que podem impedir ou enfraquecer a participacao."
              />
              <MetricCard
                title="Revisao manual"
                value={String(complianceCounts.MANUAL_REVIEW)}
                description="Itens que precisam de leitura humana antes da decisao."
              />
            </>
          )}
        </div>

        {qualificationChecklistOnly ? (
          <OpportunityQualificationChecklist analysis={analysis} />
        ) : (
          <CompliancePanel analysis={analysis} />
        )}
      </TabsContent>

      <TabsContent value="strategy" className="space-y-5">
        <SectionIntro
          eyebrow="Clareza e reacao"
          title="Esclarecimentos, impugnacao e plano de acao"
          description="Veja os pontos que merecem pergunta formal, os sinais com potencial de impugnacao e uma trilha objetiva para preparar a entrada no certame."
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
                  <p className="panel-label">Impugnacao</p>
                  <CardTitle className="mt-2">Sinais que merecem analise mais dura</CardTitle>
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
                <EmptyOpportunityMessage message="Nenhum ponto critico de impugnacao automatica apareceu no texto atual. A revisao juridica continua recomendavel." />
              )}
            </CardContent>
          </Card>
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(320px,0.95fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Plano de acao</p>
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
                <EmptyOpportunityMessage message="As acoes sugeridas aparecerao aqui apos a leitura do edital e do termo." />
              )}
            </CardContent>
          </Card>

          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Documentos criticos</p>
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
                <EmptyOpportunityMessage message="Os destaques documentais aparecerao quando a habilitacao for estruturada." />
              )}
            </CardContent>
          </Card>
        </div>
      </TabsContent>

      <TabsContent value="assistant" className="space-y-5">
        <SectionIntro
          eyebrow="Assistente de linguagem natural"
          title="Pergunte sobre o edital e a estrategia"
          description="Use linguagem livre para gerar checklist documental, pendencias, riscos e proximos passos da oportunidade."
        />
        <AnalysisAssistantPanel analysisId={analysis.id} analysisKind={analysis.kind} />
      </TabsContent>

      <TabsContent value="report" className="space-y-5">
        <SectionIntro
          eyebrow="Leitura executiva"
          title="Resumo da oportunidade"
          description="Abra a versao estruturada para impressao ou PDF quando precisar compartilhar internamente a leitura do certame."
          action={
            <Button asChild variant="outline">
              <Link href={`/opportunities/${analysis.id}/report`} className="gap-2">
                Abrir versao imprimivel
                <FileText className="h-4 w-4" />
              </Link>
            </Button>
          }
        />

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.08fr)_minmax(320px,0.92fr)]">
          <Card className="surface-strong">
            <CardHeader>
              <p className="panel-label">Resumo consolidado</p>
              <CardTitle className="mt-2">Leitura do relatorio</CardTitle>
            </CardHeader>
            <CardContent className="space-y-4">
              <p className="text-sm leading-7 text-slate-700">
                {latestReport?.summary ??
                  "O relatorio sera consolidado assim que edital, termo e habilitacao forem processados."}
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
                <EmptyOpportunityMessage message="Nenhuma prioridade automatica adicional foi destacada. Use a revisao humana para decidir a entrada na disputa." />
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

function FindingCard({ finding }: { finding: OpportunityFindingView }) {
  return (
    <div className="rounded-[22px] border border-border/70 bg-white/85 px-4 py-4">
      <div className="flex items-center justify-between gap-3">
        <p className="font-semibold text-slate-900">{finding.title}</p>
        <StatusBadge status={finding.severity === "critical" ? "HIGH" : "MEDIUM"} />
      </div>
      <p className="mt-3 text-sm leading-6 text-slate-700">{finding.description}</p>
      <div className="mt-3 grid gap-3">
        <InfoBlock label="Acao sugerida" value={finding.suggestedAction} />
        <InfoBlock label="Leitura normativa" value={finding.legalBasis} />
      </div>
    </div>
  );
}

function EmptyOpportunityMessage({ message }: { message: string }) {
  return <div className="workspace-note">{message}</div>;
}

function OpportunityQualificationChecklist({ analysis }: { analysis: AnalysisDetailView }) {
  return (
    <Card className="surface-strong">
      <CardHeader className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="panel-label">Preparacao documental</p>
          <CardTitle className="mt-2">Checklist de habilitacao</CardTitle>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Nenhum documento de habilitacao foi enviado nesta oportunidade. A lista abaixo
            mostra o que precisa ser separado para participar do certame, sem marcar a
            oportunidade como nao conforme por ausencia de upload.
          </p>
        </div>
        <RerunAnalysisButton
          analysisId={analysis.id}
          variant="outline"
          idleLabel="Reprocessar"
          className="w-full md:w-auto"
        />
      </CardHeader>
      <CardContent>
        {analysis.extractedRequirements.length === 0 ? (
          <EmptyOpportunityMessage message="Os documentos exigidos aparecerao aqui depois que o edital e o termo forem lidos com sucesso." />
        ) : (
          <div className="overflow-hidden rounded-[28px] border border-border/70 bg-white/90">
            <Table>
              <TableHeader className="bg-slate-50/90">
                <TableRow className="hover:bg-slate-50/90">
                  <TableHead>Documento ou requisito</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Situacao</TableHead>
                  <TableHead>Orientacao</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analysis.extractedRequirements.map((requirement) => (
                  <TableRow key={requirement.id}>
                    <TableCell>
                      <div>
                        <p className="font-semibold text-slate-900">{requirement.title}</p>
                        <p className="mt-1 text-sm leading-6 text-muted-foreground">
                          {requirement.description}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm text-slate-700">
                        {formatRequirementCategory(requirement.category)}
                      </p>
                    </TableCell>
                    <TableCell>
                      <Badge variant="outline" className="border-primary/20 bg-primary/5 text-primary">
                        A preparar
                      </Badge>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm leading-6 text-slate-700">
                        {buildChecklistGuidance(requirement)}
                      </p>
                      {requirement.sourceSection ? (
                        <p className="mt-2 text-xs text-muted-foreground">
                          Fonte: {requirement.sourceSection}
                        </p>
                      ) : null}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}

function buildItemBadgeLabel(item: OpportunityItemView) {
  if (item.itemKind !== "TRECHO" && item.itemCode) {
    return `${mapItemKindLabel(item.itemKind)} ${item.itemCode}`;
  }

  return "Trecho identificado";
}

function mapItemKindLabel(itemKind: OpportunityItemView["itemKind"]) {
  if (itemKind === "LOTE") {
    return "Lote";
  }

  if (itemKind === "GRUPO") {
    return "Grupo";
  }

  if (itemKind === "ITEM") {
    return "Item";
  }

  return "Trecho";
}

function formatRequirementCategory(category: AnalysisDetailView["extractedRequirements"][number]["category"]) {
  return {
    HABILITACAO_JURIDICA: "Habilitacao juridica",
    REGULARIDADE_FISCAL_TRABALHISTA: "Regularidade fiscal e trabalhista",
    QUALIFICACAO_ECONOMICO_FINANCEIRA: "Qualificacao economico-financeira",
    QUALIFICACAO_TECNICA: "Qualificacao tecnica",
    DECLARACOES: "Declaracoes",
    OUTROS: "Outros"
  }[category];
}

function buildChecklistGuidance(
  requirement: AnalysisDetailView["extractedRequirements"][number]
) {
  const categoryLabel = formatRequirementCategory(requirement.category).toLowerCase();

  if (requirement.sourceExcerpt) {
    return `Separar este documento no bloco de ${categoryLabel}. O edital trouxe este requisito no trecho destacado e ele ainda nao foi confrontado com uploads nesta oportunidade.`;
  }

  return `Separar este documento no bloco de ${categoryLabel} antes de montar a proposta e a habilitacao final.`;
}

function hasComparableMarketInsight(insight: PricingInsightView) {
  return insight.referenceCount > 0 || insight.averageUnitPriceCents != null;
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

function mapExecutiveStatusLabel(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null
) {
  if (status === "PRIORIZAR") {
    return "Priorizar";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "Entrar com cautela";
  }

  if (status === "NAO_PRIORIZAR") {
    return "Nao priorizar";
  }

  return "Aguardando leitura";
}

function mapExecutiveStatusDescription(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null
) {
  if (status === "PRIORIZAR") {
    return "A leitura atual indica bom encaixe comercial para este certame, com base de mercado suficiente para precificar e organizar habilitacao agora.";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "A oportunidade permanece viavel, mas exige disciplina em preco, cronograma e documentacao critica antes de mobilizar a proposta completa.";
  }

  if (status === "NAO_PRIORIZAR") {
    return "A leitura atual sugere segurar investimento comercial pesado ate resolver os pontos criticos do edital ou buscar certames com melhor relacao esforco-retorno.";
  }

  return "O status executivo aparecera quando a leitura de mercado e de habilitacao estiver consolidada.";
}
