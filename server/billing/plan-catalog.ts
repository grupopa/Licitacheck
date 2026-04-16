import type { PlanKey } from "@prisma/client";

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
    name: "Teste gratis 7 dias",
    description:
      "Acesso inicial ao Radar por 7 dias. Ao final do periodo, escolha um plano pago para continuar.",
    priceMonthlyCents: 0,
    analysesPerMonth: 5,
    aiEnabled: false,
    exportEnabled: false,
    prioritySupport: false,
    teamSeats: 1
  },
  {
    key: "STARTER",
    name: "Basico",
    description: "Plano de entrada para operacao enxuta com 1 CNPJ vinculado por conta.",
    priceMonthlyCents: 14900,
    analysesPerMonth: 8,
    aiEnabled: false,
    exportEnabled: true,
    prioritySupport: false,
    teamSeats: 1
  },
  {
    key: "PRO",
    name: "Intermediario",
    description: "Mais volume operacional, IA habilitada e fluxos completos com 1 CNPJ por conta.",
    priceMonthlyCents: 34900,
    analysesPerMonth: 40,
    aiEnabled: true,
    exportEnabled: true,
    prioritySupport: false,
    teamSeats: 3
  },
  {
    key: "ENTERPRISE",
    name: "Avancado",
    description: "Operacao completa com suporte prioritario e ate 2 CNPJs vinculados por conta.",
    priceMonthlyCents: 79900,
    analysesPerMonth: 250,
    aiEnabled: true,
    exportEnabled: true,
    prioritySupport: true,
    teamSeats: 10
  }
];
