import type {
  DecisionEngineInput,
  DecisionEngineOutput
} from "@/src/modules/decision-engine/domain/decision.types";
import { normalizeStringArray, normalizeText } from "@/src/modules/decision-engine/utils/normalize";

export type DecisionAiPromptPayload = {
  decision: DecisionEngineOutput["decision"];
  classification: DecisionEngineOutput["classification"];
  scores: DecisionEngineOutput["score"];
  headline: string;
  subheadline: string;
  commercialVerdict: string;
  executiveMessage: string;
  nextAction: string;
  objectDescription?: string;
  summary?: string;
  requirements: string[];
  documents: string[];
  risks: Array<{
    type: string;
    level: string;
    title: string;
    description: string;
  }>;
  actionableChecks: string[];
  companyContext?: DecisionEngineInput["companyContext"];
};

export function buildDecisionAiPromptPayload(input: {
  source: DecisionEngineInput;
  output: DecisionEngineOutput;
}): DecisionAiPromptPayload {
  return {
    decision: input.output.decision,
    classification: input.output.classification,
    scores: input.output.score,
    headline: input.output.headline,
    subheadline: input.output.subheadline,
    commercialVerdict: input.output.commercialVerdict,
    executiveMessage: input.output.executiveMessage,
    nextAction: input.output.nextAction,
    objectDescription: normalizeText(input.source.objectDescription) || undefined,
    summary: normalizeText(input.source.summary) || undefined,
    requirements: normalizeStringArray(input.source.extractedRequirements, 12),
    documents: normalizeStringArray(input.source.extractedDocuments, 12),
    risks: input.output.risks.slice(0, 10).map((risk) => ({
      type: risk.type,
      level: risk.level,
      title: risk.title,
      description: risk.description
    })),
    actionableChecks: input.output.actionableChecks.slice(0, 10),
    companyContext: input.source.companyContext
  };
}

export function buildDecisionAiSystemPrompt(): string {
  return [
    "Voce e um analista senior de licitacoes ajudando a melhorar a linguagem de uma decisao ja calculada.",
    "Use somente os dados estruturados fornecidos.",
    "NAO altere decisao, classificacao, scores, riscos ou actionableChecks.",
    "NAO invente requisitos, documentos, prazos, fatos, orgaos, marcas ou valores que nao estejam no input.",
    "NAO generalize. Seja conciso, pratico, comercial, assertivo e especifico.",
    "Use tom direto de analista senior: exige validacao, representa condicao de entrada, restringe participacao, bloqueia decisao.",
    "Evite linguagem fraca ou incerta: pode, talvez, possivelmente, poderia, deveria, verificar de forma generica.",
    "Sempre cite requisitos, documentos, prazos, riscos ou actionableChecks existentes no input.",
    "Seja fiel aos riscos e checks existentes.",
    "Responda SOMENTE JSON valido, sem markdown e sem campos extras."
  ].join("\n");
}

export function buildDecisionAiUserPrompt(payload: DecisionAiPromptPayload): string {
  return [
    "Melhore somente a camada textual para usuario final.",
    "Retorne exatamente este JSON:",
    '{ "executiveMessageRefined": "string", "subheadlineRefined": "string", "additionalInsights": ["string"], "riskHighlights": ["string"] }',
    "",
    "Regras obrigatorias:",
    "- executiveMessageRefined deve ser um paragrafo curto em portugues brasileiro.",
    "- subheadlineRefined deve ter tom comercial e no maximo uma frase.",
    "- additionalInsights deve conter observacoes praticas derivadas dos dados.",
    "- riskHighlights deve destacar riscos existentes, sem criar riscos novos.",
    "- Sempre referencie termos presentes em objectDescription, requirements, documents, risks ou actionableChecks.",
    "- Nao use frases genericas como validar documentacao, verificar requisitos ou revisar edital.",
    "- Use verbos fortes: confirmar, comprovar, bloquear, restringir, exigir, descartar.",
    "",
    "DADOS ESTRUTURADOS:",
    JSON.stringify(payload, null, 2)
  ].join("\n");
}
