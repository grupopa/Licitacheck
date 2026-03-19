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

type OpportunityAssessmentResult = {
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

type ItemBlock = {
  header: string | null;
  lines: string[];
};

type QuantityData = {
  quantity: number;
  unit: string | null;
  note: string;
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
  "grupo",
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
  "unidades",
  "estimada",
  "estimado"
]);

const ITEM_CONTEXT_SIGNALS = [
  "item",
  "lote",
  "grupo",
  "quantidade",
  "descricao",
  "objeto",
  "aquisição",
  "aquisicao",
  "fornecimento",
  "licenca",
  "licença",
  "servico",
  "serviço",
  "registro de preços",
  "registro de precos"
];

const ITEM_HEADER_PATTERN =
  /^(?<type>item|lote|grupo)\s*(?:n[.ºo]\s*)?(?<code>\d{1,4}[a-z]?)\s*[:.\-–)]?\s*(?<rest>.*)$/i;

const SECTION_BREAK_PATTERN =
  /^(?:anexo|apendice|apêndice|observacao|observação|justificativa|criterio|critério|classificacao|classificação|habilitacao|habilitação|sanções|sancoes)\b/i;

const QUANTITY_PATTERNS: RegExp[] = [
  /(?:quantidade(?:\s+estimada)?|qtd(?:e)?\.?|quant\.)\s*[:=-]?\s*(\d{1,9}(?:[.,]\d{1,2})?)\s*([a-zçãéíóú/.-]{1,24})?/i,
  /(?:total|consumo)\s*(?:estimado)?\s*[:=-]?\s*(\d{1,9}(?:[.,]\d{1,2})?)\s*([a-zçãéíóú/.-]{1,24})?/i,
  /(\d{1,9}(?:[.,]\d{1,2})?)\s*(unidades?|un\.?|kits?|licencas?|licenças?|meses?|horas?|postos?|equipamentos?|itens?|servicos?|serviços?|caixas?|resmas?|toners?|usuarios?|usuários?|tablets?|notebooks?|impressoras?|metros?|metros quadrados|m2|m²|lotes?)/i
];

const COMPETITION_WEIGHT: Record<OpportunityCompetitionLevel, number> = {
  LOW: 1,
  MEDIUM: 2,
  HIGH: 3,
  MANUAL_REVIEW: 2
};

const COMPETITION_LABELS: Record<OpportunityCompetitionLevel, string> = {
  LOW: "competitividade historicamente mais controlada",
  MEDIUM: "competitividade historicamente moderada",
  HIGH: "competitividade historicamente intensa",
  MANUAL_REVIEW: "base histórica insuficiente"
};

function compactSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function truncate(text: string, size = 180) {
  return text.length > size ? `${text.slice(0, size - 3).trim()}...` : text;
}

function toNumber(value: string) {
  return Number(value.replace(/\./g, "").replace(",", "."));
}

function looksLikeSectionBreak(line: string) {
  const normalized = normalizeSearchText(line);

  if (!normalized) {
    return true;
  }

  if (SECTION_BREAK_PATTERN.test(line)) {
    return true;
  }

  if (/^\d+(?:\.\d+){1,3}\s+/.test(normalized)) {
    return true;
  }

  return line === line.toUpperCase() && normalized.split(" ").length <= 8;
}

function cleanObjectText(value: string) {
  return compactSpaces(value).slice(0, 360);
}

function extractQuantityData(text: string): QuantityData | null {
  for (const pattern of QUANTITY_PATTERNS) {
    const match = text.match(pattern);

    if (!match?.[1]) {
      continue;
    }

    const quantity = toNumber(match[1]);

    if (!Number.isFinite(quantity) || quantity <= 0) {
      continue;
    }

    const unit = compactSpaces(match[2] ?? "").toLowerCase() || null;
    const normalized = normalizeSearchText(match[0]);
    const note = normalized.includes("quantidade")
      ? "Quantidade localizada em cláusula nominal do edital/termo."
      : "Quantidade localizada em linha de item ou lote.";

    return {
      quantity,
      unit,
      note
    };
  }

  return null;
}

