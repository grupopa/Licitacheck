import type {
  ExtractedRequirement,
  OpportunityCompetitionLevel
} from "@prisma/client";

import { extractMeaningfulTokens, normalizeSearchText } from "@/lib/text";
import {
  createOpportunityProviderRegistry
} from "@/server/providers/opportunity-provider-registry";
import type {
  OpportunityItemInput,
  OpportunityProviderRegistry,
  PricingInsightResult
} from "@/server/providers/interfaces/opportunity-providers";

type OpportunityFinding = {
  title: string;
  description: string;
  severity: "attention" | "critical";
  suggestedAction: string;
  legalBasis: string;
};

type OpportunityItemSnapshot = {
  itemLabel: string;
  quantity: number | null;
  unit: string | null;
  confidence: number;
  notes: string[];
};

export type OpportunityAssessmentResult = {
  procurementObject: string;
  procurementContext: string | null;
  competitionLevel: OpportunityCompetitionLevel;
  competitionSummary: string;
  estimatedTotalValueCents: number | null;
  items: OpportunityItemSnapshot[];
  pricingInsights: PricingInsightResult[];
  clarificationPoints: OpportunityFinding[];
  impugnationPoints: OpportunityFinding[];
  strategyActions: string[];
  requiredDocumentHighlights: string[];
  technicalQualificationNote: string | null;
  summary: string;
};

const STOPWORDS = new Set([
  "para",
  "com",
  "sem",
  "dos",
  "das",
  "nos",
  "nas",
  "uma",
  "duas",
  "tres",
  "quatro",
  "cinco",
  "item",
  "lote",
  "objeto",
  "contratacao",
  "aquisicao",
  "prestacao",
  "servico",
  "servicos",
  "fornecimento",
  "empresa",
  "licitante",
  "unidade",
  "unidades"
]);

const QUANTITY_PATTERN =
  /(\d{1,7}(?:[.,]\d{1,2})?)\s*(unidades?|un\b|kits?|licencas?|licenças?|meses?|horas?|postos?|equipamentos?|itens?|servicos?|serviços?|caixas?|resmas?|toners?|usuarios?|usuários?|tablets?|notebooks?|impressoras?)/i;

const ITEM_CONTEXT_SIGNALS = [
  "item",
  "lote",
  "quantidade",
  "descricao",
  "descrição",
  "objeto",
  "aquisição",
  "aquisicao",
  "fornecimento",
  "licenca",
  "licença",
  "servico",
  "serviço"
];

const COMPETITION_WEIGHT: Record<OpportunityCompetitionLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  MANUAL_REVIEW: 2
};

const COMPETITION_LABELS: Record<OpportunityCompetitionLevel, string> = {
  LOW: "Concorrência historicamente controlada",
  MEDIUM: "Concorrência historicamente moderada",
  HIGH: "Concorrência historicamente intensa",
  MANUAL_REVIEW: "Concorrência sem base histórica suficiente"
};

function toNumber(value: string) {
  return Number(value.replace(/\./g, "").replace(",", "."));
}

function normalizeItemLabel(line: string) {
  return line
    .replace(/^\s*(item|lote)\s*\d+[.:/-]?\s*/i, "")
    .replace(/\s+/g, " ")
    .trim();
}

function cleanObjectText(value: string) {
  return value.replace(/\s+/g, " ").trim().slice(0, 320);
}

function truncate(text: string, size = 180) {
  return text.length > size ? `${text.slice(0, size - 1).trim()}…` : text;
}

