import type {
  ExtractedRequirement,
  OpportunityCompetitionLevel
} from "@prisma/client";

import { normalizeSearchText } from "@/lib/text";

export type OpportunitySignalFinding = {
  title: string;
  description: string;
  severity: "attention" | "critical";
  suggestedAction: string;
  legalBasis: string;
};

export type OpportunitySignalItem = {
  itemLabel: string;
  itemDescription: string;
  quantity: number | null;
  unit: string | null;
  confidence: number;
};

export type OpportunityObjectDiagnostics = {
  readabilityLevel: "LOW" | "MEDIUM" | "HIGH";
  clarityScore: number;
  summary: string;
  strengths: string[];
  risks: string[];
  recommendedActions: string[];
};

export type OpportunitySectionAnalysis = {
  section: string;
  confidence: number;
  summary: string;
  evidence: string[];
};

const OBJECT_ACTION_PATTERNS = [
  /\baquisicao\b/i,
  /\bcontratacao\b/i,
  /\bfornecimento\b/i,
  /\bprestacao\b/i,
  /\blocacao\b/i,
  /\bregistro de precos\b/i,
  /\bcredenciamento\b/i
] as const;

const OBJECT_CONTEXT_PATTERNS = [
  /\binstalacao\b/i,
  /\bimplantacao\b/i,
  /\bentrega\b/i,
  /\bsuporte\b/i,
  /\bmanutencao\b/i,
  /\btreinamento\b/i,
  /\blicenca\b/i,
  /\bhospedagem\b/i,
  /\boperacao\b/i
] as const;

const OBJECT_GENERIC_PATTERNS = [
  /\bconforme demanda\b/i,
  /\bsob demanda\b/i,
  /\bnecessidades? da administracao\b/i,
  /\bitens? diversos\b/i,
  /\bmateriais? diversos\b/i,
  /\bservicos? em geral\b/i,
  /\bsolucao integrada\b/i,
  /\bapoio operacional\b/i,
  /\bobjeto amplo\b/i
] as const;

const OBJECT_OPEN_SCOPE_PATTERNS = [
  /\bbem como\b/i,
  /\be outros\b/i,
  /\be demais\b/i,
  /\bincluindo\b/i,
  /\bentre outros\b/i
] as const;

const DEADLINE_CONTEXT_PATTERNS = [
  /\bsessao publica\b/i,
  /\bdata de abertura\b/i,
  /\binicio da disputa\b/i,
  /\brecebimento das propostas\b/i,
  /\bprazo de entrega\b/i,
  /\bprazo de execucao\b/i,
  /\bvigencia\b/i,
  /\bamostra\b/i,
  /\bvistoria\b/i,
  /\benvio de anexos?\b/i
] as const;

const categoryLabels: Record<ExtractedRequirement["category"], string> = {
  HABILITACAO_JURIDICA: "habilitacao juridica",
  REGULARIDADE_FISCAL_TRABALHISTA: "regularidade fiscal",
  QUALIFICACAO_ECONOMICO_FINANCEIRA: "qualificacao economico-financeira",
  QUALIFICACAO_TECNICA: "qualificacao tecnica",
  DECLARACOES: "declaracoes",
  OUTROS: "outros requisitos"
};

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function compactSpaces(value: string | null | undefined) {
  return (value ?? "").replace(/\s+/g, " ").trim();
}

function limitText(value: string, maxLength: number) {
  const normalized = compactSpaces(value);
  return normalized.length > maxLength
    ? `${normalized.slice(0, maxLength - 3).trim()}...`
    : normalized;
}

function dedupeStrings(values: string[], maxItems = 6, maxLength = 220) {
  const seen = new Set<string>();
  const output: string[] = [];

  for (const value of values) {
    const trimmed = limitText(value, maxLength);
    const fingerprint = normalizeSearchText(trimmed).slice(0, 140);

    if (!trimmed || !fingerprint || seen.has(fingerprint)) {
      continue;
    }

    seen.add(fingerprint);
    output.push(trimmed);

    if (output.length >= maxItems) {
      break;
    }
  }

  return output;
}

function countPatternHits(value: string, patterns: readonly RegExp[]) {
  return patterns.reduce((total, pattern) => total + (pattern.test(value) ? 1 : 0), 0);
}

function extractDeadlineHighlights(text: string) {
  const lines = text
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => compactSpaces(line))
    .filter((line) => line.length >= 12);

  return dedupeStrings(
    lines.filter((line) => DEADLINE_CONTEXT_PATTERNS.some((pattern) => pattern.test(line))),
    4,
    180
  );
}

