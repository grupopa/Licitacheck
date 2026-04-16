"use client";

import { useState } from "react";

import { Input } from "@/components/ui/input";

type PricingReferenceOption = {
  analysisId: string;
  caseName: string;
  agency: string;
  estimatedTotalValueCents: number | null;
};

function parseDecimal(value: string) {
  const normalized = value.replace(",", ".").trim();
  if (!normalized) {
    return 0;
  }

  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? Math.max(0, parsed) : 0;
}

function formatCurrency(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2
  }).format(value);
}

export function ToolPricingCalculator({
  references
}: {
  references: PricingReferenceOption[];
}) {
  const [referenceAnalysisId, setReferenceAnalysisId] = useState("");
  const [directCost, setDirectCost] = useState("");
  const [taxPercent, setTaxPercent] = useState("8");
  const [overheadPercent, setOverheadPercent] = useState("12");
  const [targetMarginPercent, setTargetMarginPercent] = useState("18");
  const [commercialDiscountPercent, setCommercialDiscountPercent] = useState("0");

  const selectedReference = references.find((item) => item.analysisId === referenceAnalysisId) ?? null;
  const taxRate = parseDecimal(taxPercent) / 100;
  const overheadRate = parseDecimal(overheadPercent) / 100;
  const marginRate = parseDecimal(targetMarginPercent) / 100;
  const discountRate = parseDecimal(commercialDiscountPercent) / 100;
  const baseCost = parseDecimal(directCost);
  const boundedMargin = Math.min(marginRate, 0.95);
  const boundedDiscount = Math.min(discountRate, 0.5);
  const totalOperationalCost = baseCost * (1 + taxRate + overheadRate);
  const priceWithoutDiscount =
    boundedMargin >= 1 ? totalOperationalCost : totalOperationalCost / (1 - boundedMargin);
  const finalSuggestedPrice = priceWithoutDiscount * (1 - boundedDiscount);
  const grossProfit = finalSuggestedPrice - totalOperationalCost;
  const grossMarginPercent = finalSuggestedPrice > 0 ? (grossProfit / finalSuggestedPrice) * 100 : 0;
  const referenceValue =
    typeof selectedReference?.estimatedTotalValueCents === "number"
      ? selectedReference.estimatedTotalValueCents / 100
      : null;
  const gapToReference = referenceValue != null ? finalSuggestedPrice - referenceValue : null;

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 dark:border-[#1E2A44] dark:bg-[#0F172A]">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-[#9CA3AF] dark:text-[#94A3B8]">
          Precificacao automatica
        </p>
        <p className="mt-2 text-sm text-[#475467] dark:text-[#94A3B8]">
          Calcule preco sugerido com custo, impostos, despesas indiretas, margem alvo e desconto comercial.
        </p>

        <div className="mt-3 grid gap-3 lg:grid-cols-2">
          <Field label="Licitacao de referencia (opcional)">
            <select
              value={referenceAnalysisId}
              onChange={(event) => setReferenceAnalysisId(event.target.value)}
              className="h-10 w-full rounded-md border border-input bg-background px-3 text-sm dark:bg-[#111C31] dark:text-[#E2E8F0]"
            >
              {references.length === 0 ? (
                <option value="">Sem referencias disponiveis</option>
              ) : (
                <>
                  <option value="">Sem referencia de edital</option>
                  {references.map((item) => (
                    <option key={item.analysisId} value={item.analysisId}>
                      {item.caseName}
                    </option>
                  ))}
                </>
              )}
            </select>
          </Field>

          <Field label="Custo direto total (R$)">
            <Input
              inputMode="decimal"
              value={directCost}
              onChange={(event) => setDirectCost(event.target.value)}
              placeholder="0,00"
            />
          </Field>

          <Field label="Impostos (%)">
            <Input
              inputMode="decimal"
              value={taxPercent}
              onChange={(event) => setTaxPercent(event.target.value)}
              placeholder="0"
            />
          </Field>

          <Field label="Despesas indiretas (%)">
            <Input
              inputMode="decimal"
              value={overheadPercent}
              onChange={(event) => setOverheadPercent(event.target.value)}
              placeholder="0"
            />
          </Field>

          <Field label="Margem alvo (%)">
            <Input
              inputMode="decimal"
              value={targetMarginPercent}
              onChange={(event) => setTargetMarginPercent(event.target.value)}
              placeholder="0"
            />
          </Field>

          <Field label="Desconto comercial (%)">
            <Input
              inputMode="decimal"
              value={commercialDiscountPercent}
              onChange={(event) => setCommercialDiscountPercent(event.target.value)}
              placeholder="0"
            />
          </Field>
        </div>
      </div>

      <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-4">
        <MiniStat label="Custo operacional total" value={formatCurrency(totalOperationalCost)} />
        <MiniStat label="Preco sugerido final" value={formatCurrency(finalSuggestedPrice)} />
        <MiniStat label="Lucro bruto estimado" value={formatCurrency(grossProfit)} />
        <MiniStat
          label="Margem bruta estimada"
          value={`${Math.max(0, grossMarginPercent).toFixed(1)}%`}
        />
      </div>

      {selectedReference && referenceValue != null ? (
        <div className="rounded-xl border border-[#E5E7EB] bg-white p-4 text-sm dark:border-[#1E2A44] dark:bg-[#0F172A]">
          <>
            <p className="font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">
              Referencia: {selectedReference.caseName} ({selectedReference.agency})
            </p>
            <p className="mt-2 text-[#475467] dark:text-[#94A3B8]">
              Valor estimado da licitacao: {formatCurrency(referenceValue)}
            </p>
            <p className="mt-1 text-[#475467] dark:text-[#94A3B8]">
              Diferenca para seu preco sugerido:{" "}
              {gapToReference != null ? formatCurrency(gapToReference) : "Sem comparacao"}
            </p>
          </>
        </div>
      ) : null}
    </div>
  );
}

function Field({
  label,
  children
}: {
  label: string;
  children: React.ReactNode;
}) {
  return (
    <div className="space-y-2">
      <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[#64748B] dark:text-[#94A3B8]">
        {label}
      </p>
      {children}
    </div>
  );
}

function MiniStat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl border border-[#E5E7EB] bg-white px-4 py-3 dark:border-[#1E2A44] dark:bg-[#0F172A]">
      <p className="text-[11px] font-semibold uppercase tracking-[0.16em] text-[#9CA3AF] dark:text-[#94A3B8]">
        {label}
      </p>
      <p className="mt-2 text-lg font-semibold text-[#0B0F1A] dark:text-[#E2E8F0]">{value}</p>
    </div>
  );
}
