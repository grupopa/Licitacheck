import {
  DecisionFinal,
  OpportunityClassification,
  ReviewFlagType,
  RiskLevel,
  RiskType
} from "@/src/modules/decision-engine/domain/decision.enums";
import type {
  DecisionEngineInput,
  DecisionEngineOutput,
  DecisionRisk,
  ReviewFlag
} from "@/src/modules/decision-engine/domain/decision.types";
import {
  normalizeComparableText,
  normalizeStringArray,
  normalizeText
} from "@/src/modules/decision-engine/utils/normalize";

export type DecisionHumanLayer = {
  headline: string;
  subheadline: string;
  commercialVerdict: string;
  executiveMessage: string;
  nextAction: string;
  actionableChecks: string[];
};

const BAD_ACTION_CHECKS = new Set([
  "validate documentation",
  "check requirements",
  "review technical aspects",
  "validar documentação",
  "validar documentacao",
  "checar requisitos",
  "verificar requisitos",
  "revisar edital",
  "revisar aspectos técnicos",
  "revisar aspectos tecnicos"
]);

function compactCheck(value: string, maxLength = 150) {
  const normalized = normalizeText(value);
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function isSpecificActionCheck(value: string) {
  const normalized = normalizeText(value);
  const comparable = normalizeComparableText(normalized);

  if (!normalized || normalized.length < 18) {
    return false;
  }

  if (BAD_ACTION_CHECKS.has(normalized.toLowerCase()) || BAD_ACTION_CHECKS.has(comparable)) {
    return false;
  }

  return /\b(atestado|certid|certific|fabricante|marca|modelo|prazo|entrega|margem|preco|preco|garantia|suporte|capacidade|equivalencia|documento|contrato|declaracao|risco|requisito|objeto|tecnica|tecnico)\b/i.test(
    comparable
  );
}

function firstSpecificCheck(actionableChecks: string[]) {
  return actionableChecks.find(isSpecificActionCheck);
}

function addCheck(checks: string[], value: string) {
  const check = compactCheck(value);
  if (!isSpecificActionCheck(check)) return;

  const comparable = normalizeComparableText(check);
  if (checks.some((item) => normalizeComparableText(item) === comparable)) return;

  checks.push(check);
}

function requirementToCheck(requirement: string) {
  const clean = compactCheck(requirement, 110);
  const comparable = normalizeComparableText(clean);

  if (/atestado|capacidade tecnica|capacidade tecnica|cat\b/.test(comparable)) {
    return `Confirmar atendimento do atestado técnico exigido: ${clean}`;
  }

  if (/fabricante|autorizacao|autorizacao|carta/.test(comparable)) {
    return `Confirmar carta ou autorização de fabricante exigida: ${clean}`;
  }

  if (/certific|iso|inmetro|anatel|registro/.test(comparable)) {
    return `Conferir certificação obrigatória mencionada no edital: ${clean}`;
  }

  if (/prazo|entrega|dias|sessao|proposta/.test(comparable)) {
    return `Confirmar cumprimento do prazo operacional indicado no edital: ${clean}`;
  }

  if (/marca|modelo|equivalent|equivalente|exclusiv|especificacao/.test(comparable)) {
    return `Confirmar compatibilidade de marca, modelo ou especificação: ${clean}`;
  }

  if (/garantia|suporte|assistencia/.test(comparable)) {
    return `Validar garantia ou suporte exigido: ${clean}`;
  }

  return `Confirmar atendimento do requisito específico: ${clean}`;
}

function riskToCheck(risk: DecisionRisk | string) {
  const title = typeof risk === "string" ? risk : risk.title;
  const description = typeof risk === "string" ? risk : risk.description;
  const source = compactCheck(title || description, 110);
  const comparable = normalizeComparableText(`${title} ${description}`);

  if (/prazo|entrega|dias|sessao|proposta/.test(comparable)) {
    return `Confirmar impacto operacional do prazo identificado: ${source}`;
  }

  if (/marca|modelo|direcion|exclusiv|equivalent|equivalente/.test(comparable)) {
    return `Validar risco de direcionamento técnico: ${source}`;
  }

  if (/atestado|capacidade|certific|tecnic/.test(comparable)) {
    return `Confirmar evidência técnica para o risco: ${source}`;
  }

  if (/document|certid|habilita|declaracao/.test(comparable)) {
    return `Confirmar documento obrigatório associado ao risco: ${source}`;
  }

  if (/preco|margem|financeir|frete|valor/.test(comparable)) {
    return `Simular impacto financeiro do risco: ${source}`;
  }

  return `Definir mitigação prática para o risco: ${source}`;
}

function flagToCheck(flag: ReviewFlag, input?: DecisionEngineInput) {
  const requirements = normalizeStringArray(input?.extractedRequirements, 12);
  const relatedRequirement =
    requirements.find((requirement) => {
      const comparable = normalizeComparableText(requirement);
      if (flag.type === ReviewFlagType.VALIDAR_MARCA_MODELO) {
        return /marca|modelo|equivalent|equivalente|especificacao/.test(comparable);
      }
      if (flag.type === ReviewFlagType.VALIDAR_PRAZO) {
        return /prazo|entrega|dias|sessao|proposta/.test(comparable);
      }
      if (flag.type === ReviewFlagType.VALIDAR_CAPACIDADE_OPERACIONAL) {
        return /atestado|capacidade|equipe|experiencia|tecnic/.test(comparable);
      }
      if (flag.type === ReviewFlagType.VALIDAR_DOCUMENTO) {
        return /certid|document|declaracao|habilita|contrato/.test(comparable);
      }
      return false;
    }) ?? requirements[0];
  const suffix = relatedRequirement ? `: ${compactCheck(relatedRequirement, 95)}` : "";

  if (flag.type === ReviewFlagType.VALIDAR_DOCUMENTO) {
    return relatedRequirement
      ? `Confirmar documento exigido para o requisito${suffix}`
      : "Listar certidões, declarações e atestados exigidos no edital";
  }

  if (flag.type === ReviewFlagType.VALIDAR_MARCA_MODELO) {
    return `Confirmar equivalência de marca/modelo exigida${suffix}`;
  }

  if (flag.type === ReviewFlagType.VALIDAR_EXIGENCIA_TECNICA) {
    return relatedRequirement
      ? `Validar exigência técnica específica${suffix}`
      : "Identificar especificação técnica obrigatória no edital";
  }

  if (flag.type === ReviewFlagType.VALIDAR_PRAZO) {
    return relatedRequirement
      ? `Confirmar prazo crítico do edital${suffix}`
      : "Confirmar datas de proposta, sessão e entrega no edital";
  }

  if (flag.type === ReviewFlagType.VALIDAR_MARGEM) {
    return "Simular preço, frete, impostos e margem mínima para este item";
  }

  if (flag.type === ReviewFlagType.VALIDAR_CAPACIDADE_OPERACIONAL) {
    return relatedRequirement
      ? `Confirmar capacidade operacional exigida${suffix}`
      : "Comprovar equipe, estoque ou operação necessária para entrega";
  }

  return relatedRequirement
    ? `Validar indício de direcionamento no requisito${suffix}`
    : "Confirmar se há marca, modelo ou fabricante restritivo no edital";
}

function hasFlag(flags: ReviewFlag[], type: ReviewFlagType) {
  return flags.some((flag) => flag.type === type);
}

function hasRisk(risks: DecisionRisk[], type: RiskType) {
  return risks.some((risk) => risk.type === type);
}

function hasHighRisk(risks: DecisionRisk[], type?: RiskType) {
  return risks.some(
    (risk) =>
      (type == null || risk.type === type) &&
      (risk.level === RiskLevel.ALTO || risk.level === RiskLevel.CRITICO)
  );
}

export function mapDecisionHeadline(decision: DecisionFinal): string {
  if (decision === DecisionFinal.PARTICIPAR) return "Participar";
  if (decision === DecisionFinal.PARTICIPAR_COM_RESSALVAS) return "Participar com cautela";
  if (decision === DecisionFinal.NAO_PARTICIPAR) return "Não participar";
  return "Revisar antes de decidir";
}

export function mapCommercialVerdict(output: Pick<DecisionEngineOutput, "classification" | "score" | "risks">): string {
  if (
    output.classification === OpportunityClassification.OPORTUNIDADE_FORTE ||
    (output.score.opportunityScore >= 72 && output.score.riskScore <= 42)
  ) {
    return "Oportunidade favorável";
  }

  if (output.classification === OpportunityClassification.OPORTUNIDADE_COM_RISCO_CONTROLAVEL) {
    return "Oportunidade com risco controlável";
  }

  if (
    output.classification === OpportunityClassification.ALTO_RISCO ||
    output.score.riskScore >= 72 ||
    hasHighRisk(output.risks)
  ) {
    return "Alto risco de insucesso";
  }

  if (
    output.classification === OpportunityClassification.DESCARTAR ||
    output.score.adherenceScore < 35 ||
    output.score.opportunityScore < 40
  ) {
    return "Baixa viabilidade comercial";
  }

  return "Oportunidade limitada";
}

export function buildDecisionSubheadline(output: Pick<DecisionEngineOutput, "decision" | "score" | "risks" | "reviewFlags" | "weaknesses" | "strengths">): string {
  const { score, reviewFlags, risks } = output;
  const mandatoryFlags = reviewFlags.filter((flag) => flag.mandatory).length;

  if (score.adherenceScore >= 72 && score.riskScore <= 42 && score.opportunityScore >= 68) {
    if ((score.commercialScore ?? 0) >= 76) {
      return "Boa aderência ao perfil e cenário comercial favorável";
    }

    return "Boa aderência ao perfil e risco controlado";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_DOCUMENTO)) {
    return mandatoryFlags > 0
      ? "Boa oportunidade condicionada à comprovação documental"
      : "Checklist documental obrigatório pendente de confirmação";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_MARCA_MODELO) || hasRisk(risks, RiskType.DIRECIONAMENTO)) {
    return "Especificação técnica restringe a participação sem validação prévia";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_MARGEM) && score.riskScore >= 50) {
    return "Preço, frete e margem exigem simulação antes da disputa";
  }

  if (score.adherenceScore < 38) {
    return "Objeto fora do perfil comercial da empresa";
  }

  if (score.riskScore >= 70 || hasHighRisk(risks)) {
    return "Risco elevado antes de confirmar a entrada";
  }

  if (score.opportunityScore < 45) {
    return "Baixa atratividade comercial no cenário atual";
  }

  if (mandatoryFlags >= 2) {
    return "Decisão depende de validações obrigatórias";
  }

  if (score.adherenceScore >= 55 && score.riskScore <= 65) {
    return "Oportunidade viável com controles obrigatórios";
  }

  return output.weaknesses[0] ?? output.strengths[0] ?? "Informações ainda insuficientes para uma decisão segura";
}

