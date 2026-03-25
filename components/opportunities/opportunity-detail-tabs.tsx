"use client";

import Link from "next/link";
import { FileText } from "lucide-react";
import type { ReactNode } from "react";

import { CompliancePanel } from "@/components/analyses/compliance-panel";
import { AnalysisAssistantPanel } from "@/components/analyses/analysis-assistant-panel";
import { DocumentsPanel } from "@/components/analyses/documents-panel";
import { RequirementsPanel } from "@/components/analyses/requirements-panel";
import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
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
  const items = opportunity?.items ?? [];
  const qualificationDocuments = analysis.uploadedDocuments.filter(
    (document) => document.bucket === "QUALIFICACAO"
  );
  const qualificationChecklistOnly = qualificationDocuments.length === 0;
  const pricingInsights = opportunity?.pricingInsights ?? [];
  const comparablePricingInsights = pricingInsights.filter(hasComparableMarketInsight);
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

  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white">
      <Tabs defaultValue="overview" className="p-6">
        <TabsList className="mb-6 w-full justify-start border-b border-[#E5E7EB] bg-transparent p-0">
          <TabsTrigger value="overview" className="rounded-none border-b-2 border-transparent px-4 py-3 data-[state=active]:border-[#2563EB] data-[state=active]:bg-transparent data-[state=active]:text-[#2563EB]">
            Visão geral
          </TabsTrigger>
          <TabsTrigger value="documents" className="rounded-none border-b-2 border-transparent px-4 py-3 data-[state=active]:border-[#2563EB] data-[state=active]:bg-transparent data-[state=active]:text-[#2563EB]">
            Documentos
          </TabsTrigger>
          <TabsTrigger value="requirements" className="rounded-none border-b-2 border-transparent px-4 py-3 data-[state=active]:border-[#2563EB] data-[state=active]:bg-transparent data-[state=active]:text-[#2563EB]">
            Requisitos
          </TabsTrigger>
          <TabsTrigger value="qualification" className="rounded-none border-b-2 border-transparent px-4 py-3 data-[state=active]:border-[#2563EB] data-[state=active]:bg-transparent data-[state=active]:text-[#2563EB]">
            Habilitação
          </TabsTrigger>
          <TabsTrigger value="strategy" className="rounded-none border-b-2 border-transparent px-4 py-3 data-[state=active]:border-[#2563EB] data-[state=active]:bg-transparent data-[state=active]:text-[#2563EB]">
            Estratégia
          </TabsTrigger>
          <TabsTrigger value="assistant" className="rounded-none border-b-2 border-transparent px-4 py-3 data-[state=active]:border-[#2563EB] data-[state=active]:bg-transparent data-[state=active]:text-[#2563EB]">
            Assistente
          </TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-6">
          {/* Items section */}
          {items.length > 0 && (
            <div>
              <h3 className="text-base font-semibold text-[#0B0F1A]">Itens identificados</h3>
              <p className="mt-1 text-sm text-[#475467]">
                {items.length} {items.length === 1 ? 'item estruturado' : 'itens estruturados'} a partir do edital
              </p>
              <div className="mt-4 space-y-3">
                {items.map((item, index) => (
                  <div key={index} className="rounded-lg border border-[#E5E7EB] bg-white p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="rounded-md bg-[#EFF6FF] px-2 py-0.5 text-xs font-medium text-[#2563EB]">
                            {buildItemBadgeLabel(item)}
                          </span>
                        </div>
                        <p className="mt-2 font-medium text-[#0B0F1A]">{item.itemDescription}</p>
                        {item.quantity && (
                          <p className="mt-1 text-sm text-[#475467]">
                            {item.quantity} {item.unit ?? 'unidade(s)'}
                          </p>
                        )}
                      </div>
                      <ConfidenceIndicator value={item.confidence} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Market insights */}
          {comparablePricingInsights.length > 0 && (
            <div>
              <h3 className="text-base font-semibold text-[#0B0F1A]">Referências de mercado</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Histórico de preços e competição
              </p>
              <div className="mt-4 space-y-3">
                {comparablePricingInsights.map((insight, index) => (
                  <div key={index} className="rounded-lg border border-[#E5E7EB] bg-white p-4">
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0 flex-1">
                        <p className="font-medium text-[#0B0F1A]">{insight.itemTitle}</p>
                        <p className="mt-1 text-sm text-[#475467]">{insight.familyLabel}</p>
                        <div className="mt-3 grid gap-2 sm:grid-cols-3">
                          <div>
                            <p className="text-xs text-[#9CA3AF]">Média unitária</p>
                            <p className="mt-1 text-sm font-semibold text-[#0B0F1A]">
                              {insight.averageUnitPriceCents
                                ? formatCurrencyBRL(insight.averageUnitPriceCents)
                                : 'N/A'}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-[#9CA3AF]">Amostras</p>
                            <p className="mt-1 text-sm font-semibold text-[#0B0F1A]">
                              {insight.referenceCount}
                            </p>
                          </div>
                          <div>
                            <p className="text-xs text-[#9CA3AF]">Confiança</p>
                            <p className="mt-1 text-sm font-semibold text-[#0B0F1A]">
                              {formatPercent(insight.confidence)}
                            </p>
                          </div>
                        </div>
                        <p className="mt-3 text-sm leading-relaxed text-[#475467]">{insight.summary}</p>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Action points */}
          {(clarificationPoints.length > 0 || impugnationPoints.length > 0) && (
            <div>
              <h3 className="text-base font-semibold text-[#0B0F1A]">Pontos de atenção</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Esclarecimentos e possíveis impugnações
              </p>
              <div className="mt-4 space-y-3">
                {[...clarificationPoints, ...impugnationPoints].slice(0, 5).map((finding, index) => (
                  <FindingCard key={index} finding={finding} />
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="documents" className="space-y-4">
          <DocumentsPanel analysis={analysis} />
        </TabsContent>

        <TabsContent value="requirements" className="space-y-4">
          <RequirementsPanel analysis={analysis} />
        </TabsContent>

        <TabsContent value="qualification" className="space-y-4">
          {qualificationChecklistOnly ? (
            <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] p-6">
              <p className="text-sm text-[#475467]">
                Nenhum documento de habilitação foi enviado. Esta seção funcionará como checklist após o upload dos documentos.
              </p>
            </div>
          ) : (
            <CompliancePanel analysis={analysis} />
          )}
        </TabsContent>

        <TabsContent value="strategy" className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            <div>
              <h3 className="text-base font-semibold text-[#0B0F1A]">Esclarecimentos</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Pontos que merecem pergunta formal
              </p>
              <div className="mt-4 space-y-3">
                {clarificationPoints.length > 0 ? (
                  clarificationPoints.map((finding, index) => (
                    <FindingCard key={index} finding={finding} />
                  ))
                ) : (
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] p-4 text-sm text-[#475467]">
                    Nenhum ponto de esclarecimento identificado
                  </div>
                )}
              </div>
            </div>

            <div>
              <h3 className="text-base font-semibold text-[#0B0F1A]">Impugnações</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Sinais que merecem análise jurídica
              </p>
              <div className="mt-4 space-y-3">
                {impugnationPoints.length > 0 ? (
                  impugnationPoints.map((finding, index) => (
                    <FindingCard key={index} finding={finding} />
                  ))
                ) : (
                  <div className="rounded-lg border border-[#E5E7EB] bg-[#F5F7FA] p-4 text-sm text-[#475467]">
                    Nenhum ponto de impugnação identificado
                  </div>
                )}
              </div>
            </div>
          </div>

          {opportunity?.strategyActions && opportunity.strategyActions.length > 0 && (
            <div>
              <h3 className="text-base font-semibold text-[#0B0F1A]">Plano de ação</h3>
              <p className="mt-1 text-sm text-[#475467]">
                Próximos passos recomendados
              </p>
              <div className="mt-4 space-y-2">
                {opportunity.strategyActions.map((action, index) => (
                  <div key={index} className="rounded-lg border border-[#E5E7EB] bg-white p-3 text-sm text-[#475467]">
                    {action}
                  </div>
                ))}
              </div>
            </div>
          )}
        </TabsContent>

        <TabsContent value="assistant" className="space-y-4">
          <AnalysisAssistantPanel analysisId={analysis.id} analysisKind={analysis.kind} />
        </TabsContent>
      </Tabs>
    </div>
  );
}

function FindingCard({ finding }: { finding: OpportunityFindingView }) {
  return (
    <div className="rounded-lg border border-[#E5E7EB] bg-white p-4">
      <div className="flex items-start justify-between gap-3">
        <p className="font-medium text-[#0B0F1A]">{finding.title}</p>
        <StatusBadge status={finding.severity === "critical" ? "HIGH" : "MEDIUM"} />
      </div>
      <p className="mt-2 text-sm leading-relaxed text-[#475467]">{finding.description}</p>
      {finding.suggestedAction && (
        <div className="mt-3 rounded-lg bg-[#F5F7FA] p-3">
          <p className="text-xs font-medium text-[#9CA3AF]">AÇÃO SUGERIDA</p>
          <p className="mt-1 text-sm text-[#475467]">{finding.suggestedAction}</p>
        </div>
      )}
    </div>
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