function sanitizeItemLabel(text: string) {
  return compactSpaces(
    text
      .replace(ITEM_HEADER_PATTERN, "$<rest>")
      .replace(/(?:quantidade(?:\s+estimada)?|qtd(?:e)?\.?|quant\.)\s*[:=-]?.*$/i, "")
      .replace(/(?:total|consumo)\s*(?:estimado)?\s*[:=-]?.*$/i, "")
      .replace(/\s*[-–]\s*\d{1,9}(?:[.,]\d{1,2})?\s*[a-zçãéíóú/.-]{1,24}$/i, "")
  );
}

function normalizeHeaderLabel(header: string | null, title: string) {
  if (!header) {
    return title;
  }

  const headerInfo = header.match(ITEM_HEADER_PATTERN);

  if (!headerInfo?.groups) {
    return title;
  }

  const prefix = `${headerInfo.groups.type} ${headerInfo.groups.code}`.trim();
  const rest = compactSpaces(headerInfo.groups.rest ?? "");

  if (!rest) {
    return `${prefix} - ${title}`;
  }

  if (title.toLowerCase().includes(rest.toLowerCase())) {
    return `${prefix} - ${title}`;
  }

  return `${prefix} - ${title}`;
}

function isMeaningfulStandaloneLine(line: string) {
  const normalized = normalizeSearchText(line);

  if (normalized.length < 18) {
    return false;
  }

  if (looksLikeSectionBreak(line)) {
    return false;
  }

  if (/^(prazo|vigencia|vigência|execucao|execução|cronograma|entrega)\b/i.test(line)) {
    return false;
  }

  const quantityData = extractQuantityData(line);
  const hasItemSignal = ITEM_CONTEXT_SIGNALS.some((signal) =>
    normalized.includes(normalizeSearchText(signal))
  );

  if (!quantityData) {
    return false;
  }

  if (
    /(atestado|certidao|certidão|cndt|fgts|balanco|balanço|habilitacao|habilitação|declaracao|declaração)/i.test(
      line
    )
  ) {
    return false;
  }

  return hasItemSignal || normalized.split(" ").length >= 4;
}

function collectItemBlocks(text: string) {
  const lines = text
    .replace(/\r/g, "")
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  const blocks: ItemBlock[] = [];

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    if (ITEM_HEADER_PATTERN.test(line)) {
      const blockLines = [line];
      let consumedUntil = index;

      for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
        const nextLine = lines[cursor] ?? "";

        if (ITEM_HEADER_PATTERN.test(nextLine) || looksLikeSectionBreak(nextLine)) {
          break;
        }

        if (nextLine.length <= 4) {
          break;
        }

        blockLines.push(nextLine);
        consumedUntil = cursor;

        if (blockLines.length >= 4) {
          break;
        }
      }

      blocks.push({
        header: line,
        lines: blockLines
      });
      index = consumedUntil;
      continue;
    }

    if (isMeaningfulStandaloneLine(line)) {
      const blockLines = [line];
      let consumedUntil = index;

      if (index + 1 < lines.length) {
        const nextLine = lines[index + 1] ?? "";

        if (
          nextLine &&
          !ITEM_HEADER_PATTERN.test(nextLine) &&
          !looksLikeSectionBreak(nextLine) &&
          nextLine.length > 10
        ) {
          blockLines.push(nextLine);
          consumedUntil = index + 1;
        }
      }

      blocks.push({
        header: null,
        lines: blockLines
      });
      index = consumedUntil;
    }
  }

  return blocks;
}

