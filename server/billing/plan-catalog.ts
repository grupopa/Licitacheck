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
