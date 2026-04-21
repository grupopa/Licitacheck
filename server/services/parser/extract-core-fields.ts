import { normalizeSearchText } from "@/lib/text";
import type {
  ExtractedFieldCandidate,
  PageTextBlock,
  ParsedFieldKey
} from "@/server/services/parser/types";
import type { TextDocumentStructure } from "@/server/services/parser/types";

const DATE_PATTERN = /\b(?<date>\d{1,2}[/-]\d{1,2}[/-]\d{2,4})(?:\s*(?:as|às|,|-)?\s*(?<time>\d{1,2}[:h]\d{2}))?/gi;
const MONEY_PATTERN = /r\$\s*(?<value>\d{1,3}(?:\.\d{3})*(?:,\d{2})|\d+(?:,\d{2}))/gi;
const PERFECT_DATE_TIME_PATTERN = /^\d{1,2}[/-]\d{1,2}[/-]\d{2,4}(?:\s+\d{1,2}[:h]\d{2})?$/i;

const PROPOSAL_START_KEYWORDS = [
  "inicio de recebimento",
  "inicio do recebimento",
  "abertura para cadastro",
  "abertura do cadastro",
  "inicio para cadastro",
  "recebimento de propostas a partir",
  "recebimento das propostas a partir",
  "inicio de envio",
  "inicio do envio"
];
const PROPOSAL_END_KEYWORDS = [
  "fim de recebimento",
  "fim do recebimento",
  "encerramento",
  "data limite",
  "prazo final de proposta",
  "prazo final das propostas",
  "limite para propostas",
  "recebimento de propostas ate",
  "recebimento das propostas ate",
  "envio de propostas ate",
  "ate as",
  "ate às"
];
const SESSION_KEYWORDS = [
  "sessao publica",
  "abertura da sessao",
  "data da sessao",
  "data da disputa",
  "inicio da disputa",
  "disputa",
  "lances"
];
const SESSION_CONFLICT_KEYWORDS = [
  "recebimento de propostas",
  "recebimento das propostas",
  "inicio de recebimento",
  "inicio do recebimento",
  "abertura para cadastro",
  "fim de recebimento",
  "encerramento",
  "data limite",
  "prazo final de proposta",
  "envio de propostas",
  "vigencia",
  "prazo contratual"
];
const PROPOSAL_KEYWORDS = [
  ...PROPOSAL_START_KEYWORDS,
  ...PROPOSAL_END_KEYWORDS,
  "recebimento de propostas",
  "recebimento das propostas",
  "envio de propostas"
];
const PROPOSAL_CONFLICT_KEYWORDS = ["sessao publica", "abertura da sessao", "inicio da disputa", "vigencia"];
const TOTAL_VALUE_KEYWORDS = [
  "valor total estimado",
  "valor global estimado",
  "valor total global",
  "valor estimado",
  "valor global",
  "valor total",
  "total estimado"
];
const REJECT_VALUE_KEYWORDS = [
  "valor unitario",
  "unitario",
  "valor por item",
  "valor mensal",
  "mensal",
  "preco unitario",
  "preco mensal"
];
const LOT_VALUE_KEYWORDS = ["valor do lote", "valor lote", "lote", "valor total do item", "valor do item"];
const CORE_SECTION_KEYWORDS = {
  object: ["objeto"],
  session: ["sessao publica", "abertura da sessao", "inicio da disputa", "disputa", "lances"],
  proposal: ["recebimento de propostas", "recebimento das propostas", "propostas", "prazo final de proposta", "abertura para cadastro"],
  value: ["valor estimado", "valor total estimado", "valor global"],
  qualification: ["qualificacao tecnica", "habilitacao", "exigencias", "condicoes de participacao"],
  notice: ["edital", "processo", "pregao"]
};
const ANNEX_PATTERN = /^(anexo|ap[eê]ndice|termo de referencia|projeto b[aá]sico|planilha|modelo de proposta)\b/i;
const ITEM_PRICING_PATTERN = /(mapa de pre[cç]os|planilha|item\s+\d+|valor unitario|valor mensal|valor por item)/i;

