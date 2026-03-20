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
    name: "Free 7 dias",
    description:
      "Cadastro inicial com acesso ao Radar e ate 5 revisoes de oportunidade por 7 dias.",
    priceMonthlyCents: 0,
    analysesPerMonth: 5,
    aiEnabled: false,
    exportEnabled: false,
    prioritySupport: false,
    teamSeats: 1
  },
  {
    key: "STARTER",
    name: "Starter",
    description: "Entrada para equipes pequenas validarem poucos casos por mês.",
    priceMonthlyCents: 14900,
    analysesPerMonth: 5,
    aiEnabled: false,
    exportEnabled: true,
    prioritySupport: false,
    teamSeats: 1
  },
  {
    key: "PRO",
    name: "Pro",
    description: "Fluxo completo com IA local, mais volume operacional e exportação.",
    priceMonthlyCents: 34900,
    analysesPerMonth: 30,
    aiEnabled: true,
    exportEnabled: true,
    prioritySupport: false,
    teamSeats: 3
  },
  {
    key: "ENTERPRISE",
    name: "Enterprise",
    description: "Operação de maior escala, suporte prioritário e maior capacidade mensal.",
    priceMonthlyCents: 79900,
    analysesPerMonth: 250,
    aiEnabled: true,
    exportEnabled: true,
    prioritySupport: true,
    teamSeats: 10
  }
];
