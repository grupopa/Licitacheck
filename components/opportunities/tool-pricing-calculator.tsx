"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import {
  ArrowRight,
  BarChart3,
  CheckCircle2,
  Clipboard,
  LineChart,
  Target,
  TrendingDown,
  TrendingUp,
  type LucideIcon
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";

export type PricingReferenceItem = {
  id: string;
  label: string;
  description: string;
  quantity: number | null;
  unit: string | null;
};

export type PricingInsightOption = {
  id: string;
  itemTitle: string;
  familyLabel: string;
  competitionLevel: "LOW" | "MEDIUM" | "HIGH" | "MANUAL_REVIEW";
  averageUnitPriceCents: number | null;
  priceRangeMinCents: number | null;
  priceRangeMaxCents: number | null;
  estimatedTotalPriceCents: number | null;
  referenceCount: number;
  homologatedReferenceCount: number;
  ataReferenceCount: number;
  contractReferenceCount: number;
  recentReferences: string[];
  summary: string;
  confidence: number;
  source: "mock_catalog" | "pncp_api";
};

type PricingReferenceOption = {
  analysisId: string;
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: string;
  procurementObject: string | null;
  estimatedTotalValueCents: number | null;
  pricingPositioningSummary: string | null;
  marketSourceSummary: string | null;
  commercialRecommendation: string | null;
  items: PricingReferenceItem[];
  pricingInsights: PricingInsightOption[];
};

type PriceTone = "success" | "warning" | "danger" | "neutral";