function compact(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function snippet(text: string, index: number, size = 260) {
  const start = Math.max(0, index - 100);
  return compact(text.slice(start, index + size));
}

function enclosingLine(text: string, index: number) {
  const start = text.lastIndexOf("\n", Math.max(0, index - 1)) + 1;
  const nextBreak = text.indexOf("\n", index);
  const end = nextBreak === -1 ? text.length : nextBreak;
  return compact(text.slice(start, end));
}

function parseBrazilianDate(date: string, time?: string) {
  const [rawDay, rawMonth, rawYear] = date.split(/[/-]/);
  const day = Number(rawDay);
  const month = Number(rawMonth);
  const year = Number(rawYear && rawYear.length === 2 ? `20${rawYear}` : rawYear);

  if (!day || !month || !year) {
    return null;
  }

  const normalizedTime = time?.replace("h", ":") ?? "00:00";
  const [hour = "00", minute = "00"] = normalizedTime.split(":");
  return `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}T${String(Number(hour)).padStart(2, "0")}:${String(Number(minute)).padStart(2, "0")}`;
}

function parseMoneyCents(value: string) {
  const normalized = value.replace(/\./g, "").replace(",", ".");
  const amount = Number(normalized);
  return Number.isFinite(amount) ? Math.round(amount * 100) : null;
}

function makeCandidate(input: Omit<ExtractedFieldCandidate, "displayValue"> & { displayValue?: string }) {
  return {
    ...input,
    displayValue:
      input.displayValue ?? (input.normalizedValue == null ? "" : String(input.normalizedValue))
  };
}

function keywordHits(normalizedContext: string, labels: string[]) {
  return labels.filter((label) => normalizedContext.includes(normalizeSearchText(label)));
}

function scoreKeywordPresence(normalizedContext: string, labels: string[]) {
  return labels.reduce((score, label) => {
    const normalizedLabel = normalizeSearchText(label);
    return normalizedContext.includes(normalizedLabel) ? score + 1 : score;
  }, 0);
}

function classifySection(text: string) {
  const normalized = normalizeSearchText(text);

  for (const [section, labels] of Object.entries(CORE_SECTION_KEYWORDS)) {
    if (labels.some((label) => normalized.includes(normalizeSearchText(label)))) {
      return section;
    }
  }

  return null;
}

function sectionRelevance(sectionLabel: string | null, field: ParsedFieldKey) {
  if (!sectionLabel) {
    return 0;
  }

  const relevance: Partial<Record<ParsedFieldKey, string[]>> = {
    main_object: ["object"],
    session_datetime: ["session"],
  proposal_start: ["proposal"],
  proposal_deadline: ["proposal"],
  estimated_total_value: ["value"],
  notice_number: ["notice"],
  process_number: ["notice"],
  modality: ["notice"],
    judgment_criteria: ["notice"],
    dispute_mode: ["notice"],
    platform: ["notice"],
    exclusive_me_epp: ["notice"],
    divided_items: ["notice"]
  };

  return relevance[field]?.includes(sectionLabel) ? 2 : 0;
}

export function buildPageTextBlocks(document: TextDocumentStructure): PageTextBlock[] {
  const totalPages = Math.max(1, document.pages.length);
  const lastMainPage = Math.max(1, Math.ceil(totalPages * 0.75));
  const repeatedLineCounts = new Map<string, number>();
  let annexStarted = false;
  let currentSection: string | null = null;

  for (const page of document.pages) {
    const boundaryLines = [...page.lines.slice(0, 3), ...page.lines.slice(-3)];

    for (const line of boundaryLines) {
      const key = normalizeSearchText(line);

      if (key.length >= 8) {
        repeatedLineCounts.set(key, (repeatedLineCounts.get(key) ?? 0) + 1);
      }
    }
  }

  return document.pages.flatMap((page) => {
    return page.blocks.map((block, blockIndex) => {
      const text = block.text;
      const normalizedText = normalizeSearchText(text);
      const explicitAnnex = ANNEX_PATTERN.test(normalizedText);

      if (explicitAnnex) {
        annexStarted = true;
      }

      const inferredSection = block.type === "section" || block.type === "title"
        ? classifySection(text)
        : null;

      if (inferredSection) {
        currentSection = inferredSection;
      }

      const firstOrLastBlock = blockIndex === 0 || blockIndex === page.blocks.length - 1;
      const repeatedBoundary =
        firstOrLastBlock &&
        page.lines.some((line) => {
          const key = normalizeSearchText(line);
          return key.length >= 8 && (repeatedLineCounts.get(key) ?? 0) >= 2 && normalizedText.includes(key);
        });
      const explicitHeaderFooter = /^(pagina|page|\d+\s*\/\s*\d+)\b/i.test(normalizedText);
      const documentRegion =
        repeatedBoundary || explicitHeaderFooter
          ? "header_footer"
          : annexStarted || page.pageNumber > lastMainPage
            ? "annex"
            : page.pageNumber <= Math.max(1, Math.ceil(totalPages * 0.2))
              ? "front_matter"
              : page.pageNumber > Math.max(1, Math.ceil(totalPages * 0.6))
                ? "late_body"
                : "main_body";

      return {
        pageNumber: page.pageNumber,
        text,
        normalizedText,
        blockType: block.type,
        sectionLabel: inferredSection ?? currentSection,
        documentRegion,
        role: documentRegion === "header_footer" ? "header_footer" : documentRegion === "annex" ? "appendix" : "body"
      };
    });
  });
}

function scoreCandidate(input: {
  context: string;
  positiveKeywords: string[];
  conflictKeywords?: string[];
  block: PageTextBlock;
  field: ParsedFieldKey;
  perfectFormat?: boolean;
}) {
  const positiveHits = scoreKeywordPresence(input.context, input.positiveKeywords);
  const conflictHits = scoreKeywordPresence(input.context, input.conflictKeywords ?? []);
  let score = 0;

  if (positiveHits > 0) {
    score += 3;
  }

  if (input.block.blockType === "section" || keywordHits(input.block.normalizedText, input.positiveKeywords).length > 0) {
    score += 2;
  }

  score += sectionRelevance(input.block.sectionLabel, input.field);

  if (input.block.documentRegion === "front_matter") {
    score += 1;
  }

  if (input.block.documentRegion === "late_body") {
    score -= 1;
  }

  if (input.perfectFormat) {
    score += 1;
  }

  if (input.block.role === "header_footer") {
    score -= 2;
  }

  if (input.block.role === "appendix") {
    score -= 3;
  }

  if (ITEM_PRICING_PATTERN.test(input.block.normalizedText) && input.field === "estimated_total_value") {
    score -= 3;
  }

  score -= conflictHits * 3;

  return score;
}

function confidenceFromScore(score: number) {
  return Math.max(0.05, Math.min(0.98, 0.24 + score * 0.1));
}

type DateContextType = "INICIO_PROPOSTAS" | "FIM_PROPOSTAS" | "DATA_SESSAO";

function hasAnyKeyword(context: string, labels: string[]) {
  return labels.some((label) => context.includes(normalizeSearchText(label)));
}

function classifyDateContext(input: {
  beforeDateContext: string;
  afterDateContext: string;
  localContext: string;
}): DateContextType | null {
  const directContext = `${input.beforeDateContext} ${input.afterDateContext}`;
  const proposalContext = hasAnyKeyword(input.localContext, [
    "recebimento de propostas",
    "recebimento das propostas",
    "envio de propostas",
    "propostas",
    "cadastro"
  ]);

  if (hasAnyKeyword(directContext, SESSION_KEYWORDS) && !proposalContext) {
    return "DATA_SESSAO";
  }

  if (hasAnyKeyword(input.beforeDateContext, SESSION_KEYWORDS)) {
    return "DATA_SESSAO";
  }

  if (
    hasAnyKeyword(input.beforeDateContext, PROPOSAL_END_KEYWORDS) ||
    /\bate(?:\s+as|\s+às)?\b/.test(input.beforeDateContext)
  ) {
    return "FIM_PROPOSTAS";
  }

  if (
    hasAnyKeyword(input.beforeDateContext, PROPOSAL_START_KEYWORDS) ||
    (proposalContext && /\b(?:de|das?|a partir de|inicio|abertura)\b/.test(input.beforeDateContext))
  ) {
    return "INICIO_PROPOSTAS";
  }

  if (proposalContext && /\bate(?:\s+as|\s+às)?\b/.test(input.afterDateContext)) {
    return "INICIO_PROPOSTAS";
  }

  if (proposalContext && hasAnyKeyword(input.localContext, PROPOSAL_END_KEYWORDS)) {
    return "FIM_PROPOSTAS";
  }

  if (hasAnyKeyword(input.localContext, SESSION_KEYWORDS) && !proposalContext) {
    return "DATA_SESSAO";
  }

  return null;
}

function dateFieldFromContext(type: DateContextType): "proposal_start" | "proposal_deadline" | "session_datetime" {
  if (type === "INICIO_PROPOSTAS") {
    return "proposal_start";
  }

  if (type === "FIM_PROPOSTAS") {
    return "proposal_deadline";
  }

  return "session_datetime";
}

function extractLabeledTextCandidate(
  blocks: PageTextBlock[],
  field: ParsedFieldKey,
  labels: RegExp[],
  method: string,
  maxLength = 180
) {
  const candidates: ExtractedFieldCandidate[] = [];

  for (const block of blocks) {
    for (const pattern of labels) {
      const matches = block.text.matchAll(pattern);

      for (const match of matches) {
        const rawValue = compact(match.groups?.value ?? match[1] ?? "");
        if (!rawValue || rawValue.length < 2) {
          continue;
        }

        const value = rawValue.slice(0, maxLength).replace(/[.;:,]+$/g, "").trim();
        candidates.push(
          makeCandidate({
            field,
            normalizedValue: value,
            displayValue: value,
            confidence: block.role === "body" ? 0.78 : 0.58,
            sourcePage: block.pageNumber,
            sourceTextSnippet: snippet(block.text, match.index ?? 0),
            matchedLabel: compact(match[0].slice(0, Math.min(match[0].length, 80))),
            extractionMethod: method,
            score: (block.role === "body" ? 5 : 3) + sectionRelevance(block.sectionLabel, field),
            blockType: block.blockType,
            sectionLabel: block.sectionLabel,
            documentRegion: block.documentRegion,
            contextRole: block.role === "body" ? "primary" : block.role
          })
        );
      }
    }
  }

  return candidates;
}

function extractDateCandidates(blocks: PageTextBlock[]) {
  const candidates: ExtractedFieldCandidate[] = [];

  for (const block of blocks) {
    for (const match of block.text.matchAll(DATE_PATTERN)) {
      const normalizedValue = parseBrazilianDate(match.groups?.date ?? "", match.groups?.time);
      if (!normalizedValue) {
        continue;
      }

      const matchIndex = match.index ?? 0;
      const previousDate = [...block.text.slice(0, matchIndex).matchAll(DATE_PATTERN)].at(-1);
      const previousDateEnd =
        previousDate?.index == null ? 0 : previousDate.index + previousDate[0].length;
      const contextStart = Math.max(previousDateEnd, matchIndex - 140);
      const localSnippet = enclosingLine(block.text, matchIndex) || snippet(block.text, matchIndex, 180);
      const beforeDateContext = normalizeSearchText(block.text.slice(contextStart, matchIndex));
      const afterDateContext = normalizeSearchText(block.text.slice(matchIndex + match[0].length, matchIndex + match[0].length + 100));
      const normalizedContext = normalizeSearchText(localSnippet);
      const dateContextType = classifyDateContext({
        beforeDateContext,
        afterDateContext,
        localContext: normalizedContext
      });

      if (!dateContextType) {
        continue;
      }

      const field = dateFieldFromContext(dateContextType);
      const labels =
        dateContextType === "DATA_SESSAO"
          ? SESSION_KEYWORDS
          : dateContextType === "FIM_PROPOSTAS"
            ? PROPOSAL_END_KEYWORDS
            : PROPOSAL_START_KEYWORDS;
      const penaltyLabels =
        dateContextType === "DATA_SESSAO" ? SESSION_CONFLICT_KEYWORDS : PROPOSAL_CONFLICT_KEYWORDS;
      const labelsBeforeDate = keywordHits(`${beforeDateContext} ${normalizedContext}`, labels);
      const score = scoreCandidate({
        context: `${beforeDateContext} ${afterDateContext}`,
        positiveKeywords: labels,
        conflictKeywords: penaltyLabels,
        block,
        field,
        perfectFormat: PERFECT_DATE_TIME_PATTERN.test(
          `${match.groups?.date}${match.groups?.time ? ` ${match.groups.time}` : ""}`
        )
      });

      if (score <= 0) {
        continue;
      }

      candidates.push(
        makeCandidate({
          field,
          dateContextType,
          normalizedValue,
          displayValue: `${match.groups?.date}${match.groups?.time ? ` ${match.groups.time.replace("h", ":")}` : ""}`,
          confidence: confidenceFromScore(score),
          sourcePage: block.pageNumber,
          sourceTextSnippet: localSnippet,
          matchedLabel: labelsBeforeDate[0] ?? labels[0],
          extractionMethod:
            dateContextType === "DATA_SESSAO"
              ? "session-date-context"
              : dateContextType === "FIM_PROPOSTAS"
                ? "proposal-deadline-context"
                : "proposal-start-context",
          score,
          blockType: block.blockType,
          sectionLabel: block.sectionLabel,
          documentRegion: block.documentRegion,
          contextRole: block.role === "body" ? "primary" : block.role
        })
      );
    }
  }

  return candidates;
}

function extractValueCandidates(blocks: PageTextBlock[]) {
  const candidates: ExtractedFieldCandidate[] = [];

  for (const block of blocks) {
    for (const match of block.text.matchAll(MONEY_PATTERN)) {
      const value = match.groups?.value;
      const normalizedValue = value ? parseMoneyCents(value) : null;
      if (normalizedValue == null) {
        continue;
      }

      const localSnippet = enclosingLine(block.text, match.index ?? 0) || snippet(block.text, match.index ?? 0, 180);
      const normalizedContext = normalizeSearchText(localSnippet);
      const prefix = normalizeSearchText(block.text.slice(0, Math.max(0, (match.index ?? 0) + match[0].length)));
      const nearestTotal = Math.max(...TOTAL_VALUE_KEYWORDS.map((label) => prefix.lastIndexOf(normalizeSearchText(label))));
      const nearestReject = Math.max(...REJECT_VALUE_KEYWORDS.map((label) => prefix.lastIndexOf(normalizeSearchText(label))));
      const nearestLot = Math.max(...LOT_VALUE_KEYWORDS.map((label) => prefix.lastIndexOf(normalizeSearchText(label))));
      const amountBelongsToRejectedValue = nearestReject > nearestTotal;
      const amountBelongsToLotValue = nearestLot > nearestTotal;

      if (amountBelongsToRejectedValue || amountBelongsToLotValue) {
        continue;
      }

      const score = scoreCandidate({
        context: normalizedContext,
        positiveKeywords: TOTAL_VALUE_KEYWORDS,
        conflictKeywords: REJECT_VALUE_KEYWORDS,
        block,
        field: "estimated_total_value",
        perfectFormat: true
      });

      if (score <= 0 || nearestTotal < 0) {
        continue;
      }

      candidates.push(
        makeCandidate({
          field: "estimated_total_value",
          normalizedValue,
          displayValue: `R$ ${value}`,
          confidence: confidenceFromScore(score),
          sourcePage: block.pageNumber,
          sourceTextSnippet: localSnippet,
          matchedLabel: keywordHits(normalizedContext, TOTAL_VALUE_KEYWORDS)[0] ?? "valor estimado/total/global",
          extractionMethod: "money-context",
          score,
          blockType: block.blockType,
          sectionLabel: block.sectionLabel,
          documentRegion: block.documentRegion,
          contextRole: block.role === "body" ? "primary" : block.role
        })
      );
    }
  }

  return candidates;
}

function extractBooleanSignalCandidate(input: {
  blocks: PageTextBlock[];
  field: "exclusive_me_epp" | "divided_items";
  positive: RegExp[];
  negative: RegExp[];
  label: string;
}) {
  const candidates: ExtractedFieldCandidate[] = [];

  for (const block of input.blocks) {
    const positiveMatch = input.positive.find((pattern) => pattern.test(block.text));
    const negativeMatch = input.negative.find((pattern) => pattern.test(block.text));
    const matched = negativeMatch ?? positiveMatch;

    if (!matched) {
      continue;
    }

    const value = negativeMatch ? "Não" : "Sim";
    const score = Math.max(
      4,
      scoreCandidate({
        context: block.normalizedText,
        positiveKeywords: [input.label],
        block,
        field: input.field,
        perfectFormat: true
      })
    );

    candidates.push(
      makeCandidate({
        field: input.field,
        normalizedValue: value,
        displayValue: value,
        confidence: confidenceFromScore(score),
        sourcePage: block.pageNumber,
        sourceTextSnippet: block.text.slice(0, 260),
        matchedLabel: input.label,
        extractionMethod: `${input.field}-deterministic`,
        score,
        blockType: block.blockType,
        sectionLabel: block.sectionLabel,
        documentRegion: block.documentRegion,
        contextRole: block.role === "body" ? "primary" : block.role
      })
    );
  }

  return candidates;
}

function extractObjectCandidates(blocks: PageTextBlock[]) {
  const candidates: ExtractedFieldCandidate[] = [];

  blocks.forEach((block, index) => {
    const labeled = /(?:objeto)\s*[:\-]\s*(?<value>[^\n]{12,360})/i.exec(block.text);

    if (labeled?.groups?.value) {
      const value = compact(labeled.groups.value).replace(/[.;:,]+$/g, "");
      const score = scoreCandidate({
        context: block.normalizedText,
        positiveKeywords: ["objeto"],
        block,
        field: "main_object",
        perfectFormat: value.length >= 24
      });

      candidates.push(
        makeCandidate({
          field: "main_object",
          normalizedValue: value,
          displayValue: value,
          confidence: confidenceFromScore(Math.max(3, score)),
          sourcePage: block.pageNumber,
          sourceTextSnippet: snippet(block.text, labeled.index ?? 0),
          matchedLabel: "objeto",
          extractionMethod: "object-section-context",
          score: Math.max(3, score),
          blockType: block.blockType,
          sectionLabel: block.sectionLabel,
          documentRegion: block.documentRegion,
          contextRole: block.role === "body" ? "primary" : block.role
        })
      );
      return;
    }

    if (block.blockType === "section" && /\bobjeto\b/i.test(block.normalizedText)) {
      const next = blocks[index + 1];

      if (!next || next.pageNumber !== block.pageNumber || next.text.length < 24) {
        return;
      }

      const value = compact(next.text).slice(0, 360).replace(/[.;:,]+$/g, "");
      const score = scoreCandidate({
        context: `${block.normalizedText} ${next.normalizedText}`,
        positiveKeywords: ["objeto"],
        block,
        field: "main_object",
        perfectFormat: value.length >= 24
      });

      candidates.push(
        makeCandidate({
          field: "main_object",
          normalizedValue: value,
          displayValue: value,
          confidence: confidenceFromScore(Math.max(4, score)),
          sourcePage: block.pageNumber,
          sourceTextSnippet: value,
          matchedLabel: block.text,
          extractionMethod: "object-following-section",
          score: Math.max(4, score),
          blockType: next.blockType,
          sectionLabel: block.sectionLabel,
          documentRegion: next.documentRegion,
          contextRole: next.role === "body" ? "primary" : next.role
        })
      );
    }
  });

  return candidates;
}

export function extractCoreFieldCandidates(document: TextDocumentStructure) {
  const blocks = buildPageTextBlocks(document);
  const candidates: ExtractedFieldCandidate[] = [];

  candidates.push(
    ...extractLabeledTextCandidate(
      blocks,
      "organ",
      [
        /(?:org[aã]o|entidade|unidade\s+compradora|unidade\s+administrativa)\s*[:\-]\s*(?<value>[^\n]{4,180})/gi
      ],
      "labeled-organ"
    ),
    ...extractLabeledTextCandidate(
      blocks,
      "notice_number",
      [
        /(?:edital|preg[aã]o\s+eletr[oô]nico|concorr[eê]ncia)\s*(?:n[ºo.]*)?\s*[:\-]?\s*(?<value>\d{1,6}\/\d{2,4})/gi
      ],
      "notice-number-label"
    ),
    ...extractLabeledTextCandidate(
      blocks,
      "process_number",
      [
        /(?:processo(?:\s+administrativo)?|proc\.)\s*(?:n[ºo.]*)?\s*[:\-]?\s*(?<value>[0-9][0-9./-]{4,40})/gi
      ],
      "process-number-label"
    ),
    ...extractLabeledTextCandidate(
      blocks,
      "modality",
      [
        /(?:modalidade)\s*[:\-]\s*(?<value>[^\n]{4,100})/gi,
        /(?<value>preg[aã]o\s+eletr[oô]nico|concorr[eê]ncia\s+eletr[oô]nica|dispensa\s+eletr[oô]nica)/gi
      ],
      "modality-label"
    ),
    ...extractObjectCandidates(blocks),
    ...extractLabeledTextCandidate(
      blocks,
      "judgment_criteria",
      [
        /(?:crit[eé]rio\s+de\s+julgamento|tipo\s+de\s+julgamento)\s*[:\-]\s*(?<value>[^\n]{4,120})/gi,
        /(?<value>menor\s+pre[cç]o(?:\s+por\s+(?:item|lote|grupo|global))?|maior\s+desconto|t[eé]cnica\s+e\s+pre[cç]o)/gi
      ],
      "judgment-criteria-label"
    ),
    ...extractLabeledTextCandidate(
      blocks,
      "dispute_mode",
      [
        /(?:modo\s+de\s+disputa|modo\s+da\s+disputa)\s*[:\-]\s*(?<value>aberto\s+e\s+fechado|aberto|fechado|disputa\s+aberta|lances\s+abertos)/gi,
        /(?<value>aberto\s+e\s+fechado|aberto|fechado|disputa\s+aberta|lances\s+abertos)/gi
      ],
      "dispute-mode-label",
      100
    ),
    ...extractLabeledTextCandidate(
      blocks,
      "platform",
      [
        /(?:plataforma|portal|sistema|local\s+da\s+disputa|endere[cç]o\s+eletr[oô]nico)\s*[:\-]\s*(?<value>compras\.gov\.br|comprasnet|bll|licitanet|bbmnet|portal\s+de\s+compras\s+p[uú]blicas|pncp|[^\n]{4,80}?)(?=\s+(?:participa[cç][aã]o|item|lote|modo|valor|crit[eé]rio|$))/gi,
        /(?<value>compras\.gov\.br|comprasnet|bll|licitanet|bbmnet|portal\s+de\s+compras\s+p[uú]blicas|pncp)/gi
      ],
      "platform-label",
      140
    ),
    ...extractBooleanSignalCandidate({
      blocks,
      field: "exclusive_me_epp",
      label: "exclusivo me/epp",
      positive: [
        /exclusiv[ao]\s+(?:para\s+)?(?:microempresas?|me\b|empresas?\s+de\s+pequeno\s+porte|epp\b)/i,
        /participa[cç][aã]o\s+exclusiva[^.\n]{0,120}(?:me\b|epp\b|microempresa|empresa de pequeno porte)/i,
        /benef[ií]cio\s+(?:me|epp|lc\s*123)/i
      ],
      negative: [
        /n[aã]o\s+(?:ser[aá]\s+)?exclusiv[ao]\s+(?:para\s+)?(?:me\b|epp\b|microempresas?|empresas?\s+de\s+pequeno\s+porte)/i,
        /ampla\s+concorr[eê]ncia/i
      ]
    }),
    ...extractBooleanSignalCandidate({
      blocks,
      field: "divided_items",
      label: "dividido em itens/lotes",
      positive: [
        /(?:menor\s+pre[cç]o|julgamento)\s+por\s+(?:item|lote|grupo)/i,
        /dividid[ao]\s+em\s+(?:itens|lotes|grupos)/i,
        /\b(?:itens?|lotes?|grupos?)\s+\d+\b/i
      ],
      negative: [
        /(?:lote|item)\s+[uú]nico/i,
        /adjudica[cç][aã]o\s+global/i
      ]
    }),
    ...extractDateCandidates(blocks),
    ...extractValueCandidates(blocks)
  );

  return candidates.filter((candidate) => String(candidate.normalizedValue ?? "").trim().length > 0);
}