export function buildNextAction(
  output: Pick<DecisionEngineOutput, "decision" | "score" | "reviewFlags" | "risks">,
  actionableChecks: string[] = []
): string {
  const { reviewFlags, risks } = output;
  const specificCheck = firstSpecificCheck(actionableChecks);

  if (output.decision === DecisionFinal.NAO_PARTICIPAR) {
    return "Descartar oportunidade";
  }

  if (output.decision === DecisionFinal.REVISAR_MANUALMENTE) {
    return specificCheck ?? "Confirmar datas de proposta, sessão e entrega no edital";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_INDICIO_DIRECIONAMENTO) || hasHighRisk(risks, RiskType.DIRECIONAMENTO)) {
    return specificCheck ?? "Confirmar marca, modelo e equivalência técnica exigidos";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_CAPACIDADE_OPERACIONAL) || hasHighRisk(risks, RiskType.TECNICO)) {
    return specificCheck ?? "Confirmar capacidade técnica exigida no edital";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_DOCUMENTO)) {
    return specificCheck ?? "Confirmar documentos técnicos exigidos no edital";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_PRAZO) || hasRisk(risks, RiskType.PRAZO)) {
    return specificCheck ?? "Confirmar prazo de entrega e capacidade operacional";
  }

  if (hasFlag(reviewFlags, ReviewFlagType.VALIDAR_MARGEM) || (output.score.commercialScore ?? 100) < 70) {
    return specificCheck ?? "Simular preço, frete, impostos e margem mínima";
  }

  return specificCheck ?? "Definir estratégia de preço";
}

