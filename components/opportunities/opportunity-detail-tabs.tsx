"use client";

import Link from "next/link";
import dynamic from "next/dynamic";
import { FileText } from "lucide-react";

import { CompliancePanel } from "@/components/analyses/compliance-panel";
import { DocumentsPanel } from "@/components/analyses/documents-panel";
import { OpportunityBidStrategyPanel } from "@/components/opportunities/opportunity-bid-strategy-panel";
import { RequirementsPanel } from "@/components/analyses/requirements-panel";
import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { formatCurrencyBRL } from "@/lib/format";
import type {
  AnalysisDetailView,
  OpportunityFindingView,
  OpportunityItemView,
  PricingInsightView
} from "@/types/view-models";

const AnalysisChatPanel = dynamic(
  () => import("@/components/analyses/analysis-chat-panel").then((mod) => mod.AnalysisChatPanel),
  { loading: () => <div className="h-72 animate-pulse rounded-lg border border-border bg-white" /> }
);

export function OpportunityDetailTabs({ analysis }: { analysis: AnalysisDetailView }) {
  const opportunity = analysis.opportunityAssessment;
  const items = opportunity?.items ?? [];
  const pricingInsights = (opportunity?.pricingInsights ?? []).filter(hasComparableMarketInsight);
  const clarificationPoints = opportunity?.clarificationPoints ?? [];
  const impugnationPoints = opportunity?.impugnationPoints ?? [];
  const strategyActions = opportunity?.strategyActions ?? [];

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

  const technicalRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.category === "QUALIFICACAO_TECNICA"
  ).length;
  const declarationRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.category === "DECLARACOES"
  ).length;
  const fiscalRequirementCount = analysis.extractedRequirements.filter(
    (requirement) => requirement.category === "REGULARIDADE_FISCAL_TRABALHISTA"
  ).length;

  const qualificationChecklistOnly = analysis.uploadedDocuments.every(
    (document) => document.bucket !== "QUALIFICACAO"
  );

  return (
    <Tabs defaultValue="summary" className="space-y-4">
      <TabsList className="sticky top-[88px] z-10">
        <TabsTrigger value="summary">Resumo</TabsTrigger>
        <TabsTrigger value="checklist">Checklist</TabsTrigger>
        <TabsTrigger value="strategy">Estrategia</TabsTrigger>
        <TabsTrigger value="execution">Execução</TabsTrigger>
      </TabsList>

      <TabsContent value="summary" className="space-y-4">
        <TabHeader
          title="Resumo da licitação"
          description="Leitura consolidada de escopo, risco e mercado para apoiar a decisão."
        />

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Itens estruturados" value={String(items.length)} />
          <StatTile label="Conformes" value={String(complianceCounts.COMPLIANT)} />
          <StatTile label="Não conformes" value={String(complianceCounts.NON_COMPLIANT)} />
          <StatTile label="Insights de mercado" value={String(pricingInsights.length)} />
        </div>

        <div className="grid gap-4 xl:grid-cols-[minmax(0,1.2fr)_minmax(320px,0.8fr)]">
          <div className="space-y-4">
            <section className="rounded-lg border border-border bg-white p-4">
              <h3 className="text-base font-semibold text-foreground">Objeto e itens relevantes</h3>
              {items.length === 0 ? (
                <EmptyPanel text="Nenhum item estruturado nesta rodada." />
              ) : (
                <div className="mt-3 space-y-3">
                  {items.slice(0, 8).map((item, index) => (
                    <article
                      key={`${item.itemLabel}-${index}`}
                      className="rounded-lg border border-border bg-background p-3"
                    >
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <span className="inline-flex rounded-full border border-[#DBEAFE] bg-blue-50 dark:bg-blue-950/30 px-2.5 py-1 text-xs font-semibold text-[#2563EB]">
                            {buildItemBadgeLabel(item)}
                          </span>
                          <p className="mt-2 text-sm font-semibold text-foreground">
                            {item.itemDescription}
                          </p>
                          {item.quantity ? (
                            <p className="mt-1 text-sm text-muted-foreground">
                              {item.quantity} {item.unit ?? "unidade(s)"}
                            </p>
                          ) : null}
                        </div>
                        <ConfidenceIndicator value={item.confidence} />
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </section>

            <section className="rounded-lg border border-border bg-white p-4">
              <h3 className="text-base font-semibold text-foreground">Referencias de mercado</h3>
              {pricingInsights.length === 0 ? (
                <EmptyPanel text="Sem referencia comparavel de mercado para os itens atuais." />
              ) : (
                <div className="mt-3 space-y-3">
                  {pricingInsights.slice(0, 6).map((insight, index) => (
                    <article
                      key={`${insight.itemTitle}-${index}`}
                      className="rounded-lg border border-border bg-background p-3"
                    >
                      <p className="text-sm font-semibold text-foreground">{insight.itemTitle}</p>
                      <p className="mt-1 text-sm text-muted-foreground">{insight.familyLabel}</p>
                      <div className="mt-3 grid gap-2 sm:grid-cols-3">
                        <MiniInfo
                          label="Media unitaria"
                          value={
                            insight.averageUnitPriceCents != null
                              ? formatCurrencyBRL(insight.averageUnitPriceCents)
                              : "N/A"
                          }
                        />
                        <MiniInfo label="Amostras" value={String(insight.referenceCount)} />
                        <MiniInfo label="Leitura" value={humanConfidence(insight.confidence)} />
                      </div>
                      {insight.summary ? (
                        <p className="mt-3 text-sm leading-6 text-muted-foreground">{insight.summary}</p>
                      ) : null}
                    </article>
                  ))}
                </div>
              )}
            </section>
          </div>

          <div className="space-y-4">
            <section className="rounded-lg border border-border bg-white p-4">
              <h3 className="text-base font-semibold text-foreground">Painel de decisão</h3>
              <div className="mt-3 space-y-2">
                <InfoRow label="Status executivo" value={mapExecutiveStatusLabel(opportunity?.executiveStatus ?? null)} />
                <InfoRow label="Competição" value={mapCompetitionLabel(opportunity?.competitionLevel ?? "MANUAL_REVIEW")} />
                <InfoRow label="Leitura comercial" value={mapCommercialScoreLabel(opportunity?.commercialScore ?? null)} />
                <InfoRow
                  label="Valor estimado"
                  value={
                    opportunity?.estimatedTotalValueCents != null
                      ? formatCurrencyBRL(opportunity.estimatedTotalValueCents)
                      : "Não informado"
                  }
                />
              </div>
            </section>

            <section className="rounded-lg border border-border bg-white p-4">
              <h3 className="text-base font-semibold text-foreground">Perfil de exigencias</h3>
              <div className="mt-3 space-y-2">
                <InfoRow label="Qualificação técnica" value={String(technicalRequirementCount)} />
                <InfoRow label="Regularidade fiscal" value={String(fiscalRequirementCount)} />
                <InfoRow label="Declarações" value={String(declarationRequirementCount)} />
                <InfoRow label="Revisão manual" value={String(complianceCounts.MANUAL_REVIEW)} />
              </div>
            </section>

            <section className="rounded-lg border border-border bg-white p-4">
              <h3 className="text-base font-semibold text-foreground">Próxima ação recomendada</h3>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                {opportunity?.commercialRecommendation ??
                  "Revise requisitos críticos, confirme habilitação e valide estratégia de preço."}
              </p>
              <Button asChild variant="outline" className="mt-3 w-full border-border">
                <Link href={`/opportunities/${analysis.id}#relatorio-completo`} className="gap-2">
                  Abrir relatório da licitação
                  <FileText className="h-4 w-4" />
                </Link>
              </Button>
            </section>
          </div>
        </div>
      </TabsContent>

      <TabsContent value="checklist" className="space-y-4">
        <TabHeader
          title="Checklist e habilitação"
          description="Checklist do edital e comparação direta com os documentos enviados."
        />

        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          <StatTile label="Qualificação técnica" value={String(technicalRequirementCount)} />
          <StatTile label="Regularidade fiscal" value={String(fiscalRequirementCount)} />
          <StatTile label="Declarações" value={String(declarationRequirementCount)} />
          <StatTile label="Revisão manual" value={String(complianceCounts.MANUAL_REVIEW)} />
        </div>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Requisitos extraidos</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Checklist de obrigações do edital com possibilidade de ajuste manual.
            </p>
          </div>
          <RequirementsPanel analysis={analysis} />
        </section>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Matriz de habilitação</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Comparação entre exigências e documentos de habilitação enviados.
            </p>
          </div>
          {qualificationChecklistOnly ? (
            <EmptyPanel text="Nenhum documento de habilitação enviado ainda. Faça upload para liberar a matriz." />
          ) : (
            <CompliancePanel analysis={analysis} />
          )}
        </section>
      </TabsContent>

      <TabsContent value="strategy" className="space-y-4">
        <TabHeader
          title="Estratégia comercial"
          description="Encaminhamentos, pontos de atenção e apoio do assistente para decidir a entrada."
        />

        <section className="rounded-lg border border-border bg-white p-4">
          <h3 className="text-base font-semibold text-foreground">Plano de estratégia</h3>
          {strategyActions.length === 0 ? (
            <div className="mt-3">
              <EmptyPanel text="Nenhuma ação estratégica sugerida nesta rodada." />
            </div>
          ) : (
            <div className="mt-3 space-y-2">
              {strategyActions.map((action, index) => (
                <div
                  key={`${action}-${index}`}
                  className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-muted-foreground"
                >
                  {action}
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-lg border border-border bg-white p-4">
          <h3 className="text-base font-semibold text-foreground">Pontos de atenção</h3>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            <div className="space-y-2">
              <p className="text-sm font-semibold text-foreground">Esclarecimentos</p>
              {clarificationPoints.length === 0 ? (
                <EmptyPanel text="Nenhum ponto de esclarecimento identificado." />
              ) : (
                clarificationPoints.slice(0, 4).map((finding, index) => (
                  <FindingCard key={`clarification-${index}`} finding={finding} />
                ))
              )}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-semibold text-foreground">Impugnação potencial</p>
              {impugnationPoints.length === 0 ? (
                <EmptyPanel text="Nenhum ponto de impugnação identificado." />
              ) : (
                impugnationPoints.slice(0, 4).map((finding, index) => (
                  <FindingCard key={`impugnation-${index}`} finding={finding} />
                ))
              )}
            </div>
          </div>
        </section>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Assistente</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Faça perguntas com contexto dos documentos para resposta objetiva de decisão.
            </p>
          </div>
          <AnalysisChatPanel analysisId={analysis.id} />
        </section>
      </TabsContent>

      <TabsContent value="execution" className="space-y-4">
        <TabHeader
          title="Execução da licitação"
          description="Documentos usados na leitura e configuração da fase de lances em um único lugar."
        />

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Documentos da licitação</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Upload e revisão dos arquivos utilizados na leitura.
            </p>
          </div>
          <DocumentsPanel analysis={analysis} />
        </section>

        <section className="space-y-4 rounded-lg border border-border bg-white p-4">
          <div>
            <h3 className="text-base font-semibold text-foreground">Lance automatico com guardrails</h3>
            <p className="mt-1 text-sm text-muted-foreground">
              Configure piso, teto, stop-loss e simulacao antes de operar no modo live.
            </p>
          </div>
          <OpportunityBidStrategyPanel analysisId={analysis.id} />
        </section>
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

function MiniInfo({
  label,
  value
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="rounded-md border border-border bg-white px-2.5 py-2">
      <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">{label}</p>
      <p className="mt-1 text-xs font-semibold text-foreground">{value}</p>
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
    <div className="flex items-center justify-between rounded-md border border-border bg-background px-3 py-2">
      <p className="text-sm text-muted-foreground">{label}</p>
      <p className="text-sm font-semibold text-foreground">{value}</p>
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

function FindingCard({ finding }: { finding: OpportunityFindingView }) {
  return (
    <article className="rounded-lg border border-border bg-white p-3">
      <div className="flex items-start justify-between gap-3">
        <p className="text-sm font-semibold text-foreground">{finding.title}</p>
        <StatusBadge status={finding.severity === "critical" ? "HIGH" : "MEDIUM"} />
      </div>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{finding.description}</p>
      {finding.suggestedAction ? (
        <div className="mt-2 rounded-md border border-border bg-background px-2.5 py-2">
          <p className="text-[10px] font-semibold uppercase tracking-[0.16em] text-muted-foreground">
            Acao sugerida
          </p>
          <p className="mt-1 text-xs text-muted-foreground">{finding.suggestedAction}</p>
        </div>
      ) : null}
    </article>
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

function mapCompetitionLabel(level: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW") {
  if (level === "LOW") {
    return "Baixa";
  }

  if (level === "MEDIUM") {
    return "Média";
  }

  if (level === "HIGH") {
    return "Alta";
  }

  return "Vale conferir";
}

function humanConfidence(value: number | null | undefined) {
  if (typeof value !== "number") {
    return "Vale conferir";
  }

  if (value >= 0.75) {
    return "Boa";
  }

  if (value >= 0.45) {
    return "Vale conferir";
  }

  return "Baixa";
}

function mapCommercialScoreLabel(value: number | null) {
  if (typeof value !== "number") {
    return "Aguardando leitura";
  }

  if (value >= 75) {
    return "Boa oportunidade";
  }

  if (value >= 45) {
    return "Vale analisar";
  }

  return "Risco alto";
}

function mapExecutiveStatusLabel(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null
) {
  if (status === "PRIORIZAR") {
    return "Boa oportunidade";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "Risco alto";
  }

  if (status === "NAO_PRIORIZAR") {
    return "Risco alto";
  }

  return "Aguardando leitura";
}

function hasComparableMarketInsight(insight: PricingInsightView) {
  return insight.referenceCount > 0 || insight.averageUnitPriceCents != null;
}