function buildItemsFromText(text: string) {
  const lines = text
    .replace(/\r/g, "")
    .split(/\n+/)
    .map((line) => line.trim())
    .filter(Boolean);

  const items: OpportunityItemSnapshot[] = [];

  for (const line of lines) {
    const normalized = normalizeSearchText(line);

    if (normalized.length < 18) {
      continue;
    }

    const quantityMatch = normalized.match(QUANTITY_PATTERN);
    const hasItemSignal = ITEM_CONTEXT_SIGNALS.some((signal) => normalized.includes(signal));

    if (!quantityMatch && !hasItemSignal) {
      continue;
    }

    const itemLabel = normalizeItemLabel(line);

    if (itemLabel.length < 12) {
      continue;
    }

    items.push({
      itemLabel: truncate(itemLabel, 140),
      quantity: quantityMatch ? toNumber(quantityMatch[1]) : null,
      unit: quantityMatch?.[2] ?? null,
      confidence: quantityMatch ? 0.82 : 0.56,
      notes: quantityMatch
        ? ["Quantidade e unidade localizadas no texto do edital/termo."]
        : ["Descrição localizada, mas sem quantitativo claro no trecho atual."]
    });
  }

  const uniqueItems = new Map<string, OpportunityItemSnapshot>();

  for (const item of items) {
    const key = normalizeSearchText(item.itemLabel);

    if (!uniqueItems.has(key)) {
      uniqueItems.set(key, item);
    }
  }

  return [...uniqueItems.values()].slice(0, 10);
}

function extractProcurementObject(text: string) {
  const normalized = text.replace(/\r/g, "");
  const objectMatch = normalized.match(
    /(?:objeto|objeto da licitação|objeto da contratacao|objeto da contratação)[:\s-]+([\s\S]{40,320}?)(?:\n{2,}|1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.)/i
  );

  if (objectMatch?.[1]) {
    return cleanObjectText(objectMatch[1]);
  }

  const firstMeaningfulLine = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .find((line) => normalizeSearchText(line).length >= 30);

  return firstMeaningfulLine ? cleanObjectText(firstMeaningfulLine) : "Objeto não estruturado com confiança suficiente.";
}

function extractProcurementContext(text: string) {
  const normalized = text.replace(/\r/g, "");
  const match = normalized.match(
    /(?:execucao|execução|vigencia|vigência|prazo de entrega|local de entrega)[:\s-]+([\s\S]{20,220}?)(?:\n{2,}|1\.|2\.|3\.|4\.|5\.)/i
  );

  return match?.[1] ? cleanObjectText(match[1]) : null;
}

function mapItemsForProvider(items: OpportunityItemSnapshot[]): OpportunityItemInput[] {
  return items.map((item) => ({
    title: item.itemLabel,
    normalizedTitle: normalizeSearchText(item.itemLabel),
    quantity: item.quantity,
    unit: item.unit,
    keywords: extractMeaningfulTokens(item.itemLabel, STOPWORDS)
  }));
}

function buildClarificationPoints(
  text: string,
  items: OpportunityItemSnapshot[],
  requirements: ExtractedRequirement[]
) {
  const normalized = normalizeSearchText(text);
  const findings: OpportunityFinding[] = [];

  if (
    /(marca|fabricante|modelo|part number|referencia)/i.test(text) &&
    !/(equivalente|similar|ou superior)/i.test(text)
  ) {
    findings.push({
      title: "Especificação com possível fechamento de marca ou modelo",
      description:
        "O texto menciona marca, fabricante, modelo ou referência sem sinal claro de equivalência técnica. Vale pedir esclarecimento sobre aceitação de solução equivalente.",
      severity: "attention",
      suggestedAction: "Protocolar pedido de esclarecimento antes do prazo limite, pedindo critério objetivo de equivalência.",
      legalBasis:
        "Avaliar competitividade, isonomia e vedação de restrição indevida à disputa na Lei 14.133/2021."
    });
  }

  if (items.some((item) => item.quantity === null)) {
    findings.push({
      title: "Quantitativo ou unidade incompletos em parte do escopo",
      description:
        "Ao menos um item foi localizado sem quantidade ou unidade confiáveis. Isso pode afetar composição de preço, logística e decisão de participação.",
      severity: "attention",
      suggestedAction:
        "Solicitar esclarecimento do quantitativo, unidade de medida e eventual memória de cálculo do consumo estimado.",
      legalBasis:
        "A clareza do objeto e do quantitativo é relevante para formulação de proposta objetiva e comparável."
    });
  }

  const deliveryDays = normalized.match(
    /(?:entrega|implantacao|instalacao|instalação).{0,40}?ate (\d{1,2}) dias/
  );

  if (deliveryDays && Number(deliveryDays[1]) <= 7) {
    findings.push({
      title: "Prazo operacional curto",
      description:
        `O edital sinaliza prazo de até ${deliveryDays[1]} dias em trecho operacional. A exequibilidade merece confirmação antes da proposta.`,
      severity: "attention",
      suggestedAction:
        "Validar logística, disponibilidade de estoque e possibilidade de pedir esclarecimento sobre cronograma e aceite.",
      legalBasis:
        "A exequibilidade do prazo impacta competitividade e risco de execução contratual."
    });
  }

  if (/(visita tecnica obrigatoria|vistoria obrigatoria|visita obrigatória)/i.test(text)) {
    findings.push({
      title: "Visita técnica obrigatória",
      description:
        "Há indício de visita ou vistoria obrigatória. O requisito precisa ser bem entendido quanto à necessidade, forma de agendamento e efeitos competitivos.",
      severity: "attention",
      suggestedAction:
        "Solicitar esclarecimento sobre justificativa, agenda e possibilidade de declaração substitutiva quando cabível.",
      legalBasis:
        "Requisitos presenciais devem ser proporcionais ao objeto e não podem restringir a disputa sem motivação técnica."
    });
  }

  if (requirements.some((item) => normalizeSearchText(item.title).includes("atestado"))) {
    findings.push({
      title: "Qualificação técnica exige atenção antecipada",
      description:
        "Foi identificado atestado de capacidade técnica ou exigência semelhante. Isso costuma ser ponto sensível na estratégia de participação.",
      severity: "attention",
      suggestedAction:
        "Conferir aderência de atestados, quantitativos, CATs e documentos complementares antes de decidir a entrada no certame.",
      legalBasis:
        "A compatibilidade técnica do acervo costuma definir habilitação e competitividade do participante."
    });
  }

  return findings;
}

