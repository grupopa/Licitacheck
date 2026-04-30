"use client";

import { useState } from "react";
import { CheckCircle2, Sparkles } from "lucide-react";

import { SubscribePlanButton } from "@/components/public/subscribe-plan-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getPlanLinkedCnpjLimit, MAX_SELF_SERVICE_LINKED_CNPJS } from "@/lib/constants";
import { formatCurrencyBRL } from "@/lib/format";
import {
  getAnnualInstallmentLimit,
  PLAN_ANNUAL_PRICE_CENTS,
  type BillingCycle
} from "@/server/billing/plan-catalog";
import {
  listLockedToolSuiteFeatures,
  listUnlockedToolSuiteFeatures
} from "@/lib/tool-suite-access";

type PricingPlan = {
  id?: string;
  key: "FREE_TRIAL" | "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  analysesPerMonth: number;
  aiEnabled: boolean;
  exportEnabled: boolean;
  prioritySupport: boolean;
  teamSeats: number;
};

function getPlanIdealProfile(planKey: PricingPlan["key"]) {
  if (planKey === "FREE_TRIAL") {
    return "Ideal para validar o fluxo na primeira semana.";
  }

  if (planKey === "STARTER") {
    return "Ideal para empresa enxuta com operação inicial.";
  }

  if (planKey === "PRO") {
    return "Ideal para operação recorrente com time comercial ativo.";
  }

  return "Ideal para operação madura com mais volume e governança.";
}

function getPlanCtaLabel(planKey: PricingPlan["key"]) {
  if (planKey === "FREE_TRIAL") {
    return "Criar conta grátis";
  }

  if (planKey === "STARTER") {
    return "Começar com Essencial";
  }

  if (planKey === "PRO") {
    return "Começar com Profissional";
  }

  return "Começar com Empresa";
}

function getPlanFeatures(plan: PricingPlan) {
  const linkedCnpjLimit = getPlanLinkedCnpjLimit(plan.key);
  const unlockedTools = listUnlockedToolSuiteFeatures(plan.key);
  const lockedTools = listLockedToolSuiteFeatures(plan.key);

  if (plan.key === "FREE_TRIAL") {
    return [
      "7 dias de acesso inicial",
      "Radar de licitações liberado",
      "3 análises no período de teste",
      "1 CNPJ vinculado durante o teste",
      "Ferramentas premium em modo demonstração",
      "Análise de concorrente bloqueada",
      "Ao final do teste, escolha um plano pago"
    ];
  }

  const baseFeatures = [
    `${plan.analysesPerMonth} análises por mês`,
    `${plan.teamSeats} assento(s)`,
    `${linkedCnpjLimit} CNPJ(s) vinculado(s) por conta`,
    plan.aiEnabled ? "Relatórios executivos e recursos avançados" : "Triagem objetiva e checklist operacional",
    plan.exportEnabled ? "Exportação e relatório imprimível" : "Sem exportação",
    plan.prioritySupport ? "Suporte prioritário" : "Suporte padrão"
  ];
  const unlockedToolLabels = unlockedTools.map((feature) => feature.shortLabel);
  if (unlockedToolLabels.length > 0) {
    baseFeatures.push(`Ferramentas premium: ${unlockedToolLabels.join(", ")}`);
  }
  if (lockedTools.length > 0) {
    baseFeatures.push("Recursos premium adicionais via upgrade de plano.");
  }

  if (plan.key === "STARTER") {
    baseFeatures.push("Análise de concorrente disponível a partir do plano Profissional.");
  } else if (plan.key === "PRO" || plan.key === "ENTERPRISE") {
    baseFeatures.push("Análise de concorrente por CNPJ com trilha documental.");
  }

  if (plan.key === "ENTERPRISE") {
    baseFeatures.push(
      `Mais de ${MAX_SELF_SERVICE_LINKED_CNPJS} CNPJs mediante validação comercial`,
      "Chat do pregoeiro e monitoramento premium completo"
    );
  }

  return baseFeatures;
}