export function ToolPricingCalculator({
  references,
  initialAnalysisId
}: {
  references: PricingReferenceOption[];
  initialAnalysisId?: string;
}) {
  const initialReference =
    (initialAnalysisId
      ? references.find((item) => item.analysisId === initialAnalysisId)
      : null) ??
    references[0] ??
    null;
  const [referenceAnalysisId, setReferenceAnalysisId] = useState(initialReference?.analysisId ?? "");
  const [selectedInsightId, setSelectedInsightId] = useState(
    initialReference?.pricingInsights[0]?.id ?? ""
  );
  const [quantity, setQuantity] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [taxPercent, setTaxPercent] = useState("8");
  const [overheadPercent, setOverheadPercent] = useState("12");
  const [targetMarginPercent, setTargetMarginPercent] = useState("18");
  const [marketAdjustmentPercent, setMarketAdjustmentPercent] = useState("0");
  const [notes, setNotes] = useState("");
  const [message, setMessage] = useState<string | null>(null);

  const selectedReference =
    references.find((item) => item.analysisId === referenceAnalysisId) ?? references[0] ?? null;
  const selectedInsight =
    selectedReference?.pricingInsights.find((item) => item.id === selectedInsightId) ??
    selectedReference?.pricingInsights[0] ??
    null;
  const matchedItem = useMemo(
    () => findMatchedItem(selectedReference?.items ?? [], selectedInsight),
    [selectedInsight, selectedReference?.items]
  );

  const calculation = useMemo(
    () =>
      calculatePricing({
        selectedReference,
        selectedInsight,
        matchedItem,
        quantity,
        unitCost,
        taxPercent,
        overheadPercent,
        targetMarginPercent,
        marketAdjustmentPercent
      }),
    [
      matchedItem,
      marketAdjustmentPercent,
      overheadPercent,
      quantity,
      selectedInsight,
      selectedReference,
      targetMarginPercent,
      taxPercent,
      unitCost
    ]
  );

  const pricingMemo = useMemo(
    () =>
      buildPricingMemo({
        selectedReference,
        selectedInsight,
        matchedItem,
        calculation,
        notes
      }),
    [calculation, matchedItem, notes, selectedInsight, selectedReference]
  );

  function selectReference(nextAnalysisId: string) {
    const nextReference = references.find((item) => item.analysisId === nextAnalysisId) ?? null;
    setReferenceAnalysisId(nextAnalysisId);
    setSelectedInsightId(nextReference?.pricingInsights[0]?.id ?? "");
    setQuantity("");
    setMessage(null);
  }

  async function copyMemo() {
    if (!pricingMemo) {
      setMessage("Selecione uma licitacao para copiar a memoria.");
      return;
    }

    try {
      await navigator.clipboard.writeText(pricingMemo);
      setMessage("Memoria de precificacao copiada.");
    } catch {
      setMessage("Nao foi possivel copiar a memoria de precificacao.");
    }
  }

  if (references.length === 0) {
    return (
      <div className="surface-strong px-6 py-6">
        <p className="panel-label">Precificacao com Radar</p>
        <h2 className="mt-2 text-xl font-semibold text-foreground">
          Nenhuma licitacao analisada
        </h2>
        <p className="mt-2 text-sm text-muted-foreground">
          Importe ou crie uma licitacao para usar referencias de mercado na precificacao.
        </p>
        <Button asChild className="mt-4">
          <Link href="/radar">Abrir Radar</Link>
        </Button>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <section className="surface-strong px-6 py-6">
        <div className="flex flex-col gap-4 xl:flex-row xl:items-end xl:justify-between">
          <div>
            <p className="panel-label">Precificacao com Radar</p>
            <h2 className="mt-2 text-xl font-semibold text-foreground">
              Referencia real + margem protegida
            </h2>
            <p className="mt-2 text-sm leading-6 text-muted-foreground">
              Use os itens e sinais de mercado ja consolidados na analise para montar um preco defendivel.
            </p>
          </div>
          {selectedReference ? (
            <Button asChild variant="outline">
              <Link href={`/opportunities/${selectedReference.analysisId}`} className="gap-2">
                Abrir licitacao
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : null}
        </div>

        <div className="mt-5 grid gap-3 lg:grid-cols-[minmax(0,1.4fr)_minmax(280px,0.6fr)]">
          <Field label="Licitacao">
            <select
              value={referenceAnalysisId}
              onChange={(event) => selectReference(event.target.value)}
              className="h-11 w-full rounded-xl border border-input/90 bg-card px-3.5 text-sm shadow-sm dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              {references.map((item) => (
                <option key={item.analysisId} value={item.analysisId}>
                  {item.caseName}
                </option>
              ))}
            </select>
          </Field>
          <Field label="Referencia de mercado">
            <select
              value={selectedInsight?.id ?? ""}
              onChange={(event) => setSelectedInsightId(event.target.value)}
              className="h-11 w-full rounded-xl border border-input/90 bg-card px-3.5 text-sm shadow-sm dark:border-[#2B3A55] dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              {selectedReference?.pricingInsights.length ? (
                selectedReference.pricingInsights.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.itemTitle}
                  </option>
                ))
              ) : (
                <option value="">Sem insight de mercado</option>
              )}
            </select>
          </Field>
        </div>

        {selectedReference ? (
          <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
            <span>{selectedReference.agency}</span>
            <span className="h-1 w-1 rounded-full bg-muted-foreground/50" />
            <span>Edital/Pregão: {selectedReference.editalNumber || "Não identificado"}</span>
            <span className="h-1 w-1 rounded-full bg-muted-foreground/50" />
            <span>{formatCompactDate(selectedReference.sessionDate)}</span>
          </div>
        ) : null}
      </section>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <Metric
          label="Valor estimado"
          value={formatCurrencyFromCents(selectedReference?.estimatedTotalValueCents ?? null)}
          icon={BarChart3}
          tone="neutral"
        />
        <Metric
          label="Referencia unitaria"
          value={formatCurrencyFromNumber(calculation.marketAnchor)}
          icon={LineChart}
          tone="success"
        />
        <Metric
          label="Preco sugerido"
          value={formatCurrencyFromNumber(calculation.suggestedUnitPrice)}
          icon={Target}
          tone={calculation.tone}
        />
        <Metric
          label="Total sugerido"
          value={formatCurrencyFromNumber(calculation.suggestedTotal)}
          icon={calculation.gapToMarketPercent >= 0 ? TrendingUp : TrendingDown}
          tone={calculation.tone}
        />
      </div>

      <section className="grid gap-4 xl:grid-cols-[minmax(0,1.05fr)_minmax(360px,0.95fr)]">
        <div className="surface">
          <EditorSectionHeader
            title="Leitura do Radar"
            subtitle="Resumo de mercado salvo na analise da licitacao."
          />
          <div className="space-y-3 px-6 py-5">
            <InsightText
              title="Posicionamento"
              text={
                selectedReference?.pricingPositioningSummary ??
                "Sem posicionamento de preco consolidado nesta licitacao."
              }
            />
            <InsightText
              title="Fonte de mercado"
              text={
                selectedReference?.marketSourceSummary ??
                "Sem fonte de mercado consolidada nesta licitacao."
              }
            />
            <InsightText
              title="Recomendacao comercial"
              text={
                selectedReference?.commercialRecommendation ??
                "Revise custo, prazo, margem e riscos antes de fechar o preco."
              }
            />
            {selectedInsight ? (
              <div className="rounded-2xl border border-border/75 bg-muted/45 px-4 py-4 dark:border-[#24324F] dark:bg-[#111C31]">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-foreground">{selectedInsight.itemTitle}</p>
                    <p className="mt-1 text-sm text-muted-foreground">{selectedInsight.familyLabel}</p>
                  </div>
                  <span className={sourceBadgeClass(selectedInsight.source)}>
                    {selectedInsight.source === "pncp_api" ? "PNCP" : "Catalogo"}
                  </span>
                </div>
                <div className="mt-3 grid gap-2 md:grid-cols-3">
                  <MiniInfo label="Media" value={formatCurrencyFromCents(selectedInsight.averageUnitPriceCents)} />
                  <MiniInfo label="Faixa minima" value={formatCurrencyFromCents(selectedInsight.priceRangeMinCents)} />
                  <MiniInfo label="Faixa maxima" value={formatCurrencyFromCents(selectedInsight.priceRangeMaxCents)} />
                  <MiniInfo label="Amostras" value={String(selectedInsight.referenceCount)} />
                  <MiniInfo label="Atas" value={String(selectedInsight.ataReferenceCount)} />
                  <MiniInfo label="Homologadas" value={String(selectedInsight.homologatedReferenceCount)} />
                </div>
                {selectedInsight.summary ? (
                  <p className="mt-3 text-sm leading-6 text-muted-foreground">
                    {selectedInsight.summary}
                  </p>
                ) : null}
              </div>
            ) : (
              <div className="workspace-note">
                Esta licitacao ainda nao tem insight de mercado. Reexecute a analise ou importe pelo Radar para popular as referencias.
              </div>
            )}
          </div>
        </div>

        <div className="surface">
          <EditorSectionHeader
            title="Simulador de preco"
            subtitle="Ajuste custo e margem sobre a referencia escolhida."
          />
          <div className="grid gap-3 px-6 py-5 md:grid-cols-2">
            <Field label="Quantidade">
              <Input
                inputMode="decimal"
                value={quantity}
                onChange={(event) => setQuantity(event.target.value)}
                placeholder={String(calculation.quantity || 1)}
              />
            </Field>
            <Field label="Custo unitario (R$)">
              <Input
                inputMode="decimal"
                value={unitCost}
                onChange={(event) => setUnitCost(event.target.value)}
                placeholder="0,00"
              />
            </Field>
            <Field label="Impostos (%)">
              <Input
                inputMode="decimal"
                value={taxPercent}
                onChange={(event) => setTaxPercent(event.target.value)}
              />
            </Field>
            <Field label="Despesas indiretas (%)">
              <Input
                inputMode="decimal"
                value={overheadPercent}
                onChange={(event) => setOverheadPercent(event.target.value)}
              />
            </Field>
            <Field label="Margem alvo (%)">
              <Input
                inputMode="decimal"
                value={targetMarginPercent}
                onChange={(event) => setTargetMarginPercent(event.target.value)}
              />
            </Field>
            <Field label="Ajuste sobre mercado (%)">
              <Input
                inputMode="decimal"
                value={marketAdjustmentPercent}
                onChange={(event) => setMarketAdjustmentPercent(event.target.value)}
              />
            </Field>
            <Field label="Notas da precificacao" className="md:col-span-2">
              <Textarea
                className="min-h-[110px]"
                value={notes}
                onChange={(event) => setNotes(event.target.value)}
                placeholder="Ex.: frete incluso, prazo especial, risco de estoque, condicao de pagamento..."
              />
            </Field>
          </div>
          <div className="border-t border-border/70 px-6 py-5">
            <div className="grid gap-2 md:grid-cols-2">
              <MiniInfo label="Custo operacional unit." value={formatCurrencyFromNumber(calculation.operationalUnitCost)} />
              <MiniInfo label="Preco minimo margem" value={formatCurrencyFromNumber(calculation.protectedUnitPrice)} />
              <MiniInfo label="Margem bruta estimada" value={`${calculation.grossMarginPercent.toFixed(1)}%`} />
              <MiniInfo label="Gap vs. mercado" value={`${calculation.gapToMarketPercent.toFixed(1)}%`} />
            </div>
            <div className={toneBoxClass(calculation.tone)}>
              <p className="text-sm font-semibold">{calculation.statusLabel}</p>
              <p className="mt-1 text-sm leading-6">{calculation.statusDescription}</p>
            </div>
          </div>
        </div>
      </section>

      <section className="surface">
        <EditorSectionHeader
          title="Itens e referencias"
          subtitle="Base de itens estruturados e sinais comparaveis da licitacao."
        />
        <div className="grid gap-4 px-6 py-5 xl:grid-cols-[minmax(0,0.9fr)_minmax(0,1.1fr)]">
          <div className="space-y-3">
            <p className="panel-label">Itens estruturados</p>
            {(selectedReference?.items ?? []).length === 0 ? (
              <div className="workspace-note">Nenhum item estruturado nesta licitacao.</div>
            ) : (
              selectedReference?.items.map((item) => (
                <div key={item.id} className="rounded-2xl border border-border/75 bg-card px-4 py-3 dark:border-[#24324F] dark:bg-[#111C31]">
                  <p className="text-sm font-semibold text-foreground">{item.label}</p>
                  <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{item.description}</p>
                  <p className="mt-2 text-xs text-muted-foreground">
                    {item.quantity != null ? formatDecimal(item.quantity) : "Qtd. nao informada"} {item.unit ?? ""}
                  </p>
                </div>
              ))
            )}
          </div>

          <div className="space-y-3">
            <p className="panel-label">Referencias de mercado</p>
            {(selectedReference?.pricingInsights ?? []).length === 0 ? (
              <div className="workspace-note">Sem referencias de mercado salvas nesta licitacao.</div>
            ) : (
              selectedReference?.pricingInsights.map((insight) => (
                <button
                  key={insight.id}
                  type="button"
                  className={`w-full rounded-2xl border px-4 py-3 text-left transition ${
                    selectedInsight?.id === insight.id
                      ? "border-primary/45 bg-primary/10"
                      : "border-border/75 bg-card hover:border-primary/30 dark:border-[#24324F] dark:bg-[#111C31]"
                  }`}
                  onClick={() => setSelectedInsightId(insight.id)}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="text-sm font-semibold text-foreground">{insight.itemTitle}</p>
                      <p className="mt-1 text-xs text-muted-foreground">{insight.familyLabel}</p>
                    </div>
                    <span className="text-xs font-semibold text-primary">
                      {formatCurrencyFromCents(insight.averageUnitPriceCents)}
                    </span>
                  </div>
                  <p className="mt-2 text-xs leading-5 text-muted-foreground">
                    {insight.referenceCount} referencia(s), {insight.ataReferenceCount} ata(s), fonte{" "}
                    {insight.source === "pncp_api" ? "PNCP" : "catalogo interno"}.
                  </p>
                </button>
              ))
            )}
          </div>
        </div>
      </section>

      <section className="surface">
        <EditorSectionHeader
          title="Memoria de calculo"
          subtitle="Resumo para copiar para a proposta ou revisao interna."
          actions={
            <Button type="button" variant="outline" size="sm" onClick={copyMemo}>
              <Clipboard className="h-4 w-4" />
              Copiar memoria
            </Button>
          }
        />
        <div className="px-6 py-5">
          <pre className="max-h-[420px] overflow-auto whitespace-pre-wrap rounded-2xl border border-border/75 bg-muted/45 p-4 text-sm leading-7 text-foreground dark:border-[#24324F] dark:bg-[#111C31]">
            {pricingMemo || "Sem memoria de calculo disponivel."}
          </pre>
          {message ? (
            <div className="mt-3 flex items-center gap-2 rounded-xl border border-emerald-300/70 bg-emerald-50 px-3 py-2 text-sm text-emerald-700 dark:border-emerald-500/40 dark:bg-emerald-500/15 dark:text-emerald-200">
              <CheckCircle2 className="h-4 w-4" />
              {message}
            </div>
          ) : null}
        </div>
      </section>
    </div>
  );
}