export function buildExecutiveMessage(
  output: Pick<DecisionEngineOutput, "decision" | "score" | "risks" | "reviewFlags" | "strengths" | "weaknesses" | "commercialVerdict">,
  actionableChecks: string[] = []
): string {
  const { score, reviewFlags, risks } = output;
  const hasDocumentIssue = hasFlag(reviewFlags, ReviewFlagType.VALIDAR_DOCUMENTO);
  const hasTechnicalIssue =
    hasFlag(reviewFlags, ReviewFlagType.VALIDAR_EXIGENCIA_TECNICA) ||
    hasFlag(reviewFlags, ReviewFlagType.VALIDAR_CAPACIDADE_OPERACIONAL) ||
    hasHighRisk(risks, RiskType.TECNICO);
  const hasDirectionalIssue =
    hasFlag(reviewFlags, ReviewFlagType.VALIDAR_INDICIO_DIRECIONAMENTO) ||
    hasHighRisk(risks, RiskType.DIRECIONAMENTO);
  const hasMarginIssue = hasFlag(reviewFlags, ReviewFlagType.VALIDAR_MARGEM);
  const requiredAction = firstSpecificCheck(actionableChecks);
  const actionSentence = requiredAction ? ` Ação obrigatória: ${requiredAction}.` : "";

  if (output.decision === DecisionFinal.PARTICIPAR) {
    const validation = hasTechnicalIssue
      ? "confirmar os requisitos técnicos antes da participação"
      : hasMarginIssue
        ? "simular preço e margem antes do envio"
        : "definir a estratégia de preço";

    return `A oportunidade apresenta boa aderência ao perfil da empresa e risco controlado para a fase atual. É obrigatório ${validation}.${actionSentence}`;
  }

  if (output.decision === DecisionFinal.PARTICIPAR_COM_RESSALVAS) {
    if (hasDocumentIssue) {
      return `O edital é compatível com sua atuação, mas a documentação representa condição de entrada. A participação só deve avançar após confirmação do checklist documental sem pendências relevantes.${actionSentence}`;
    }

    if (hasDirectionalIssue) {
      return `A oportunidade tem potencial, mas a especificação restritiva reduz a competitividade e exige validação antes da proposta. Marca, modelo e equivalência técnica devem ser confirmados antes de comprometer preço e equipe.${actionSentence}`;
    }

    return `A oportunidade é viável com controles obrigatórios. Margem, prazos e capacidade de entrega devem ser confirmados antes da participação para evitar uma disputa com risco acima do planejado.${actionSentence}`;
  }

  if (output.decision === DecisionFinal.NAO_PARTICIPAR) {
    if (score.adherenceScore < 38) {
      return `O objeto está distante do perfil comercial informado e não apresenta vantagem competitiva clara para sua empresa neste cenário. Não mobilize esforço comercial nesta oportunidade.${actionSentence}`;
    }

    if (hasDirectionalIssue || score.riskScore >= 72) {
      return `O risco de insucesso está elevado por restrições técnicas, incertezas relevantes ou baixa capacidade de mitigação. Não participe enquanto esses pontos bloqueadores permanecerem ativos.${actionSentence}`;
    }

    return `A viabilidade comercial é baixa no cenário atual. O esforço de proposta não compensa o risco e a baixa atratividade identificados.${actionSentence}`;
  }

  if (reviewFlags.some((flag) => flag.mandatory)) {
    return `A decisão está bloqueada por validações obrigatórias. Resolva os pontos críticos antes de confirmar participação ou descarte.${actionSentence}`;
  }

  return `A análise exige informações complementares sobre edital, documentação, prazos ou premissas comerciais. Complete os dados críticos antes de decidir.${actionSentence}`;
}