function getAnnualPaymentLabel(planKey: PricingPlan["key"]) {
  if (planKey === "FREE_TRIAL") {
    return null;
  }

  const installmentLimit = getAnnualInstallmentLimit(planKey);
  return `PIX à vista ou cartão em até ${installmentLimit}x sem juros`;
}

function getPlanAnnualPriceCents(plan: PricingPlan) {
  return PLAN_ANNUAL_PRICE_CENTS[plan.key] ?? plan.priceMonthlyCents * 10;
}

function getPlanDisplayPrice(plan: PricingPlan, billingCycle: BillingCycle) {
  if (plan.key === "FREE_TRIAL") {
    return {
      priceCents: 0,
      periodLabel: "grátis por 7 dias",
      monthlyEquivalentCents: null,
      annualSavingsCents: null
    };
  }

  if (billingCycle === "annual") {
    const annualPriceCents = getPlanAnnualPriceCents(plan);

    return {
      priceCents: annualPriceCents,
      periodLabel: "por ano",
      monthlyEquivalentCents: Math.round(annualPriceCents / 12),
      annualSavingsCents: plan.priceMonthlyCents * 12 - annualPriceCents
    };
  }

  return {
    priceCents: plan.priceMonthlyCents,
    periodLabel: "por mês",
    monthlyEquivalentCents: null,
    annualSavingsCents: null
  };
}

