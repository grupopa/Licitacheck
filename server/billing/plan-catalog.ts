import type { PlanKey } from "@prisma/client";

export type BillingCycle = "monthly" | "annual";
export type PaymentMethod = "credit_card" | "pix" | "boleto";

export const PLAN_ANNUAL_PRICE_CENTS: Partial<Record<PlanKey, number>> = {
  STARTER: 149000,
  PRO: 349000,
  ENTERPRISE: 799000
};

export const PLAN_ANNUAL_INSTALLMENT_LIMITS: Partial<Record<PlanKey, number>> = {
  STARTER: 3,
  PRO: 6,
  ENTERPRISE: 12
};

export function getPlanPriceCents(input: {
  planKey: PlanKey;
  priceMonthlyCents: number;
  billingCycle: BillingCycle;
}) {
  if (input.planKey === "FREE_TRIAL") {
    return 0;
  }

  if (input.billingCycle === "annual") {
    return PLAN_ANNUAL_PRICE_CENTS[input.planKey] ?? input.priceMonthlyCents * 10;
  }

  return input.priceMonthlyCents;
}

export function getAnnualInstallmentLimit(planKey: PlanKey) {
  return PLAN_ANNUAL_INSTALLMENT_LIMITS[planKey] ?? 1;
}

export function addBillingPeriod(periodStart: Date, billingCycle: BillingCycle) {
  const periodEnd = new Date(periodStart);

  if (billingCycle === "annual") {
    periodEnd.setFullYear(periodEnd.getFullYear() + 1);
    return periodEnd;
  }

  periodEnd.setMonth(periodEnd.getMonth() + 1);
  return periodEnd;
}

export const PLAN_CATALOG: ReadonlyArray<{
  key: PlanKey;
  name: string;
  description: string;
  priceMonthlyCents: number;
  analysesPerMonth: number;
  aiEnabled: boolean;
  exportEnabled: boolean;
  prioritySupport: boolean;
  teamSeats: number;
}> = [
  {
    key: "FREE_TRIAL",
    name: "Teste grátis 7 dias",
    description:
      "Acesso inicial ao Radar por 7 dias. Ao final do período, escolha um plano pago para continuar.",
    priceMonthlyCents: 0,
    analysesPerMonth: 3,
    aiEnabled: false,
    exportEnabled: false,
    prioritySupport: false,
    teamSeats: 1
  },
  {
    key: "STARTER",
    name: "Essencial",
    description: "Plano de entrada para operação enxuta com 1 CNPJ vinculado por conta.",
    priceMonthlyCents: 14900,
    analysesPerMonth: 15,
    aiEnabled: false,
    exportEnabled: true,
    prioritySupport: false,
    teamSeats: 1
  },
  {
    key: "PRO",
    name: "Profissional",
    description: "Mais volume operacional, relatórios e fluxos completos com 1 CNPJ por conta.",
    priceMonthlyCents: 34900,
    analysesPerMonth: 60,
    aiEnabled: true,
    exportEnabled: true,
    prioritySupport: false,
    teamSeats: 3
  },
  {
    key: "ENTERPRISE",
    name: "Empresa",
    description: "Operação completa com suporte prioritário e até 2 CNPJs vinculados por conta.",
    priceMonthlyCents: 79900,
    analysesPerMonth: 180,
    aiEnabled: true,
    exportEnabled: true,
    prioritySupport: true,
    teamSeats: 10
  }
];
