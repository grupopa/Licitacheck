import { CheckCircle2, Sparkles } from "lucide-react";

import { SubscribePlanButton } from "@/components/public/subscribe-plan-button";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { getPlanLinkedCnpjLimit, MAX_SELF_SERVICE_LINKED_CNPJS } from "@/lib/constants";
import { formatCurrencyBRL } from "@/lib/format";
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

const ANNUAL_PRICE_CENTS_BY_PLAN: Partial<Record<PricingPlan["key"], number>> = {
  STARTER: 149000,
  PRO: 349000,
  ENTERPRISE: 799000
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

  return (
    <div className="grid gap-5 xl:grid-cols-4">
      {plans.map((plan) => {
        const isFeatured = plan.key === "PRO";
        const isCurrent = currentPlanKey === plan.key;
        const isPaidPlan = plan.key !== "FREE_TRIAL";
        const annualPriceCents = ANNUAL_PRICE_CENTS_BY_PLAN[plan.key];
        const ctaLabel = getPlanCtaLabel(plan.key);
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
            className={`relative flex h-full flex-col overflow-hidden ${cardClassName}`}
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

            <CardHeader className="space-y-5 pb-3">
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
                  className={`text-[2.45rem] font-semibold leading-none tracking-tight ${
                    isFeatured
                      ? "text-white"
                      : isDark
                        ? "text-[#E2E8F0]"
                        : "text-slate-950"
                  }`}
                >
                  {formatCurrencyBRL(plan.priceMonthlyCents)}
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
                  {plan.key === "FREE_TRIAL" ? "grátis por 7 dias" : "por mês"}
                </p>
                {annualPriceCents ? (
                  <div
                    className={`mt-4 rounded-[14px] border px-3 py-2 text-sm leading-6 ${
                      isFeatured
                        ? isDark
                          ? "border-[#3B82F6]/30 bg-[#0E1D3A] text-[#DBEAFE]"
                          : "border-white/10 bg-white/5 text-slate-200"
                        : isDark
                          ? "border-[#334155] bg-[#0E1A30] text-[#CBD5E1]"
                          : "border-slate-200 bg-white text-slate-700"
                    }`}
                  >
                    <p className="font-semibold">{formatCurrencyBRL(annualPriceCents)} por ano</p>
                    <p className="text-xs uppercase tracking-[0.14em]">Economize 2 meses</p>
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

            <CardContent className="flex grow flex-col space-y-5 pt-2">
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
                    <a href="/register">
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
  );
}