function calculatePricing(input: {
  selectedReference: PricingReferenceOption | null;
  selectedInsight: PricingInsightOption | null;
  matchedItem: PricingReferenceItem | null;
  quantity: string;
  unitCost: string;
  taxPercent: string;
  overheadPercent: string;
  targetMarginPercent: string;
  marketAdjustmentPercent: string;
}) {
  const fallbackQuantity = input.matchedItem?.quantity ?? 1;
  const quantity = parseDecimal(input.quantity) || fallbackQuantity || 1;
  const unitCost = parseMoney(input.unitCost);
  const taxRate = parseDecimal(input.taxPercent) / 100;
  const overheadRate = parseDecimal(input.overheadPercent) / 100;
  const marginRate = Math.min(parseDecimal(input.targetMarginPercent) / 100, 0.95);
  const marketAdjustmentRate = parseDecimal(input.marketAdjustmentPercent) / 100;
  const averageReference = centsToNumber(input.selectedInsight?.averageUnitPriceCents ?? null);
  const insightTotalReference = centsToNumber(
    input.selectedInsight?.estimatedTotalPriceCents ?? null
  );
  const editalTotalReference = centsToNumber(
    input.selectedReference?.estimatedTotalValueCents ?? null
  );
  const marketAnchor =
    averageReference ??
    (insightTotalReference != null ? insightTotalReference / quantity : null) ??
    (editalTotalReference != null ? editalTotalReference / quantity : null) ??
    0;
  const operationalUnitCost = unitCost * (1 + taxRate + overheadRate);
  const protectedUnitPrice =
    operationalUnitCost > 0 && marginRate < 1
      ? operationalUnitCost / (1 - marginRate)
      : operationalUnitCost;
  const marketAdjustedUnitPrice = marketAnchor * (1 + marketAdjustmentRate);
  const suggestedUnitPrice =
    protectedUnitPrice > 0 && marketAdjustedUnitPrice > 0
      ? Math.max(protectedUnitPrice, marketAdjustedUnitPrice)
      : protectedUnitPrice || marketAdjustedUnitPrice || 0;
  const suggestedTotal = suggestedUnitPrice * quantity;
  const grossMarginPercent =
    suggestedUnitPrice > 0
      ? ((suggestedUnitPrice - operationalUnitCost) / suggestedUnitPrice) * 100
      : 0;
  const gapToMarketPercent =
    marketAnchor > 0 ? ((suggestedUnitPrice - marketAnchor) / marketAnchor) * 100 : 0;
  const tone = resolvePriceTone({
    suggestedUnitPrice,
    marketAnchor,
    protectedUnitPrice,
    grossMarginPercent,
    targetMarginPercent: marginRate * 100,
    rangeMax: centsToNumber(input.selectedInsight?.priceRangeMaxCents ?? null),
    rangeMin: centsToNumber(input.selectedInsight?.priceRangeMinCents ?? null)
  });
  const status = resolvePriceStatus(tone, gapToMarketPercent, grossMarginPercent, marginRate * 100);

  return {
    quantity,
    unitCost,
    operationalUnitCost,
    protectedUnitPrice,
    marketAnchor,
    marketAdjustedUnitPrice,
    suggestedUnitPrice,
    suggestedTotal,
    grossMarginPercent,
    gapToMarketPercent,
    tone,
    ...status
  };
}