function buildItemsFromText(text: string) {
  const blocks = collectItemBlocks(text);
  const items: OpportunityItemSnapshot[] = [];

  for (const block of blocks) {
    const combined = compactSpaces(block.lines.join(" "));
    const quantityData = extractQuantityData(combined);
    const titleSource = sanitizeItemLabel(combined);

    if (normalizeSearchText(titleSource).length < 12) {
      continue;
    }

    const label = normalizeHeaderLabel(
      block.header,
      truncate(titleSource, 150)
    );
    const notes = [block.header ? "Item/lote identificado por cabeçalho estruturado." : "Trecho de item identificado por linha operacional."];

    if (quantityData) {
      notes.push(quantityData.note);
    } else {
      notes.push("Quantidade ainda depende de leitura humana no trecho atual.");
    }

    items.push({
      itemLabel: label,
      quantity: quantityData?.quantity ?? null,
      unit: quantityData?.unit ?? null,
      confidence: quantityData ? (block.header ? 0.9 : 0.74) : block.header ? 0.76 : 0.58,
      notes
    });
  }

  const uniqueItems = new Map<string, OpportunityItemSnapshot>();

  for (const item of items) {
    const key = normalizeSearchText(item.itemLabel);

    if (!uniqueItems.has(key)) {
      uniqueItems.set(key, item);
    }
  }

  return [...uniqueItems.values()].slice(0, 12);
}

function extractProcurementObject(text: string) {
  const normalized = text.replace(/\r/g, "");
  const objectMatch = normalized.match(
    /(?:objeto|objeto da licitação|objeto da contratacao|objeto da contratação)[:\s-]+([\s\S]{40,360}?)(?:\n{2,}|1\.|2\.|3\.|4\.|5\.|6\.|7\.|8\.|9\.|10\.)/i
  );

  if (objectMatch?.[1]) {
    return cleanObjectText(objectMatch[1]);
  }

  const firstMeaningfulLine = normalized
    .split(/\n+/)
    .map((line) => line.trim())
    .find((line) => normalizeSearchText(line).length >= 30);

  return firstMeaningfulLine
    ? cleanObjectText(firstMeaningfulLine)
    : "Objeto não estruturado com confiança suficiente.";
}