function buildImpugnationPoints(text: string) {
  const normalized = normalizeSearchText(text);
  const findings: OpportunityFinding[] = [];

  if (
    /(marca|fabricante|modelo|part number|referencia)/i.test(text) &&
    !/(equivalente|similar|ou superior)/i.test(text)
  ) {
    findings.push({
      title: "Possível restrição indevida de competitividade por marca ou modelo",
      description:
        "A redação aparenta direcionar para marca, modelo ou referência específica sem abertura clara para equivalência. Isso pode merecer análise para impugnação.",
      severity: "critical",
      suggestedAction:
        "Comparar a redação completa e, se a restrição persistir sem motivação técnica suficiente, avaliar pedido de impugnação.",
      legalBasis:
        "Lei 14.133/2021, com foco em competitividade, isonomia e especificação técnica sem direcionamento indevido."
    });
  }

  if (/(visita tecnica obrigatoria|vistoria obrigatoria|visita obrigatória)/i.test(text)) {
    findings.push({
      title: "Obrigatoriedade de visita técnica com potencial restritivo",
      description:
        "Quando a visita é obrigatória sem justificativa técnica robusta, pode haver argumento para questionamento formal.",
      severity: "critical",
      suggestedAction:
        "Avaliar o contexto do objeto e a motivação do requisito antes de decidir por impugnação.",
      legalBasis:
        "Requisitos presenciais devem ser necessários, proporcionais e objetivamente motivados."
    });
  }

  const atestadoPercent = normalized.match(/atestado.{0,80}?(\d{2,3})\s?%/);

  if (atestadoPercent && Number(atestadoPercent[1]) >= 50) {
    findings.push({
      title: "Quantitativo mínimo elevado para atestado técnico",
      description:
        `O texto sugere exigência de aproximadamente ${atestadoPercent[1]}% do objeto em comprovação técnica. Isso pode merecer leitura mais crítica.`,
      severity: "critical",
      suggestedAction:
        "Comparar o quantitativo exigido com a materialidade do objeto e avaliar se cabe esclarecimento ou impugnação.",
      legalBasis:
        "Exigências técnicas devem permanecer proporcionais e ligadas à necessidade real da contratação."
    });
  }

  if (/(amostra).{0,60}(habilitacao|habilitação|classificacao|classificação)/i.test(text)) {
    findings.push({
      title: "Amostra ligada a etapa sensível da disputa",
      description:
        "A amostra apareceu associada a habilitação ou classificação. Isso pode merecer revisão da fase, critério e objetividade do julgamento.",
      severity: "critical",
      suggestedAction:
        "Pedir esclarecimento sobre momento da amostra, critérios de avaliação e possibilidade de subjetividade indevida.",
      legalBasis:
        "Critérios de julgamento e aceitação precisam ser objetivos e previamente definidos."
    });
  }

  return findings;
}