function resolvePriceTone(input: {
  suggestedUnitPrice: number;
  marketAnchor: number;
  protectedUnitPrice: number;
  grossMarginPercent: number;
  targetMarginPercent: number;
  rangeMax: number | null;
  rangeMin: number | null;
}): PriceTone {
  if (input.suggestedUnitPrice <= 0) {
    return "neutral";
  }

  if (input.grossMarginPercent + 0.1 < input.targetMarginPercent) {
    return "danger";
  }

  if (input.rangeMax != null && input.suggestedUnitPrice > input.rangeMax * 1.05) {
    return "warning";
  }

  if (input.rangeMin != null && input.suggestedUnitPrice < input.rangeMin * 0.92) {
    return "danger";
  }

  if (input.marketAnchor > 0 && input.suggestedUnitPrice > input.marketAnchor * 1.15) {
    return "warning";
  }

  return "success";
}

function resolvePriceStatus(
  tone: PriceTone,
  gapToMarketPercent: number,
  grossMarginPercent: number,
  targetMarginPercent: number
) {
  if (tone === "neutral") {
    return {
      statusLabel: "Preencha custo ou referencia",
      statusDescription: "A ferramenta precisa de uma referencia de mercado ou custo unitario para sugerir preco."
    };
  }

  if (tone === "danger") {
    return {
      statusLabel: "Preco sensivel",
      statusDescription:
        grossMarginPercent + 0.1 < targetMarginPercent
          ? "A margem estimada esta abaixo da meta. Revise custo, impostos ou estrategia comercial."
          : "O preco ficou abaixo da faixa de mercado, o que pode exigir justificativa interna."
    };
  }

  if (tone === "warning") {
    return {
      statusLabel: "Revisar competitividade",
      statusDescription: `O preco esta ${gapToMarketPercent.toFixed(1)}% em relacao a referencia. Vale validar se o diferencial tecnico sustenta esse posicionamento.`
    };
  }

  return {
    statusLabel: "Preco dentro da leitura atual",
    statusDescription:
      "A sugestao preserva a margem alvo e permanece compativel com a referencia de mercado disponivel."
  };
}

