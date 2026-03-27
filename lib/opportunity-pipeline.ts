export const OPPORTUNITY_PIPELINE_STAGES = [
  "NOVA_OPORTUNIDADE",
  "EM_TRIAGEM",
  "EM_ANALISE",
  "APROVADA",
  "DESCARTADA",
  "ACOMPANHAMENTO"
] as const;

export type OpportunityPipelineStage = (typeof OPPORTUNITY_PIPELINE_STAGES)[number];

export const OPPORTUNITY_PIPELINE_COLUMNS: Array<{
  id: OpportunityPipelineStage;
  label: string;
  hint: string;
}> = [
  {
    id: "NOVA_OPORTUNIDADE",
    label: "Nova oportunidade",
    hint: "Entrada inicial"
  },
  {
    id: "EM_TRIAGEM",
    label: "Em triagem",
    hint: "Validacao de escopo"
  },
  {
    id: "EM_ANALISE",
    label: "Em analise",
    hint: "Leitura em andamento"
  },
  {
    id: "APROVADA",
    label: "Aprovada",
    hint: "Prioridade comercial"
  },
  {
    id: "DESCARTADA",
    label: "Descartada",
    hint: "Sem aderencia no momento"
  },
  {
    id: "ACOMPANHAMENTO",
    label: "Acompanhamento / recurso",
    hint: "Pos decisao"
  }
];

export function normalizeOpportunityPipelineStage(
  stage: string | null | undefined
): OpportunityPipelineStage {
  if (!stage) {
    return "NOVA_OPORTUNIDADE";
  }

  return OPPORTUNITY_PIPELINE_STAGES.includes(stage as OpportunityPipelineStage)
    ? (stage as OpportunityPipelineStage)
    : "NOVA_OPORTUNIDADE";
}