function buildRequiredDocumentHighlights(requirements: ExtractedRequirement[]) {
  return requirements
    .filter((requirement) => requirement.isRequired)
    .map((requirement) => requirement.title)
    .slice(0, 8);
}

function buildTechnicalQualificationNote(requirements: ExtractedRequirement[]) {
  const technicalRequirements = requirements.filter(
    (requirement) =>
      requirement.category === "QUALIFICACAO_TECNICA" ||
      normalizeSearchText(requirement.title).includes("atestado")
  );

  if (technicalRequirements.length === 0) {
    return "Não foram localizados sinais fortes de qualificação técnica além da habilitação padrão. Ainda assim, convém revisar o edital completo antes da decisão comercial.";
  }

  return `A qualificação técnica merece atenção: ${technicalRequirements
    .slice(0, 3)
    .map((requirement) => requirement.title)
    .join("; ")}.`;
}

function summarizeCompetition(insights: PricingInsightResult[]) {
  if (insights.length === 0) {
    return {
      competitionLevel: "MANUAL_REVIEW" as OpportunityCompetitionLevel,
      competitionSummary:
        "A base histórica local não encontrou itens comparáveis com confiança suficiente. Recomenda-se validar o mercado por atas, PNCP e cotações manuais."
    };
  }

  const weighted = insights.reduce((accumulator, insight) => {
    accumulator.total += COMPETITION_WEIGHT[insight.competitionLevel];
    return accumulator;
  }, { total: 0 });

  const averageWeight = weighted.total / insights.length;
  const competitionLevel: OpportunityCompetitionLevel =
    averageWeight >= 2.6
      ? "HIGH"
      : averageWeight >= 1.6
        ? "MEDIUM"
        : averageWeight >= 1
          ? "LOW"
          : "MANUAL_REVIEW";

  const highestBidders = insights
    .map((insight) => insight.averageBidders ?? 0)
    .sort((left, right) => right - left)[0];
  const explainableInsights = insights
    .filter((insight) => insight.competitionLevel !== "MANUAL_REVIEW")
    .slice(0, 2)
    .map((insight) => insight.familyLabel);

  return {
    competitionLevel,
    competitionSummary:
      competitionLevel === "HIGH"
        ? `${COMPETITION_LABELS[competitionLevel]}. A leitura histórica local indica pressão maior em preço e conformidade, com até ${highestBidders} participantes médios em famílias como ${explainableInsights.join(" e ")}.`
        : competitionLevel === "MEDIUM"
          ? `${COMPETITION_LABELS[competitionLevel]}. Há espaço para diferenciação técnica, mas o histórico local ainda aponta disputa consistente em famílias próximas.`
          : competitionLevel === "LOW"
            ? `${COMPETITION_LABELS[competitionLevel]}. O histórico local sugere menos competidores qualificados ou escopo mais especializado.`
            : "Sem base histórica suficiente para estimar a intensidade concorrencial com segurança."
  };
}

function buildStrategyActions(input: {
  competitionLevel: OpportunityCompetitionLevel;
  clarificationPoints: OpportunityFinding[];
  impugnationPoints: OpportunityFinding[];
  requirements: ExtractedRequirement[];
  pricingInsights: PricingInsightResult[];
}) {
  const actions = new Set<string>();

  actions.add(
    "Mapear o cronograma da disputa, prazo de esclarecimento e data limite para preparar documentos e eventuais questionamentos com antecedência."
  );

  if (input.competitionLevel === "HIGH") {
    actions.add(
      "Estruturar composição de preço cedo e validar margem mínima aceitável, porque o histórico local sugere ambiente competitivo forte."
    );
  } else {
    actions.add(
      "Explorar diferenciação técnica e operacional na proposta, destacando aderência objetiva ao termo de referência."
    );
  }

  if (input.requirements.some((requirement) => requirement.category === "QUALIFICACAO_TECNICA")) {
    actions.add(
      "Separar atestados, CATs e comprovações técnicas desde já para confirmar elegibilidade antes de investir na proposta."
    );
  }

  if (input.pricingInsights.some((insight) => insight.averageUnitPriceCents)) {
    actions.add(
      "Usar a faixa histórica local apenas como referência inicial e confrontá-la com cotações atuais, logística e exigências específicas do edital."
    );
  }

  if (input.clarificationPoints.length > 0) {
    actions.add(
      "Priorizar pedidos de esclarecimento sobre quantitativos, prazo, equivalência técnica e critérios subjetivos ainda nesta fase."
    );
  }

  if (input.impugnationPoints.length > 0) {
    actions.add(
      "Avaliar internamente, com apoio jurídico ou comercial, se há conveniência em impugnar cláusulas potencialmente restritivas antes do prazo fatal."
    );
  }

  return [...actions].slice(0, 6);
}