export function buildActionableChecks(output: DecisionEngineOutput, input?: DecisionEngineInput): string[] {
  const checks: string[] = [];
  const requirements = normalizeStringArray(input?.extractedRequirements, 20);
  const documents = normalizeStringArray(input?.extractedDocuments, 20);
  const extractedRisks = normalizeStringArray(input?.extractedRisks, 20);
  const context = input?.companyContext;

  for (const flag of output.reviewFlags) {
    addCheck(checks, flagToCheck(flag, input));
  }

  for (const requirement of requirements.slice(0, 5)) {
    addCheck(checks, requirementToCheck(requirement));
  }

  for (const risk of output.risks.slice(0, 5)) {
    addCheck(checks, riskToCheck(risk));
  }

  for (const risk of extractedRisks.slice(0, 4)) {
    addCheck(checks, riskToCheck(risk));
  }

  if (documents.length === 0) {
    const technicalRequirement = requirements.find((requirement) =>
      /atestado|capacidade|certific|fabricante|marca|modelo|garantia/i.test(normalizeComparableText(requirement))
    );

    if (technicalRequirement) {
      addCheck(
        checks,
        `Localizar documento comprobatório para: ${compactCheck(technicalRequirement, 105)}`
      );
    } else {
      addCheck(checks, "Listar certidões, declarações e atestados exigidos no edital");
    }
  }

  if (context?.capabilities?.length === 0 && requirements.length > 0) {
    addCheck(checks, `Mapear capacidade interna para o requisito: ${compactCheck(requirements[0] ?? "", 105)}`);
  }

  if (!context?.documentsAvailable?.length && documents.length > 0) {
    addCheck(checks, `Confirmar disponibilidade interna do documento: ${compactCheck(documents[0] ?? "", 105)}`);
  }

  if (context?.commercialConstraints?.maxDeliveryDays != null && input?.deadlines?.delivery) {
    addCheck(
      checks,
      `Comparar prazo de entrega do edital com limite interno de ${context.commercialConstraints.maxDeliveryDays} dias`
    );
  }

  if (
    (output.decision === DecisionFinal.PARTICIPAR_COM_RESSALVAS ||
      output.decision === DecisionFinal.REVISAR_MANUALMENTE) &&
    checks.length === 0
  ) {
    const firstRisk = output.risks[0];
    const firstRequirement = requirements[0];

    if (firstRequirement) {
      addCheck(checks, requirementToCheck(firstRequirement));
    } else if (firstRisk) {
      addCheck(checks, riskToCheck(firstRisk));
    } else {
      addCheck(checks, "Confirmar datas de proposta, sessão e entrega no edital");
    }
  }

  return checks.slice(0, 8);
}

export function buildDecisionHumanLayer(output: DecisionEngineOutput, input?: DecisionEngineInput): DecisionHumanLayer {
  const headline = mapDecisionHeadline(output.decision);
  const commercialVerdict = mapCommercialVerdict(output);
  const subheadline = buildDecisionSubheadline(output);
  const actionableChecks = buildActionableChecks(output, input);
  const nextAction = buildNextAction(output, actionableChecks);
  const executiveMessage = buildExecutiveMessage(
    {
      ...output,
      commercialVerdict
    },
    actionableChecks
  );

  return {
    headline,
    subheadline,
    commercialVerdict,
    executiveMessage,
    nextAction,
    actionableChecks
  };
}