export function PricingGrid({
  plans,
  showCallToAction = true,
  currentPlanKey,
  theme = "light"
}: {
  plans: PricingPlan[];
  showCallToAction?: boolean;
  currentPlanKey?: PricingPlan["key"] | null;
  theme?: "light" | "dark";
}) {
  const isDark = theme === "dark";
  const [billingCycle, setBillingCycle] = useState<BillingCycle>("monthly");

  return (
    <div className="space-y-7">
      <div className="flex justify-center">
        <div
          className={`flex w-full max-w-md flex-col items-center gap-3 rounded-full border p-1.5 sm:w-auto sm:flex-row ${
            isDark
              ? "border-[#334155] bg-[#0A1428]/80"
              : "border-slate-200 bg-white/85 shadow-[0_20px_50px_-35px_rgba(15,23,42,0.65)]"
          }`}
        >
          <div className="grid w-full grid-cols-2 gap-1 sm:w-auto">
            {(["monthly", "annual"] as const).map((cycle) => {
              const isActive = billingCycle === cycle;

              return (
                <button
                  key={cycle}
                  type="button"
                  onClick={() => setBillingCycle(cycle)}
                  className={`h-10 rounded-full px-6 text-sm font-semibold transition ${
                    isActive
                      ? isDark
                        ? "bg-white text-[#0B1220] shadow-sm"
                        : "bg-slate-950 text-white shadow-sm"
                      : isDark
                        ? "text-[#CBD5E1] hover:bg-white/5"
                        : "text-slate-600 hover:bg-slate-100"
                  }`}
                  aria-pressed={isActive}
                >
                  {cycle === "monthly" ? "Mensal" : "Anual"}
                </button>
              );
            })}
          </div>
          {billingCycle === "annual" ? (
            <span
              className={`whitespace-nowrap rounded-full px-3 py-1 text-xs font-semibold ${
                isDark
                  ? "bg-[#F59E0B] text-[#111827]"
                  : "bg-[#FEF3C7] text-[#92400E]"
              }`}
            >
              Economize 2 meses
            </span>
          ) : null}
        </div>
      </div>

      <div className="grid gap-5 xl:grid-cols-4">
        {plans.map((plan) => {
          const isFeatured = plan.key === "PRO";
          const isCurrent = currentPlanKey === plan.key;
          const isPaidPlan = plan.key !== "FREE_TRIAL";
          const ctaLabel = getPlanCtaLabel(plan.key);
          const displayPrice = getPlanDisplayPrice(plan, billingCycle);
          const cardClassName = isFeatured
            ? isDark
              ? "border-[#3B82F6]/40 bg-gradient-to-b from-[#0A1732] to-[#081225] text-white shadow-[0_28px_70px_-36px_rgba(2,6,23,0.95)]"
              : "border-slate-900 bg-slate-950 text-white shadow-[0_28px_70px_-36px_rgba(15,23,42,0.78)]"
            : isDark
              ? "border-[#23324A] bg-[#0A1428] text-[#E2E8F0] shadow-[0_24px_60px_-42px_rgba(2,6,23,0.95)]"
              : "surface-strong text-slate-900";

          return (
            <Card
              key={plan.key}
              className={`relative flex h-full min-w-0 flex-col overflow-hidden ${cardClassName}`}
            >
            {isFeatured ? (
              <div className="absolute right-4 top-4">
                <Badge
                  className={`gap-1 rounded-full px-3 py-1 ${
                    isDark
                      ? "bg-[#1E3A8A]/45 text-[#DBEAFE]"
                      : "bg-white/10 text-white"
                  }`}
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  Mais escolhido
                </Badge>
              </div>
            ) : null}

            <CardHeader className="space-y-5 pb-3 max-sm:p-5">
              <div>
                <p
                  className={`text-[11px] font-semibold uppercase tracking-[0.2em] ${
                    isFeatured
                      ? isDark
                        ? "text-[#93C5FD]"
                        : "text-slate-400"
                      : isDark
                        ? "text-[#94A3B8]"
                        : "text-muted-foreground"
                  }`}
                >
                  Plano
                </p>
                <CardTitle
                  className={`mt-2 text-[2.05rem] leading-[1.08] tracking-tight ${
                    isFeatured
                      ? "text-white"
                      : isDark
                        ? "text-[#E2E8F0]"
                        : "text-slate-900"
                  }`}
                >
                  {plan.name}
                </CardTitle>
                <p
                  className={`mt-2 text-[13px] leading-6 ${
                    isFeatured
                      ? isDark
                        ? "text-[#BFDBFE]"
                        : "text-slate-300"
                      : isDark
                        ? "text-[#94A3B8]"
                        : "text-slate-500"
                  }`}
                >
                  {getPlanIdealProfile(plan.key)}
                </p>
              </div>
              <div>
                <p
                  className={`text-[2.05rem] font-semibold leading-none tracking-tight sm:text-[2.45rem] ${
                    isFeatured
                      ? "text-white"
                      : isDark
                        ? "text-[#E2E8F0]"
                        : "text-slate-950"
                  }`}
                >
                  {formatCurrencyBRL(displayPrice.priceCents)}
                </p>
                <p
                  className={`mt-2 text-[13px] font-medium uppercase tracking-[0.14em] ${
                    isFeatured
                      ? isDark
                        ? "text-[#BFDBFE]"
                        : "text-slate-300"
                      : isDark
                        ? "text-[#94A3B8]"
                        : "text-muted-foreground"
                  }`}
                >
                  {displayPrice.periodLabel}
                </p>
                {billingCycle === "annual" && plan.key !== "FREE_TRIAL" ? (
                  <div className="mt-4 space-y-2">
                    {displayPrice.monthlyEquivalentCents ? (
                      <p
                        className={`text-sm font-medium ${
                          isFeatured
                            ? isDark
                              ? "text-[#BFDBFE]"
                              : "text-slate-300"
                            : isDark
                              ? "text-[#94A3B8]"
                              : "text-slate-600"
                        }`}
                      >
                        equivale a {formatCurrencyBRL(displayPrice.monthlyEquivalentCents)}/mês
                      </p>
                    ) : null}
                    {displayPrice.annualSavingsCents && displayPrice.annualSavingsCents > 0 ? (
                      <p
                        className={`inline-flex rounded-full px-3 py-1 text-xs font-semibold ${
                          isFeatured
                            ? "bg-[#F59E0B] text-[#111827]"
                            : isDark
                              ? "bg-[#F59E0B] text-[#111827]"
                              : "bg-[#FEF3C7] text-[#92400E]"
                        }`}
                      >
                        Economize {formatCurrencyBRL(displayPrice.annualSavingsCents)} por ano
                      </p>
                    ) : null}
                    {getAnnualPaymentLabel(plan.key) ? (
                      <p
                        className={`text-xs font-medium ${
                          isFeatured
                            ? isDark
                              ? "text-[#BFDBFE]"
                              : "text-slate-300"
                            : isDark
                              ? "text-[#94A3B8]"
                              : "text-slate-500"
                        }`}
                      >
                        {getAnnualPaymentLabel(plan.key)}
                      </p>
                    ) : null}
                  </div>
                ) : null}
              </div>
              <p
                className={`border-t pt-4 text-sm leading-7 ${
                  isFeatured
                    ? isDark
                      ? "text-[#DBEAFE]"
                      : "text-slate-300"
                    : isDark
                      ? "text-[#CBD5E1]"
                      : "text-slate-700"
                }`}
              >
                {plan.description}
              </p>
            </CardHeader>

            <CardContent className="flex grow flex-col space-y-5 pt-2 max-sm:p-5 max-sm:pt-2">
              <ul className="grow space-y-3">
                {getPlanFeatures(plan).map((feature) => (
                  <li
                    key={feature}
                    className={`flex items-start gap-3 rounded-[16px] px-3 py-2.5 ${
                      isFeatured
                        ? isDark
                          ? "bg-[#0E1D3A] text-[#E2E8F0]"
                          : "bg-white/5 text-slate-200"
                        : isDark
                          ? "bg-[#0F1D39] text-[#CBD5E1]"
                          : "bg-secondary/35 text-slate-700"
                    }`}
                  >
                    <CheckCircle2
                      className={`mt-0.5 h-4 w-4 shrink-0 ${
                        isFeatured
                          ? isDark
                            ? "text-[#60A5FA]"
                            : "text-cyan-300"
                          : isDark
                            ? "text-[#60A5FA]"
                            : "text-primary"
                      }`}
                    />
                    <span className="text-sm leading-6">{feature}</span>
                  </li>
                ))}
              </ul>

              {showCallToAction ? (
                isCurrent ? (
                  <div
                    className={`rounded-[20px] border px-4 py-3 text-sm font-medium ${
                      isFeatured
                        ? isDark
                          ? "border-[#3B82F6]/35 bg-[#0E1D3A] text-[#DBEAFE]"
                          : "border-white/10 bg-white/5 text-slate-200"
                        : isDark
                          ? "border-[#166534]/40 bg-[#052E16] text-[#86EFAC]"
                          : "border-success/30 bg-success/10 text-success"
                    }`}
                  >
                    Plano atual
                  </div>
                ) : currentPlanKey ? (
                  isPaidPlan ? (
                    <SubscribePlanButton
                      planKey={plan.key as "STARTER" | "PRO" | "ENTERPRISE"}
                      label={ctaLabel}
                      billingCycle={billingCycle}
                      planName={plan.name}
                      amountCents={displayPrice.priceCents}
                    />
                  ) : (
                    <div
                      className={`rounded-[20px] border px-4 py-3 text-sm ${
                        isDark
                          ? "border-[#334155] bg-[#0E1A30] text-[#CBD5E1]"
                          : "border-border/70 bg-secondary/30 text-slate-700"
                      }`}
                    >
                      Disponivel para novos cadastros.
                    </div>
                  )
                ) : (
                  <Button
                    asChild
                    variant={isDark ? "default" : isFeatured ? "secondary" : "default"}
                    className={`w-full ${
                      isDark
                        ? isFeatured
                          ? "bg-white text-[#0B1220] hover:bg-[#E2E8F0]"
                          : "border-[#3B82F6] bg-[#1D4ED8] text-white hover:bg-[#1E40AF] hover:text-white"
                        : ""
                    }`}
                  >
                    <a href={`/register?plan=${plan.key}&billingCycle=${billingCycle}`}>
                      {ctaLabel}
                    </a>
                  </Button>
                )
              ) : null}
            </CardContent>
          </Card>
          );
        })}
      </div>
    </div>
  );
}