function buildObjectSummary(input: {
  readabilityLevel: OpportunityObjectDiagnostics["readabilityLevel"];
  clarityScore: number;
  strengths: string[];
  risks: string[];
}) {
  const lead =
    input.readabilityLevel === "HIGH"
      ? "Objeto com boa legibilidade comercial."
      : input.readabilityLevel === "MEDIUM"
        ? "Objeto com legibilidade comercial intermediaria."
        : "Objeto com baixa legibilidade comercial.";

  const details = dedupeStrings(
    [...input.strengths.slice(0, 2), ...input.risks.slice(0, 2)],
    2,
    180
  );

  const scoreLabel = `Score de clareza ${input.clarityScore}/100.`;
  return [lead, scoreLabel, ...details].join(" ").trim();
}

export function analyzeProcurementObject(input: {
  procurementObject: string;
  combinedText?: string;
  items?: OpportunitySignalItem[];
}): OpportunityObjectDiagnostics {
  const procurementObject = compactSpaces(input.procurementObject);
  const combinedText = compactSpaces(input.combinedText);
  const normalizedObject = normalizeSearchText(procurementObject);
  const wordCount = normalizedObject ? normalizedObject.split(" ").filter(Boolean).length : 0;
  const actionHits = countPatternHits(procurementObject, OBJECT_ACTION_PATTERNS);
  const contextHits = countPatternHits(procurementObject, OBJECT_CONTEXT_PATTERNS);
  const genericHits = countPatternHits(procurementObject, OBJECT_GENERIC_PATTERNS);
  const openScopeHits = countPatternHits(procurementObject, OBJECT_OPEN_SCOPE_PATTERNS);
  const items = input.items ?? [];
  const quantifiedItems = items.filter((item) => item.quantity != null);
  const hasQuantitySignal =
    /\b\d{1,4}\b/.test(procurementObject) ||
    quantifiedItems.length > 0 ||
    /\bquantidade\b/i.test(combinedText);

  let clarityScore = 58;
  const strengths: string[] = [];
  const risks: string[] = [];
  const recommendedActions: string[] = [];

  if (procurementObject.length >= 48 && procurementObject.length <= 210) {
    clarityScore += 12;
    strengths.push("Tamanho do objeto adequado para leitura inicial do escopo.");
  } else if (procurementObject.length < 38 || wordCount < 7) {
    clarityScore -= 18;
    risks.push("Texto curto demais para delimitar o entregavel com seguranca.");
    recommendedActions.push(
      "Detalhar o escopo minimo, o entregavel principal e a familia de itens antes da proposta."
    );
  } else if (procurementObject.length > 260) {
    clarityScore -= 10;
    risks.push("Objeto muito extenso e com excesso de informacao para servir como ancora comercial.");
    recommendedActions.push(
      "Resumir internamente o objeto em um enunciado curto para busca de mercado e precificacao."
    );
  }

  if (actionHits > 0) {
    clarityScore += 10;
    strengths.push("Verbo de contratacao identificado no objeto consolidado.");
  } else {
    clarityScore -= 14;
    risks.push("Objeto sem verbo claro de contratacao, aquisicao ou fornecimento.");
    recommendedActions.push(
      "Confirmar se o edital trata de aquisicao, contratacao, registro de precos ou locacao."
    );
  }

  if (contextHits > 0) {
    clarityScore += 5;
    strengths.push("Contexto operacional aparece com entrega, instalacao, suporte ou manutencao.");
  }

  if (hasQuantitySignal) {
    clarityScore += 6;
    strengths.push("Ha sinal de quantitativos, itens ou unidade de fornecimento.");
  } else {
    clarityScore -= 6;
    risks.push("Quantitativos e unidades ainda não aparecem de forma clara no objeto.");
    recommendedActions.push(
      "Confirmar quantitativos, unidades de medida e composicao dos itens antes de precificar."
    );
  }

  if (genericHits > 0) {
    clarityScore -= Math.min(18, genericHits * 8);
    risks.push(
      "Objeto usa expressoes abertas ou genericas, o que reduz a precisao para busca e proposta."
    );
    recommendedActions.push(
      "Pedir esclarecimento para delimitar entregaveis, volume estimado e criterio objetivo de aceite."
    );
  }

  if (genericHits >= 2) {
    clarityScore -= 8;
    risks.push("Escopo permanece amplo demais para precificacao imediata sem memoria interna adicional.");
  }

  if (openScopeHits > 0 || (procurementObject.match(/,/g)?.length ?? 0) >= 3) {
    clarityScore -= 8;
    risks.push("Objeto concentra multiplas frentes no mesmo enunciado e aumenta a ambiguidade.");
    recommendedActions.push(
      "Separar fornecimento, implantacao e suporte em memoria interna de leitura e precificacao."
    );
  }

  if (items.length >= 2) {
    clarityScore += 4;
    strengths.push("A leitura estruturou mais de um item relevante para apoiar a decisao.");
  } else if (items.length === 0) {
    clarityScore -= 4;
    risks.push("Nao ha itens estruturados suficientes para confirmar o escopo comercial do objeto.");
  }

  const readabilityLevel =
    clarityScore >= 76 ? "HIGH" : clarityScore >= 52 ? "MEDIUM" : "LOW";

  if (readabilityLevel === "HIGH") {
    recommendedActions.push(
      "Usar o objeto consolidado como ancora principal de busca em atas, homologacoes e cotacoes similares."
    );
  }

  const normalizedScore = clamp(Math.round(clarityScore), 18, 96);

  return {
    readabilityLevel,
    clarityScore: normalizedScore,
    summary: buildObjectSummary({
      readabilityLevel,
      clarityScore: normalizedScore,
      strengths,
      risks
    }),
    strengths: dedupeStrings(strengths, 4, 180),
    risks: dedupeStrings(risks, 4, 180),
    recommendedActions: dedupeStrings(recommendedActions, 4, 180)
  };
}