function buildPricingMemo(input: {
  selectedReference: PricingReferenceOption | null;
  selectedInsight: PricingInsightOption | null;
  matchedItem: PricingReferenceItem | null;
  calculation: ReturnType<typeof calculatePricing>;
  notes: string;
}) {
  if (!input.selectedReference) {
    return "";
  }

  return [
    "MEMORIA DE PRECIFICACAO",
    "",
    `Licitacao: ${input.selectedReference.caseName}`,
    `Orgao: ${input.selectedReference.agency}`,
    `Edital/Pregão: ${input.selectedReference.editalNumber || "Não identificado"}`,
    `Objeto: ${input.selectedReference.procurementObject || "Nao informado"}`,
    "",
    "REFERENCIA DE MERCADO",
    `Item: ${input.selectedInsight?.itemTitle || input.matchedItem?.label || "Nao informado"}`,
    `Familia: ${input.selectedInsight?.familyLabel || "Nao informado"}`,
    `Preco medio: ${formatCurrencyFromNumber(input.calculation.marketAnchor)}`,
    `Faixa: ${formatCurrencyFromCents(input.selectedInsight?.priceRangeMinCents ?? null)} a ${formatCurrencyFromCents(input.selectedInsight?.priceRangeMaxCents ?? null)}`,
    `Amostras: ${input.selectedInsight?.referenceCount ?? 0}`,
    `Fonte: ${input.selectedInsight?.source === "pncp_api" ? "PNCP" : "Catalogo interno / fallback"}`,
    "",
    "CALCULO",
    `Quantidade: ${formatDecimal(input.calculation.quantity)}`,
    `Custo operacional unitario: ${formatCurrencyFromNumber(input.calculation.operationalUnitCost)}`,
    `Preco minimo para margem: ${formatCurrencyFromNumber(input.calculation.protectedUnitPrice)}`,
    `Preco sugerido unitario: ${formatCurrencyFromNumber(input.calculation.suggestedUnitPrice)}`,
    `Total sugerido: ${formatCurrencyFromNumber(input.calculation.suggestedTotal)}`,
    `Margem bruta estimada: ${input.calculation.grossMarginPercent.toFixed(1)}%`,
    `Gap vs. mercado: ${input.calculation.gapToMarketPercent.toFixed(1)}%`,
    "",
    "LEITURA",
    input.calculation.statusDescription,
    "",
    "OBSERVACOES",
    input.notes.trim() || "Sem observacoes adicionais."
  ].join("\n");
}