export class OpportunityAssessmentService {
  private providers: OpportunityProviderRegistry;

  constructor(
    providers: OpportunityProviderRegistry = createOpportunityProviderRegistry()
  ) {
    this.providers = providers;
  }

  async assess(input: {
    editalText: string;
    termText: string;
    requirements: ExtractedRequirement[];
  }): Promise<OpportunityAssessmentResult> {
    const combinedText = [input.editalText, input.termText].filter(Boolean).join("\n");
    const procurementObject = extractProcurementObject(combinedText);
    const procurementContext = extractProcurementContext(combinedText);
    const items = buildItemsFromText([input.termText, input.editalText].filter(Boolean).join("\n"));
    const providerItems = mapItemsForProvider(
      items.length > 0
        ? items
        : [
            {
              itemLabel: procurementObject,
              quantity: null,
              unit: null,
              confidence: 0.4,
              notes: ["Objeto consolidado utilizado como fallback para leitura de mercado."]
            }
          ]
    );
    const pricingInsights = await this.providers.opportunityIntelligenceProvider.lookupMarketData({
      procurementObject,
      items: providerItems
    });
    const clarificationPoints = buildClarificationPoints(combinedText, items, input.requirements);
    const impugnationPoints = buildImpugnationPoints(combinedText);
    const competition = summarizeCompetition(pricingInsights);
    const requiredDocumentHighlights = buildRequiredDocumentHighlights(input.requirements);
    const technicalQualificationNote = buildTechnicalQualificationNote(input.requirements);
    const estimatedTotalValueCents = pricingInsights.reduce<number | null>((total, insight) => {
      if (insight.estimatedTotalPriceCents == null) {
        return total;
      }

      return (total ?? 0) + insight.estimatedTotalPriceCents;
    }, 0);
    const strategyActions = buildStrategyActions({
      competitionLevel: competition.competitionLevel,
      clarificationPoints,
      impugnationPoints,
      requirements: input.requirements,
      pricingInsights
    });

    const summary = [
      `Objeto lido como: ${procurementObject}.`,
      `${competition.competitionSummary}`,
      clarificationPoints.length > 0
        ? `${clarificationPoints.length} ponto(s) merecem pedido de esclarecimento.`
        : "Não surgiram pontos fortes de esclarecimento além da leitura operacional padrão.",
      impugnationPoints.length > 0
        ? `${impugnationPoints.length} ponto(s) podem merecer avaliação de impugnação com leitura jurídica complementar.`
        : "Não surgiram pontos críticos claros de impugnação automática no texto atual.",
      requiredDocumentHighlights.length > 0
        ? `A habilitação exige, entre outros itens: ${requiredDocumentHighlights.slice(0, 4).join(", ")}.`
        : "A habilitação ainda depende de revisão manual do texto extraído."
    ].join(" ");

    return {
      procurementObject,
      procurementContext,
      competitionLevel: competition.competitionLevel,
      competitionSummary: competition.competitionSummary,
      estimatedTotalValueCents: estimatedTotalValueCents && estimatedTotalValueCents > 0
        ? estimatedTotalValueCents
        : null,
      items,
      pricingInsights,
      clarificationPoints,
      impugnationPoints,
      strategyActions,
      requiredDocumentHighlights,
      technicalQualificationNote,
      summary
    };
  }
}

export const opportunityAssessmentService = new OpportunityAssessmentService();