export function buildOpportunitySectionAnalyses(input: {
  combinedText: string;
  procurementObject: string;
  procurementContext?: string | null;
  objectDiagnostics: OpportunityObjectDiagnostics;
  items: OpportunitySignalItem[];
  requirements: Pick<ExtractedRequirement, "title" | "category">[];
  clarificationPoints: OpportunitySignalFinding[];
  impugnationPoints: OpportunitySignalFinding[];
  competitionLevel: OpportunityCompetitionLevel;
  competitionSummary: string;
  pricingInsightsCount: number;
}): OpportunitySectionAnalysis[] {
  const analyses: OpportunitySectionAnalysis[] = [];
  const deadlines = extractDeadlineHighlights(input.combinedText);
  const missingQuantities = input.items.filter((item) => item.quantity == null).length;
  const categoryCounts = input.requirements.reduce<Record<string, number>>((accumulator, requirement) => {
    const label = categoryLabels[requirement.category];
    accumulator[label] = (accumulator[label] ?? 0) + 1;
    return accumulator;
  }, {});

  analyses.push({
    section: "Objeto",
    confidence: clamp(0.56 + input.objectDiagnostics.clarityScore / 200, 0.56, 0.94),
    summary: input.objectDiagnostics.summary,
    evidence: dedupeStrings(
      [
        input.procurementObject,
        ...input.objectDiagnostics.strengths,
        ...input.objectDiagnostics.risks
      ],
      4,
      180
    )
  });

  if (input.items.length > 0) {
    analyses.push({
      section: "Itens e quantitativos",
      confidence:
        missingQuantities === 0
          ? 0.88
          : missingQuantities < input.items.length
            ? 0.74
            : 0.62,
      summary:
        missingQuantities === 0
          ? `${input.items.length} item(ns) estruturados com quantitativos legiveis para apoio de precificacao.`
          : `${input.items.length} item(ns) estruturados, mas ${missingQuantities} ainda dependem de ajuste de quantidade ou unidade.`,
      evidence: dedupeStrings(
        input.items.map((item) =>
          item.quantity != null
            ? `${item.itemLabel}: ${item.itemDescription} (${item.quantity} ${item.unit ?? "unidade(s)"})`
            : `${item.itemLabel}: ${item.itemDescription}`
        ),
        4,
        180
      )
    });
  }

  if (input.requirements.length > 0) {
    const dominantCategories = Object.entries(categoryCounts)
      .sort((left, right) => right[1] - left[1])
      .slice(0, 3)
      .map(([label, count]) => `${label} (${count})`);

    analyses.push({
      section: "Habilitacao",
      confidence: input.requirements.length >= 4 ? 0.84 : 0.7,
      summary: `Foram mapeados ${input.requirements.length} requisito(s), com peso maior em ${dominantCategories.join(", ")}.`,
      evidence: dedupeStrings(input.requirements.map((requirement) => requirement.title), 4, 180)
    });
  }

  if (deadlines.length > 0 || compactSpaces(input.procurementContext)) {
    analyses.push({
      section: "Prazos e execucao",
      confidence: deadlines.length > 0 ? 0.82 : 0.66,
      summary: deadlines.length > 0
        ? `O edital apresenta sinais operacionais sobre sessao, entrega ou vigencia que impactam mobilizacao e cronograma.`
        : "Ha contexto operacional identificado, mas os prazos exigem validacao manual complementar.",
      evidence: dedupeStrings(
        [...deadlines, compactSpaces(input.procurementContext)],
        4,
        180
      )
    });
  }

  if (input.clarificationPoints.length > 0 || input.impugnationPoints.length > 0) {
    analyses.push({
      section: "Riscos juridicos e operacionais",
      confidence:
        input.impugnationPoints.length > 0
          ? 0.86
          : input.clarificationPoints.length > 0
            ? 0.74
            : 0.6,
      summary:
        input.impugnationPoints.length > 0
          ? `${input.impugnationPoints.length} ponto(s) podem exigir avaliacao juridica ou impugnacao, alem de ${input.clarificationPoints.length} pedido(s) de esclarecimento.`
          : `${input.clarificationPoints.length} ponto(s) merecem esclarecimento antes de travar proposta e cronograma.`,
      evidence: dedupeStrings(
        [
          ...input.impugnationPoints.map((finding) => finding.title),
          ...input.clarificationPoints.map((finding) => finding.title)
        ],
        4,
        180
      )
    });
  }

  if (input.competitionSummary || input.pricingInsightsCount > 0) {
    analyses.push({
      section: "Mercado e concorrencia",
      confidence: input.pricingInsightsCount > 0 ? 0.84 : 0.64,
      summary:
        input.pricingInsightsCount > 0
          ? `Foram consolidados ${input.pricingInsightsCount} insight(s) de mercado com leitura de concorrencia em nivel ${input.competitionLevel.toLowerCase()}.`
          : "A leitura de mercado ainda e preliminar e depende de referencias adicionais.",
      evidence: dedupeStrings([input.competitionSummary], 3, 180)
    });
  }

  return analyses.slice(0, 6);
}