function findMatchedItem(
  items: PricingReferenceItem[],
  insight: PricingInsightOption | null
) {
  if (items.length === 0) {
    return null;
  }

  if (!insight) {
    return items[0] ?? null;
  }

  const normalizedInsight = normalizeText(`${insight.itemTitle} ${insight.familyLabel}`);
  return (
    items.find((item) => {
      const normalizedItem = normalizeText(`${item.label} ${item.description}`);
      return normalizedItem.length > 0 && normalizedInsight.includes(normalizedItem.slice(0, 32));
    }) ??
    items.find((item) => normalizeText(item.description).includes(normalizeText(insight.itemTitle).slice(0, 24))) ??
    items[0] ??
    null
  );
}

function Field({
  label,
  children,
  className
}: {
  label: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <label className={`space-y-1 ${className ?? ""}`}>
      <span className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
        {label}
      </span>
      {children}
    </label>
  );
}

function EditorSectionHeader({
  title,
  subtitle,
  actions
}: {
  title: string;
  subtitle: string;
  actions?: React.ReactNode;
}) {
  return (
    <header className="flex flex-col gap-3 border-b border-border/70 px-6 py-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h3 className="text-lg font-semibold text-foreground">{title}</h3>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

function Metric({
  label,
  value,
  icon: Icon,
  tone
}: {
  label: string;
  value: string;
  icon: LucideIcon;
  tone: PriceTone;
}) {
  const toneClass = {
    success: "text-emerald-600 dark:text-emerald-300",
    warning: "text-amber-600 dark:text-amber-300",
    danger: "text-rose-600 dark:text-rose-300",
    neutral: "text-foreground"
  }[tone];

  return (
    <div className="surface px-4 py-4">
      <div className="flex items-center gap-2">
        <Icon className={`h-4 w-4 ${toneClass}`} />
        <p className="panel-label">{label}</p>
      </div>
      <p className={`mt-2 text-lg font-semibold ${toneClass}`}>{value}</p>
    </div>
  );
}

function InsightText({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-border/75 bg-card px-4 py-3 dark:border-[#24324F] dark:bg-[#111C31]">
      <p className="panel-label">{title}</p>
      <p className="mt-2 text-sm leading-6 text-muted-foreground">{text}</p>
    </div>
  );
}

function MiniInfo({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-border/75 bg-card px-3 py-2 dark:border-[#24324F] dark:bg-[#0F172A]">
      <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-muted-foreground">
        {label}
      </p>
      <p className="mt-1 text-sm font-semibold text-foreground">{value}</p>
    </div>
  );
}

function sourceBadgeClass(source: PricingInsightOption["source"]) {
  return source === "pncp_api"
    ? "inline-flex rounded-full border border-emerald-300/40 bg-emerald-50 px-2.5 py-1 text-xs font-semibold text-emerald-700 dark:bg-emerald-300/10 dark:text-emerald-200"
    : "inline-flex rounded-full border border-amber-300/40 bg-amber-50 px-2.5 py-1 text-xs font-semibold text-amber-700 dark:bg-amber-300/10 dark:text-amber-200";
}

function toneBoxClass(tone: PriceTone) {
  const base = "mt-3 rounded-xl border px-3 py-3";

  if (tone === "success") {
    return `${base} border-emerald-300/40 bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-200`;
  }

  if (tone === "warning") {
    return `${base} border-amber-300/40 bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-200`;
  }

  if (tone === "danger") {
    return `${base} border-rose-300/40 bg-rose-50 text-rose-700 dark:bg-rose-500/15 dark:text-rose-200`;
  }

  return `${base} border-border/75 bg-muted/45 text-muted-foreground dark:bg-[#111C31]`;
}

function parseDecimal(value: string) {
  const normalized = value.replace(",", ".").trim();
  if (!normalized) {
    return 0;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function parseMoney(value: string) {
  const clean = value.replace(/[^\d,.-]/g, "").trim();
  if (!clean) {
    return 0;
  }

  const normalized = clean.includes(",") ? clean.replace(/\./g, "").replace(",", ".") : clean;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function centsToNumber(value: number | null | undefined) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return null;
  }

  return value / 100;
}

function formatCurrencyFromCents(value: number | null) {
  return formatCurrencyFromNumber(centsToNumber(value) ?? null);
}

function formatCurrencyFromNumber(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value) || value <= 0) {
    return "Nao informado";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatDecimal(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    minimumFractionDigits: value % 1 === 0 ? 0 : 2,
    maximumFractionDigits: 2
  }).format(value);
}

function formatCompactDate(value: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return "Data nao informada";
  }

  return new Intl.DateTimeFormat("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

function normalizeText(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/\s+/g, " ")
    .trim();
}
