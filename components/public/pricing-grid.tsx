"use client";

import { useState } from "react";
import { CheckCircle2, Sparkles } from "lucide-react";

import { SubscribePlanButton } from "@/components/public/subscribe-plan-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader } from "@/components/ui/card";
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

  return "Falar com comercial";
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
    `${linkedCnpjLimit} CNPJ(s) vinculado(s) por conta`,
    plan.aiEnabled ? "Análises executivas e recursos avançados" : "Triagem objetiva e checklist operacional",
    plan.exportEnabled ? "Exportação e material imprimível" : "Sem exportação",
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
      "Automação de disputa e monitoramento: em breve"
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

  if (plan.key === "ENTERPRISE") {
    return {
      priceCents: null,
      periodLabel: "condições comerciais",
      monthlyEquivalentCents: null,
      annualSavingsCents: null,
      customPriceLabel: "Sob consulta"
    };
  }

  if (billingCycle === "annual") {
    const annualPriceCents = getPlanAnnualPriceCents(plan);

    return {
      priceCents: annualPriceCents,
      periodLabel: "por ano",
      monthlyEquivalentCents: Math.round(annualPriceCents / 12),
      annualSavingsCents: plan.priceMonthlyCents * 12 - annualPriceCents,
      customPriceLabel: null
    };
  }

  return {
    priceCents: plan.priceMonthlyCents,
    periodLabel: "por mês",
    monthlyEquivalentCents: null,
    annualSavingsCents: null,
    customPriceLabel: null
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
              ? "border-[#334155] bg-slate-950/80"
              : "border-border bg-background/85 shadow-[0_20px_50px_-35px_rgba(15,23,42,0.65)]"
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
                        ? "bg-background text-[#0B1220] shadow-sm"
                        : "bg-slate-950 text-white shadow-sm"
                      : isDark
                        ? "text-foreground hover:bg-muted/5"
                        : "text-muted-foreground hover:bg-muted"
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
                  ? "bg-amber-500 text-slate-950"
                  : "bg-warning/10 text-amber-700"
              }`}
            >
              Economize 2 meses
            </span>
          ) : null}
        </div>
      </div>

        <div className="grid gap-6 lg:grid-cols-2 2xl:grid-cols-4">
        {plans.map((plan) => {
          const isFeatured = plan.key === "PRO";
          const isCurrent = currentPlanKey === plan.key;
          const isPaidPlan = plan.key !== "FREE_TRIAL";
          const ctaLabel = getPlanCtaLabel(plan.key);
          const displayPrice = getPlanDisplayPrice(plan, billingCycle);

          const cardClassName = isFeatured
            ? isDark
              ? "border-blue-500/30 bg-gradient-to-b from-[#0C1A3D] to-[#060E1F] text-foreground shadow-[0_0_0_1px_rgba(59,130,246,0.15),0_28px_70px_-36px_rgba(2,6,23,0.95)]"
              : "border-slate-900 bg-slate-950 text-white shadow-[0_0_0_1px_rgba(15,23,42,0.08),0_28px_70px_-36px_rgba(15,23,42,0.78)]"
            : isDark
              ? "border-border bg-[#0B1222] text-[#E2E8F0] shadow-[0_0_0_1px_rgba(30,41,59,0.5),0_24px_60px_-42px_rgba(2,6,23,0.95)]"
              : "border-border bg-background text-card-foreground shadow-[0_0_0_1px_rgba(15,23,42,0.04),0_1px_3px_rgba(15,23,42,0.06),0_20px_50px_-35px_rgba(15,23,42,0.12)]";

          return (
            <Card
              key={plan.key}
              className={`relative flex h-full min-w-0 flex-col rounded-2xl transition-all duration-300 ${cardClassName}`}
            >
              {isFeatured ? (
                <div className="absolute right-4 top-4 z-10">
                  <Badge
                    className={`gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${
                      isDark
                        ? "bg-blue-500/20 text-blue-300 ring-1 ring-blue-500/30"
                        : "bg-slate-900 text-white"
                    }`}
                  >
                    <Sparkles className="h-3.5 w-3.5" />
                    Mais escolhido
                  </Badge>
                </div>
              ) : null}

              <CardHeader className="space-y-3 border-b-0 pb-4 px-6 pt-6 sm:px-7 sm:pt-7">
                <div className="space-y-1">
                  <p
                    className={`text-xs font-semibold uppercase tracking-[0.2em] ${
                      isFeatured
                        ? isDark
                          ? "text-blue-400"
                          : "text-slate-400"
                        : isDark
                          ? "text-muted-foreground"
                          : "text-slate-400"
                    }`}
                  >
                    Plano
                  </p>
                  <h3
                    className={`text-2xl font-bold tracking-tight ${
                      isFeatured
                        ? isDark
                          ? "text-white"
                          : "text-white"
                        : isDark
                          ? "text-slate-100"
                          : "text-foreground"
                    }`}
                  >
                    {plan.name}
                  </h3>
                  <p
                    className={`text-sm leading-relaxed ${
                      isFeatured
                        ? isDark
                          ? "text-blue-200/70"
                          : "text-slate-300"
                        : isDark
                          ? "text-slate-400"
                          : "text-muted-foreground"
                    }`}
                  >
                    {getPlanIdealProfile(plan.key)}
                  </p>
                </div>

                <div className="space-y-1">
                  <p
                    className={`text-4xl font-bold tracking-tight tabular-nums sm:text-[2.5rem] ${
                      isFeatured
                        ? isDark
                          ? "text-white"
                          : "text-white"
                        : isDark
                          ? "text-slate-100"
                          : "text-foreground"
                    }`}
                  >
                    {displayPrice.customPriceLabel ?? formatCurrencyBRL(displayPrice.priceCents ?? 0)}
                  </p>
                  <p
                    className={`text-xs font-semibold uppercase tracking-[0.15em] ${
                      isFeatured
                        ? isDark
                          ? "text-blue-300/60"
                          : "text-slate-400"
                        : isDark
                          ? "text-muted-foreground"
                          : "text-slate-400"
                    }`}
                  >
                    {displayPrice.periodLabel}
                  </p>
                  {billingCycle === "annual" && plan.key !== "FREE_TRIAL" && plan.key !== "ENTERPRISE" ? (
                    <div className="mt-3 space-y-2">
                      {displayPrice.monthlyEquivalentCents ? (
                        <p
                          className={`text-sm ${
                            isFeatured
                              ? isDark
                                ? "text-blue-200/60"
                                : "text-slate-300"
                              : isDark
                                ? "text-slate-400"
                                : "text-muted-foreground"
                          }`}
                        >
                          equivale a {formatCurrencyBRL(displayPrice.monthlyEquivalentCents)}/mês
                        </p>
                      ) : null}
                      {displayPrice.annualSavingsCents && displayPrice.annualSavingsCents > 0 ? (
                        <span
                          className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold ${
                            isFeatured
                              ? "bg-amber-400/20 text-amber-300"
                              : isDark
                                ? "bg-amber-500/15 text-amber-400"
                                : "bg-amber-100 text-amber-700"
                          }`}
                        >
                          Economize {formatCurrencyBRL(displayPrice.annualSavingsCents)}/ano
                        </span>
                      ) : null}
                      {getAnnualPaymentLabel(plan.key) ? (
                        <p
                          className={`text-xs ${
                            isFeatured
                              ? isDark
                                ? "text-blue-200/50"
                                : "text-slate-400"
                              : isDark
                                ? "text-muted-foreground"
                                : "text-slate-400"
                          }`}
                        >
                          {getAnnualPaymentLabel(plan.key)}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>

                <p
                  className={`border-t pt-4 text-sm leading-relaxed ${
                    isFeatured
                      ? isDark
                        ? "border-blue-500/20 text-blue-100/70"
                        : "border-white/10 text-slate-300"
                      : isDark
                        ? "border-slate-700/50 text-slate-400"
                        : "border-slate-100 text-muted-foreground"
                  }`}
                >
                  {plan.description}
                </p>
              </CardHeader>

              <CardContent className="flex grow flex-col px-6 pb-6 pt-2 sm:px-7">
                <ul className="grow space-y-2.5">
                  {getPlanFeatures(plan).map((feature) => (
                    <li
                      key={feature}
                      className={`flex items-start gap-3 rounded-xl px-3 py-2 ${
                        isFeatured
                          ? isDark
                            ? "bg-blue-500/5 text-blue-50"
                            : "bg-muted/5 text-slate-200"
                          : isDark
                            ? "bg-slate-800/50 text-slate-300"
                            : "bg-muted text-foreground"
                      }`}
                    >
                      <CheckCircle2
                        className={`mt-0.5 h-4 w-4 shrink-0 ${
                          isFeatured
                            ? isDark
                              ? "text-blue-400"
                              : "text-cyan-300"
                            : isDark
                              ? "text-blue-400"
                              : "text-blue-500"
                        }`}
                      />
                      <span className="text-sm leading-relaxed">{feature}</span>
                    </li>
                  ))}
                </ul>

                <div className="mt-6">
                  {showCallToAction ? (
                    isCurrent ? (
                      <div
                        className={`rounded-xl border px-4 py-3 text-center text-sm font-medium ${
                          isFeatured
                            ? isDark
                              ? "border-blue-500/25 bg-blue-500/10 text-blue-300"
                              : "border-white/15 bg-muted/5 text-slate-100"
                            : isDark
                              ? "border-emerald-500/25 bg-emerald-500/10 text-emerald-400"
                              : "border-emerald-200 bg-emerald-50 text-emerald-700"
                        }`}
                      >
                        Plano atual
                      </div>
                    ) : currentPlanKey ? (
                      isPaidPlan && plan.key !== "ENTERPRISE" ? (
                        <SubscribePlanButton
                          planKey={plan.key as "STARTER" | "PRO" | "ENTERPRISE"}
                          label={ctaLabel}
                          billingCycle={billingCycle}
                          planName={plan.name}
                          amountCents={displayPrice.priceCents ?? undefined}
                        />
                      ) : plan.key === "ENTERPRISE" ? (
                        <Button asChild variant="outline" className="w-full rounded-xl">
                          <a href="/contato?assunto=plano-empresa">{ctaLabel}</a>
                        </Button>
                      ) : (
                        <div
                          className={`rounded-xl border px-4 py-3 text-center text-sm ${
                            isDark
                              ? "border-slate-700 bg-slate-800/50 text-slate-400"
                              : "border-border bg-muted text-muted-foreground"
                          }`}
                        >
                          Disponível para novos cadastros.
                        </div>
                      )
                    ) : (
                      <Button
                        asChild
                        variant={isFeatured ? "secondary" : "default"}
                        className={`w-full rounded-xl py-5 text-sm font-semibold transition-all duration-200 ${
                          isFeatured
                            ? isDark
                              ? "bg-background text-foreground hover:bg-muted"
                              : "bg-slate-900 text-white hover:bg-slate-800"
                            : isDark
                              ? "bg-blue-600 text-white hover:bg-blue-500"
                              : "bg-slate-900 text-white hover:bg-slate-800"
                        }`}
                      >
                        <a href={plan.key === "ENTERPRISE" ? "/contato?assunto=plano-empresa" : `/register?plan=${plan.key}&billingCycle=${billingCycle}`}>
                          {ctaLabel}
                        </a>
                      </Button>
                    )
                  ) : null}
                </div>
              </CardContent>
            </Card>
          );
        })}
      </div>
    </div>
  );
}