function inferSectionStatus(confidence: number, summary: string): "OK" | "ATENCAO" | "RISCO" | "INSUFICIENTE" {
  const lower = summary.toLowerCase();
  if (lower.includes("não localizado") || lower.includes("nao localizado") || lower.includes("depende de") || lower.includes("preliminar")) return "INSUFICIENTE";
  if (confidence < 0.6) return "INSUFICIENTE";
  if (lower.includes("risco") || lower.includes("impeditivo") || lower.includes("crítico") || lower.includes("critico") || lower.includes("exigencia") || lower.includes("alerta")) return "RISCO";
  if (lower.includes("atencao") || lower.includes("cautela") || lower.includes("validar") || lower.includes("conferir") || lower.includes("pendente") || confidence < 0.75) return "ATENCAO";
  return "OK";
}

const TEN_SECTION_MAP: Array<{ title: string; sourceKeys: string[] }> = [
  { title: "Decisão executiva", sourceKeys: ["Objeto"] },
  { title: "Resumo do objeto", sourceKeys: ["Objeto"] },
  { title: "Itens relevantes", sourceKeys: ["Itens e quantitativos"] },
  { title: "Fit comercial", sourceKeys: ["Mercado e concorrencia"] },
  { title: "Riscos de habilitação", sourceKeys: ["Habilitacao"] },
  { title: "Riscos técnicos", sourceKeys: ["Riscos juridicos e operacionais"] },
  { title: "Riscos logísticos", sourceKeys: ["Prazos e execucao"] },
  { title: "Riscos de preço/margem", sourceKeys: ["Mercado e concorrencia"] },
  { title: "Pontos de atenção no edital", sourceKeys: ["Riscos juridicos e operacionais"] },
  { title: "Próxima ação recomendada", sourceKeys: ["Prazos e execucao"] },
];

export function enrichToTenSections(analyses: OpportunitySectionAnalysis[]): Array<{
  section: string;
  status: "OK" | "ATENCAO" | "RISCO" | "INSUFICIENTE";
  confidence: number;
  summary: string;
  evidence: string[];
}> {
  const result: Array<{
    section: string;
    status: "OK" | "ATENCAO" | "RISCO" | "INSUFICIENTE";
    confidence: number;
    summary: string;
    evidence: string[];
  }> = [];

  for (const tmpl of TEN_SECTION_MAP) {
    const source = analyses.find((a) => tmpl.sourceKeys.includes(a.section));
    if (source) {
      result.push({
        section: tmpl.title,
        status: inferSectionStatus(source.confidence, source.summary),
        confidence: source.confidence,
        summary: source.summary,
        evidence: source.evidence,
      });
    }
  }

  if (result.length === 0) {
    result.push({
      section: "Decisão executiva",
      status: "INSUFICIENTE",
      confidence: 0.3,
      summary: "Informação não localizada nas fontes analisadas.",
      evidence: ["Sem dados suficientes para análise estruturada."],
    });
  }

  return result;
}