function extractProcurementContext(text: string) {
  const normalized = text.replace(/\r/g, "");
  const match = normalized.match(
    /(?:execucao|execução|vigencia|vigência|prazo de entrega|local de entrega|cronograma|implantacao|implantação)[:\s-]+([\s\S]{20,220}?)(?:\n{2,}|1\.|2\.|3\.|4\.|5\.)/i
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
      suggestedAction:
        "Protocolar pedido de esclarecimento antes do prazo limite, pedindo critério objetivo de equivalência.",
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
    /(?:entrega|implantacao|implantação|instalacao|instalação).{0,40}?ate (\d{1,2}) dias/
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
        "A leitura de mercado ainda não encontrou amostras suficientes no PNCP ou na base local. Recomenda-se complementar com atas, contratações similares e cotações atuais."
    };
  }

  const weighted = insights.reduce(
    (accumulator, insight) => {
      accumulator.total += COMPETITION_WEIGHT[insight.competitionLevel];
      accumulator.referenceCount += insight.referenceCount;

      if ((insight.averagePublishedSuppliers ?? 0) > accumulator.maxPublishedSuppliers) {
        accumulator.maxPublishedSuppliers = insight.averagePublishedSuppliers ?? 0;
      }

      if (insight.source === "pncp_api") {
        accumulator.realPncpItems += 1;
      }

      return accumulator;
    },
    {
      total: 0,
      referenceCount: 0,
      maxPublishedSuppliers: 0,
      realPncpItems: 0
    }
  );

  const averageWeight = weighted.total / insights.length;
  const competitionLevel: OpportunityCompetitionLevel =
    averageWeight >= 2.6
      ? "HIGH"
      : averageWeight >= 1.6
        ? "MEDIUM"
        : averageWeight >= 1
          ? "LOW"
          : "MANUAL_REVIEW";

  const explainableFamilies = insights
    .filter((insight) => insight.competitionLevel !== "MANUAL_REVIEW")
    .slice(0, 2)
    .map((insight) => insight.familyLabel.toLowerCase());
  const sourceLabel =
    weighted.realPncpItems > 0
      ? "com amostras reais recentes do PNCP"
      : "com base comparativa local";

  return {
    competitionLevel,
    competitionSummary:
      competitionLevel === "HIGH"
        ? `A oportunidade indica ${COMPETITION_LABELS[competitionLevel]} ${sourceLabel}. As amostras mais aderentes somam ${weighted.referenceCount} referência(s) e chegam a ${weighted.maxPublishedSuppliers.toFixed(1)} fornecedor(es) com resultado publicado em famílias como ${explainableFamilies.join(" e ")}.`
        : competitionLevel === "MEDIUM"
          ? `A oportunidade indica ${COMPETITION_LABELS[competitionLevel]} ${sourceLabel}. Há espaço para diferenciação técnica, mas o histórico ainda mostra disputa consistente e pressão de preço em amostras próximas.`
          : competitionLevel === "LOW"
            ? `A oportunidade indica ${COMPETITION_LABELS[competitionLevel]} ${sourceLabel}. O histórico sugere nicho mais especializado ou amostra menor de fornecedores com resultado publicado.`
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
  const hasRealPncp = input.pricingInsights.some((insight) => insight.source === "pncp_api");

  actions.add(
    "Mapear cronograma da disputa, prazo de esclarecimento e data limite para preparar documentos e eventual questionamento com antecedência."
  );

  if (input.competitionLevel === "HIGH") {
    actions.add(
      "Travar faixa mínima de margem e estratégia de lance cedo, porque o histórico indica pressão concorrencial acima da média."
    );
  } else {
    actions.add(
      "Explorar diferenciação técnica e operacional na proposta, destacando aderência objetiva ao termo de referência."
    );
  }

  if (hasRealPncp) {
    actions.add(
      "Usar as referências reais do PNCP apenas como âncora inicial e recalibrar preço com logística, prazo e risco específicos deste edital."
    );
  }

  if (input.requirements.some((requirement) => requirement.category === "QUALIFICACAO_TECNICA")) {
    actions.add(
      "Separar atestados, CATs e comprovações técnicas desde já para confirmar elegibilidade antes de investir na proposta."
    );
  }

  if (input.clarificationPoints.length > 0) {
    actions.add(
      "Priorizar pedidos de esclarecimento sobre quantitativos, equivalência técnica, prazo e critérios subjetivos ainda nesta fase."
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
    const hasRealPncpSignals = pricingInsights.some((insight) => insight.source === "pncp_api");

    const summary = [
      `Leitura inicial do objeto: ${procurementObject}.`,
      competition.competitionSummary,
      hasRealPncpSignals
        ? "A leitura comercial já usa amostras reais recentes do PNCP para preço e competição."
        : "A leitura comercial ainda depende de complementar a base histórica com mais amostras reais.",
      clarificationPoints.length > 0
        ? `${clarificationPoints.length} ponto(s) merecem pedido de esclarecimento.`
        : "Não surgiram pontos fortes de esclarecimento além da revisão operacional padrão.",
      impugnationPoints.length > 0
        ? `${impugnationPoints.length} ponto(s) podem merecer avaliação de impugnação com revisão jurídica complementar.`
        : "Não surgiram pontos críticos claros de impugnação automática no texto atual.",
      requiredDocumentHighlights.length > 0
        ? `A habilitação exige, entre outros itens, ${requiredDocumentHighlights.slice(0, 4).join(", ")}.`
        : "A habilitação ainda depende de revisão manual do texto extraído."
    ].join(" ");

    return {
      procurementObject,
      procurementContext,
      competitionLevel: competition.competitionLevel,
      competitionSummary: competition.competitionSummary,
      estimatedTotalValueCents:
        estimatedTotalValueCents && estimatedTotalValueCents > 0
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
export type { OpportunityAssessmentResult, OpportunityFinding, OpportunityItemSnapshot };
