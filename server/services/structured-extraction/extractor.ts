import { normalizeSearchText } from "@/lib/text";
import { aliasHits, hasAlias } from "@/server/services/structured-extraction/aliases";
import { parseMeEppBoolean } from "@/server/services/structured-extraction/boolean-parser";
import { asIsoLocal, parsePortugueseDates } from "@/server/services/structured-extraction/date-parser";
import type { ParsedDateOccurrence } from "@/server/services/structured-extraction/date-parser";
import { formatMoneyBRL, parseMoneyValues } from "@/server/services/structured-extraction/money-parser";
import type { ParsedMoney } from "@/server/services/structured-extraction/money-parser";
import { confidenceFromEvidenceScore, rankCandidates } from "@/server/services/structured-extraction/scoring";
import { segmentSemanticBlocks } from "@/server/services/structured-extraction/segmenter";
import type {
  CandidateDate,
  BusinessAlert,
  EvidenceCandidate,
  FieldConflict,
  SemanticBlock,
  StructuredExtractionInput,
  StructuredExtractionResult,
  StructuredField,
  StructuredFieldKey,
  StructuredMetadataHints
} from "@/server/services/structured-extraction/types";

export const STRUCTURED_FIELD_KEYS: StructuredFieldKey[] = [
  "tipo_procedimento",
  "numero_processo",
  "numero_compra",
  "uasg",
  "orgao",
  "objeto",
  "valor_estimado",
  "criterio_julgamento",
  "plataforma",
  "propostas_inicio",
  "propostas_fim",
  "data_publicacao",
  "lances_inicio",
  "lances_fim",
  "sessao_inicio",
  "sessao_fim",
  "abertura_inicio",
  "esclarecimentos_prazo",
  "impugnacao_prazo",
  "exclusivo_me_epp",
  "modo_disputa",
  "itens_lotes",
  "prazo_execucao",
  "prazo_vigencia",
  "local_execucao",
  "pagamento_resumo",
  "habilitacao_resumo",
  "observacoes_relevantes",
  "submission_method",
  "submission_url",
  "submission_email"
];

const REQUIRED_FIELDS = new Set<StructuredFieldKey>([
  "tipo_procedimento",
  "numero_processo",
  "numero_compra",
  "uasg",
  "orgao",
  "objeto",
  "valor_estimado",
  "criterio_julgamento",
  "plataforma",
  "propostas_inicio",
  "propostas_fim",
  "sessao_inicio",
  "exclusivo_me_epp"
]);

function compact(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function stripNumberingPrefix(value: string) {
  return value.replace(/^\s*\d+(?:\.\d+)*\s*[-.)]?\s*/g, "").trim();
}

function emptyField(): StructuredField {
  return {
    value: "",
    sourceText: "",
    page: null,
    confidence: 0
  };
}

function windowText(blocks: SemanticBlock[], index: number, before = 1, after = 2) {
  return blocks
    .slice(Math.max(0, index - before), Math.min(blocks.length, index + after + 1))
    .filter((block) => block.page === blocks[index]?.page)
    .map((block) => block.rawText)
    .join(" ");
}

function pushCandidate(candidates: EvidenceCandidate[], candidate: Omit<EvidenceCandidate, "confidence"> & { confidence?: number }) {
  candidates.push({
    ...candidate,
    confidence: candidate.confidence ?? confidenceFromEvidenceScore(candidate.score)
  });
}

function textAfterLabel(text: string, labels: RegExp[], maxLength = 420) {
  for (const label of labels) {
    const match = text.match(label);
    if (match?.groups?.value) {
      return compact(match.groups.value).slice(0, maxLength).replace(/[.;:,]+$/g, "");
    }
  }
  return null;
}

function splitIntoSentences(text: string) {
  return compact(text)
    .split(/(?<=[.!?;])\s+/)
    .map((part) => compact(part))
    .filter(Boolean);
}

function summarizeObjectText(text: string) {
  const sentences = splitIntoSentences(text);
  if (sentences.length === 0) {
    return compact(text).slice(0, 420);
  }
  return compact(sentences.slice(0, Math.min(3, sentences.length)).join(" ")).slice(0, 420);
}

function isObjectHeading(text: string) {
  return /^(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?(?:do\s+objeto|objeto)\b/i.test(text.trim());
}

function isLikelySectionHeading(block: SemanticBlock) {
  if (block.blockType === "title" || block.blockType === "section") {
    return true;
  }

  const text = block.rawText.trim();
  if (!text || text.length > 160) {
    return false;
  }

  return /^(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?[A-ZÀ-Ý][A-ZÀ-Ý\s/:()-]{4,}$/.test(text);
}

function isStopHeadingForObject(text: string) {
  return /^(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?(?:valor|pre[cç]o|crit[eé]rio|julgamento|propostas?|sess[aã]o|lances?|disputa|habilita[cç][aã]o|qualifica[cç][aã]o|pagamento|vig[eê]ncia|execu[cç][aã]o|entrega|local|obriga[cç][oõ]es|condi[cç][oõ]es|anexo)\b/i.test(text.trim());
}

function isNearTopOfDocument(block: SemanticBlock) {
  return block.page <= 2 && block.position <= 10;
}

function objectScoreForContext(input: {
  block: SemanticBlock;
  context: string;
  value: string;
  insideObjectSection?: boolean;
  contextualOnly?: boolean;
}) {
  const normalizedContext = normalizeSearchText(input.context);
  const normalizedValue = normalizeSearchText(input.value);
  let score = 0;

  if (input.insideObjectSection) {
    score += 50;
  }
  if (normalizedContext.includes("objeto da presente licitacao")) {
    score += 30;
  } else if (/(?:^|\b)(objeto|descricao do objeto|objeto da contratacao)\b/.test(normalizedContext)) {
    score += 18;
  }
  if (isNearTopOfDocument(input.block)) {
    score += 20;
  }
  if (/(contratacao|aquisicao|prestacao|fornecimento|registro de precos)/.test(normalizedValue)) {
    score += 12;
  }
  if (input.contextualOnly) {
    score -= 6;
  }
  if (normalizedValue.length < 60) {
    score -= 30;
  }
  if (/^(valor|criterio|critério|propostas|sessao|sessão|lances|disputa)\b/.test(normalizedValue)) {
    score -= 60;
  }
  if (/(fica eleito|foro da comarca|lei 14 133|conforme disposto|na forma da lei|condicoes gerais|aplicam se as disposicoes)/.test(normalizedValue)) {
    score -= 40;
  }

  return score;
}

function isLikelyOrganName(value: string) {
  const compactValue = compact(value);
  const normalized = normalizeSearchText(stripNumberingPrefix(compactValue));

  if (!normalized || normalized.length < 6) {
    return false;
  }

  if (/^\d+(?:\.\d+)*\b/.test(compactValue) && !/(prefeitura|municipio|camara|secretaria|tribunal|minist[eé]rio|universidade|governo|instituto|fundacao|consorcio|autarquia|superintendencia|empresa)/i.test(compactValue)) {
    return false;
  }

  if (/(fiscalizar|cumprimento|executar|designado|contratada|contratado|pagamento|obrigacoes|responsavel|licitante|fornecedor)\b/.test(normalized)) {
    return false;
  }

  if (/\b(art|inciso|paragrafo|capitulo|subitem|item)\b/.test(normalized)) {
    return false;
  }

  return /(prefeitura|municipio|camara|secretaria|tribunal|minist[eé]rio|universidade|governo|instituto|fundacao|consorcio|autarquia|superintendencia|companhia|empresa|policia|hospital|departamento|assembleia)\b/.test(normalized);
}

function organScoreForContext(input: {
  block: SemanticBlock;
  context: string;
  value: string;
  matchedByLabel: boolean;
}) {
  const normalizedContext = normalizeSearchText(input.context);
  const normalizedValue = normalizeSearchText(stripNumberingPrefix(input.value));
  let score = 0;

  if (input.matchedByLabel) {
    score += 50;
  }
  if (isNearTopOfDocument(input.block)) {
    score += 20;
  }
  if (/^(prefeitura|municipio|camara|secretaria|tribunal|minist[eé]rio|universidade|governo|instituto|fundacao|consorcio|autarquia|superintendencia|assembleia)\b/.test(normalizedValue)) {
    score += 28;
  }
  if (normalizedContext.includes("orgao") || normalizedContext.includes("contratante") || normalizedContext.includes("unidade compradora")) {
    score += 10;
  }
  if (!isLikelyOrganName(input.value)) {
    score -= 70;
  }
  if (normalizedValue.length < 10) {
    score -= 25;
  }

  return score;
}

function moneyScoreForContext(input: {
  block: SemanticBlock;
  context: string;
  numeric: number;
  isLargestValue: boolean;
}) {
  const normalized = normalizeSearchText(input.context);
  let score = 0;

  if (normalized.includes("valor estimado")) {
    score += 50;
  }
  if (normalized.includes("valor global")) {
    score += 30;
  }
  if (normalized.includes("valor total")) {
    score += 20;
  }
  if (input.isLargestValue) {
    score += 20;
  }
  if (isNearTopOfDocument(input.block)) {
    score += 10;
  }
  if (/multa|penalidade|sancao|inadimplemento|juros|mora/.test(normalized)) {
    score -= 20;
  }
  if (/unitario|mensal|por item|por lote|por hora/.test(normalized)) {
    score -= 18;
  }
  if (/anexo|termo de referencia/.test(normalized)) {
    score -= 8;
  }

  return score;
}

function dateScoreForContext(input: {
  block: SemanticBlock;
  context: string;
  contextType: ReturnType<typeof classifyDateWindow>;
}) {
  const normalized = normalizeSearchText(input.context);
  let score = 0;

  if (normalized.includes("sessao publica") || normalized.includes("abertura da sessao")) {
    score += 50;
  }
  if (normalized.includes("recebimento de propostas") || normalized.includes("periodo de propostas")) {
    score += 40;
  }
  if (normalized.includes("disputa") || normalized.includes("lances")) {
    score += 30;
  }
  if (isNearTopOfDocument(input.block)) {
    score += 10;
  }
  if (!input.contextType) {
    score -= 50;
  }

  return score;
}

function extractObjectSections(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  for (let index = 0; index < blocks.length; index += 1) {
    const block = blocks[index];
    if (!isObjectHeading(block.rawText)) {
      continue;
    }

    const inlineValue = block.rawText.match(
      /(?:^|\b)(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?(?:do\s+objeto|objeto)\s*[:\-]\s*(?<value>.+)$/i
    )?.groups?.value;
    if (inlineValue && compact(inlineValue).length >= 20) {
      const value = compact(inlineValue).replace(/[.;:,]+$/g, "");
      pushCandidate(candidates, {
        field: "objeto",
        value,
        rawValue: value,
        sourceText: block.rawText,
        page: block.page,
        score: objectScoreForContext({
          block,
          context: block.rawText,
          value,
          insideObjectSection: true
        }) + 18,
        label: block.rawText,
        reason: "Objeto extraído diretamente da linha rotulada de OBJETO.",
        blockId: block.id,
        method: "label-inline",
        confidence: 0.95
      });
    }

    const sectionBlocks: SemanticBlock[] = [];

    for (let cursor = index + 1; cursor < blocks.length; cursor += 1) {
      const next = blocks[cursor];

      if (next.page !== block.page && sectionBlocks.length >= 3) {
        break;
      }

      if (next.position > block.position && isLikelySectionHeading(next) && isStopHeadingForObject(next.rawText)) {
        break;
      }

      if (next.rawText.trim().length < 8) {
        continue;
      }

      sectionBlocks.push(next);

      if (sectionBlocks.length >= 8) {
        break;
      }
    }

    const fullObjectText = compact(sectionBlocks.map((item) => item.rawText).join(" "));
    if (fullObjectText.length < 20) {
      continue;
    }

    const summarized = summarizeObjectText(fullObjectText);
    const score = objectScoreForContext({
      block,
      context: [block.rawText, ...sectionBlocks.map((item) => item.rawText)].join(" "),
      value: summarized,
      insideObjectSection: true
    });

    pushCandidate(candidates, {
      field: "objeto",
      value: summarized,
      rawValue: fullObjectText,
      sourceText: [block.rawText, ...sectionBlocks.map((item) => item.rawText)].join("\n"),
      page: block.page,
      score,
      label: block.rawText,
      reason: "Objeto extraído da seção OBJETO até o próximo cabeçalho.",
      blockId: block.id,
      method: "section-match",
      confidence: 0.92
    });
  }
}

function extractSimpleLabeledFields(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  blocks.forEach((block, index) => {
    const context = windowText(blocks, index, 0, 2);
    const normalized = normalizeSearchText(context);

    const object = textAfterLabel(context, [
      /(?:objeto|objeto da contrata[cç][aã]o|descri[cç][aã]o do objeto)\s*[:\-]\s*(?<value>.+?)(?=\s+(?:valor|crit[eé]rio|per[ií]odo|propostas|lances|uasg|$))/i
    ], 520);
    if (object && object.length >= 20 && hasAlias("objeto", context)) {
      const score = objectScoreForContext({
        block,
        context,
        value: object
      });
      pushCandidate(candidates, {
        field: "objeto",
        value: object,
        sourceText: context,
        page: block.page,
        score,
        label: aliasHits("objeto", context)[0] ?? "objeto",
        reason: "Objeto extraido por label forte e contexto proximo.",
        blockId: block.id,
        method: "regex-match",
        confidence: 0.78
      });
    }

    if (!object) {
      const fallbackObject = context.match(/\b(?<value>(?:contrata[cç][aã]o|aquisi[cç][aã]o|registro\s+de\s+pre[cç]os|fornecimento|presta[cç][aã]o)\s+de\s+.+?)(?=\s+(?:valor|crit[eé]rio|per[ií]odo|propostas|lances|uasg|$))/i)?.groups?.value;
      if (fallbackObject && fallbackObject.length >= 35) {
        const score = objectScoreForContext({
          block,
          context,
          value: fallbackObject,
          contextualOnly: true
        });
        pushCandidate(candidates, {
          field: "objeto",
          value: compact(fallbackObject).slice(0, 520),
          sourceText: context,
          page: block.page,
          score,
          label: "fallback objeto por verbo de contratacao",
          reason: "Objeto inferido com baixa prioridade por verbo de contratacao sem label principal.",
          blockId: block.id,
          metadata: {
            fallback: true
          },
          method: "fallback-contextual",
          confidence: 0.42
        });
      }
    }

    const organ = textAfterLabel(context, [
      /(?:[oó]rg[aã]o|contratante|unidade\s+compradora)\s*[:\-]\s*(?<value>.+?)(?=\s+(?:plataforma|uasg|objeto|processo|compra|valor|crit[eé]rio|$))/i
    ], 180);
    const prefeitura = context.match(/\b(prefeitura municipal de [A-Za-zÀ-ÿ\s]{3,80})\b/i)?.[1];
    const organValue = organ ?? prefeitura;
    if (organValue && isLikelyOrganName(organValue)) {
      pushCandidate(candidates, {
        field: "orgao",
        value: compact(stripNumberingPrefix(organValue)),
        sourceText: context,
        page: block.page,
        score: organScoreForContext({
          block,
          context,
          value: organValue,
          matchedByLabel: Boolean(organ)
        }),
        label: organ ? "orgao/contratante" : "prefeitura",
        reason: "Orgao localizado em label institucional.",
        blockId: block.id,
        method: organ ? "label-window" : "regex-context"
      });
    }

    const uasg = context.match(/\buasg\s*[:\-]?\s*(?<value>\d{5,8})\b/i)?.groups?.value;
    if (uasg) {
      pushCandidate(candidates, {
        field: "uasg",
        value: uasg,
        sourceText: context,
        page: block.page,
        score: 8,
        label: "uasg",
        reason: "UASG extraida por label explicita.",
        blockId: block.id
      });
    }

    const modality = context.match(/\b(?<value>preg[aã]o\s+eletr[oô]nico|dispensa\s+eletr[oô]nica|aviso\s+de\s+dispensa\s+eletr[oô]nica|aviso\s+de\s+dispensa|concorr[eê]ncia|inexigibilidade)\b/i)?.groups?.value;
    if (modality) {
      const modalityValue = /dispensa/i.test(modality) ? "Dispensa Eletrônica" : compact(modality);
      pushCandidate(candidates, {
        field: "tipo_procedimento",
        value: modalityValue,
        sourceText: context,
        page: block.page,
        score: 7,
        label: "tipo de procedimento",
        reason: "Modalidade localizada explicitamente.",
        blockId: block.id
      });
    }

    const process = context.match(/(?:processo(?:\s+administrativo)?|proc\.)\s*(?:n[ºo.]*)?\s*[:\-]?\s*(?<value>\d{1,8}\/\d{2,4}|[0-9][0-9./-]{4,40})/i)?.groups?.value;
    if (process) {
      pushCandidate(candidates, {
        field: "numero_processo",
        value: process,
        sourceText: context,
        page: block.page,
        score: 7,
        label: "processo",
        reason: "Numero de processo extraido por label propria.",
        blockId: block.id
      });
    }

    const purchase =
      context.match(/(?:comprasgov|compra)\s*(?:n[ºo.]*)?\s*[:\-]?\s*(?<value>\d{1,8}\/\d{2,4})/i)?.groups?.value ??
      context.match(/(?:edital|preg[aã]o|dispensa|aviso\s+de\s+dispensa)\s*(?:eletr[oô]nic[ao])?\s*(?:n[ºo.]*)?\s*[:\-]?\s*(?<value>\d{1,8}\/\d{2,4})/i)?.groups?.value;
    if (purchase) {
      pushCandidate(candidates, {
        field: "numero_compra",
        value: purchase,
        sourceText: context,
        page: block.page,
        score: normalized.includes("comprasgov") || normalized.includes("compra") ? 8 : 5,
        label: normalized.includes("comprasgov") ? "comprasgov" : "numero da compra",
        reason: "Numero da compra localizado por label de compra/edital.",
        blockId: block.id
      });
    }

    // CRITÉRIO DE JULGAMENTO
    // Primeiro tenta capturar variantes longas/específicas; depois cai em "menor preço" puro.
    const criterion = context.match(
      /\b(?<value>menor\s+pre[cç]o\s+global|menor\s+pre[cç]o\s+por\s+item|menor\s+pre[cç]o\s+por\s+lote|menor\s+pre[cç]o\s+por\s+grupo|maior\s+desconto\s+(?:global|por\s+item|por\s+lote)?|t[eé]cnica\s+e\s+pre[cç]o|menor\s+pre[cç]o|menor\s+valor|maior\s+desconto)\b/i
    )?.groups?.value;
    if (criterion) {
      const hasStrongContext =
        hasAlias("criterio_julgamento", context) ||
        normalized.includes("julgamento") ||
        normalized.includes("criterio") ||
        normalized.includes("tipo de licitacao") ||
        normalized.includes("adjudicacao");
      pushCandidate(candidates, {
        field: "criterio_julgamento",
        value: compact(criterion),
        sourceText: context,
        page: block.page,
        score: hasStrongContext ? 7 : 4,
        label: hasStrongContext ? "criterio de julgamento" : "criterio por ocorrencia",
        reason: hasStrongContext
          ? "Criterio extraido em contexto de julgamento."
          : "Criterio inferido por ocorrencia de variante sem label forte.",
        blockId: block.id,
        metadata: hasStrongContext ? undefined : { fallback: true }
      });
    }

    // PLATAFORMA ELETRÔNICA
    // Aceita variações com espaço/ponto/quebra de linha: "compras.gov.br", "compras gov br", "comprasnet".
    const platform = context.match(
      /\b(?<value>compras\s*\.\s*gov\s*\.\s*br(?:\s*\/\s*comprasnet(?:\s*4\.?0)?)?|comprasnet(?:\s*4\.?0)?|comprasgov|bll(?:\s*compras)?|bbmnet|bnc(?:\s+bolsa\s+nacional)?|licitar\s+digital|portal\s+de\s+compras\s+p[uú]blicas|compras\s+br|sistema\s+de\s+compras\s+do\s+governo)\b/i
    )?.groups?.value;
    if (platform) {
      // Normaliza para nome canônico.
      const canonical = /compras.*gov|comprasnet|comprasgov/i.test(platform)
        ? "Compras.gov.br"
        : compact(platform);
      pushCandidate(candidates, {
        field: "plataforma",
        value: canonical,
        sourceText: context,
        page: block.page,
        score: 7,
        label: "plataforma",
        reason: "Plataforma eletronica localizada por nome reconhecido.",
        blockId: block.id
      });
    }

    // MÉTODO DE SUBMISSÃO DE PROPOSTA
    // Detecta se a proposta deve ser enviada por email, portal online ou presencialmente.
    const hasEmailSubmission = /envio\s+por\s+e?-?mail|proposta\s+por\s+e?-?mail|endereco\s+eletronico\s+para|endereço\s+eletrônico\s+para|enviar\s+para\s+[\w.-]+@[\w.-]+\.\w{2,}/i.test(context);
    const hasOnlineSubmission = /portal\s+de\s+submissao|sistema\s+(eletronico\s+)?de\s+proposta|sistema\s+de\s+envio|plataforma\s+de\s+proposta|compras\.?\s*gov|comprasnet|pregao\s+eletronico|via\s+(compras|portal|sistema)/i.test(context);
    const hasInPersonSubmission = /encaminhar\s+(ao|a)\s+(endereco|setor|unidade)|entregar\s+(no|na|em)\s+(endereco|setor|unidade)|apresentar\s+(no|na|em)\s+(endereco|setor|sede)/i.test(context);

    if (hasEmailSubmission) {
      pushCandidate(candidates, {
        field: "submission_method",
        value: "EMAIL",
        sourceText: context,
        page: block.page,
        score: 7,
        label: "método de submissão",
        reason: "Proposta deve ser enviada por email.",
        blockId: block.id
      });
    } else if (hasOnlineSubmission) {
      pushCandidate(candidates, {
        field: "submission_method",
        value: "ONLINE",
        sourceText: context,
        page: block.page,
        score: 7,
        label: "método de submissão",
        reason: "Proposta deve ser enviada via portal eletrônico.",
        blockId: block.id
      });
    } else if (hasInPersonSubmission) {
      pushCandidate(candidates, {
        field: "submission_method",
        value: "IN_PERSON",
        sourceText: context,
        page: block.page,
        score: 7,
        label: "método de submissão",
        reason: "Proposta deve ser entregue presencialmente.",
        blockId: block.id
      });
    }

    // EMAIL DE ENVIO DE PROPOSTA
    const emailMatch = context.match(
      /(?:(?:enviar|envio|remetente|para|e?-?mail|email|endereco\s+eletronico|endereço\s+eletrônico)\s*[:;]?\s*)?(?<email>[\w.-]+@[\w.-]+\.\w{2,})/i
    );
    if (emailMatch?.groups?.email) {
      const email = emailMatch.groups.email.toLowerCase();
      // Filtra emails genéricos do sistema (não são de submissão)
      const isSystemEmail = /noreply|no-reply|suporte|admin|contato|feedback/i.test(email);
      if (!isSystemEmail) {
        pushCandidate(candidates, {
          field: "submission_email",
          value: email,
          sourceText: context,
          page: block.page,
          score: 6,
          label: "email de proposta",
          reason: "Endereço de email para envio de proposta identificado.",
          blockId: block.id
        });
      }
    }

    // URL DE SUBMISSÃO DE PROPOSTA
    const submissionUrlMatch = context.match(
      /(?<url>https?:\/\/[^\s<>")]+(?:proposta|envio|submissao|lote|edital|pregao)[^\s<>")]+)/i
    );
    if (submissionUrlMatch?.groups?.url) {
      pushCandidate(candidates, {
        field: "submission_url",
        value: submissionUrlMatch.groups.url.trim(),
        sourceText: context,
        page: block.page,
        score: 6,
        label: "URL de submissão",
        reason: "URL de submissão de proposta identificada no edital.",
        blockId: block.id
      });
    }

    // MODO DE DISPUTA
    // Agora aceita também: "sessão pública", "etapa competitiva" e contexto de modalidade que implica modo.
    const dispute = context.match(
      /\b(?<value>aberto\s+e\s+fechado|aberto|fechado|dispensa\s+com\s+lances|fase\s+de\s+lances|sem\s+disputa)\b/i
    )?.groups?.value;
    const hasDisputeContext =
      normalized.includes("modo de disputa") ||
      normalized.includes("modo disputa") ||
      normalized.includes("lances") ||
      normalized.includes("etapa competitiva") ||
      normalized.includes("fase competitiva") ||
      normalized.includes("sessao publica");
    if (dispute && hasDisputeContext) {
      pushCandidate(candidates, {
        field: "modo_disputa",
        value: compact(dispute),
        sourceText: context,
        page: block.page,
        score: 6,
        label: "modo de disputa",
        reason: "Modo de disputa identificado com label ou contexto de lances.",
        blockId: block.id
      });
    } else if (dispute) {
      // Presente mas sem contexto forte — candidato de baixa prioridade.
      pushCandidate(candidates, {
        field: "modo_disputa",
        value: compact(dispute),
        sourceText: context,
        page: block.page,
        score: 3,
        label: "modo de disputa (fallback)",
        reason: "Modo de disputa inferido por ocorrencia sem label forte.",
        blockId: block.id,
        metadata: { fallback: true }
      });
    }
  });
}

// Defaults inteligentes aplicados quando a modalidade foi identificada mas
// campos específicos ficaram sem candidato. Valem com confiança baixa.
function applyModalityDefaults(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  const firstBlock = blocks[0];
  const tipoCandidates = candidates.filter((candidate) => candidate.field === "tipo_procedimento");
  if (tipoCandidates.length === 0) {
    return;
  }
  // Seleciona o melhor candidato de tipo_procedimento
  const tipo = String(tipoCandidates.sort((a, b) => b.score - a.score)[0].value).toLowerCase();
  const hasField = (field: StructuredFieldKey) => candidates.some((candidate) => candidate.field === field);

  // Dispensa Eletrônica na esfera PNCP implica plataforma e critério padrão.
  if (tipo.includes("dispensa")) {
    if (!hasField("plataforma")) {
      pushCandidate(candidates, {
        field: "plataforma",
        value: "Compras.gov.br",
        sourceText: "Modalidade 'Dispensa Eletrônica' no PNCP utiliza o Compras.gov.br por padrão.",
        page: firstBlock?.page ?? null,
        score: 2,
        label: "default por modalidade",
        reason: "Plataforma inferida por padrão da modalidade Dispensa Eletrônica.",
        blockId: firstBlock?.id,
        metadata: { fallback: true }
      });
    }
    if (!hasField("criterio_julgamento")) {
      pushCandidate(candidates, {
        field: "criterio_julgamento",
        value: "Menor Preço",
        sourceText: "Dispensa Eletrônica adota o critério de menor preço como padrão legal.",
        page: firstBlock?.page ?? null,
        score: 2,
        label: "default por modalidade",
        reason: "Critério de menor preço inferido por padrão da modalidade Dispensa Eletrônica.",
        blockId: firstBlock?.id,
        metadata: { fallback: true }
      });
    }
    if (!hasField("modo_disputa")) {
      pushCandidate(candidates, {
        field: "modo_disputa",
        value: "Dispensa com lances",
        sourceText: "Dispensa Eletrônica costuma ter fase competitiva aberta de lances.",
        page: firstBlock?.page ?? null,
        score: 2,
        label: "default por modalidade",
        reason: "Modo de disputa inferido por padrão da modalidade Dispensa Eletrônica.",
        blockId: firstBlock?.id,
        metadata: { fallback: true }
      });
    }
  }

  // Pregão Eletrônico: plataforma default e modo aberto
  if (tipo.includes("pregao")) {
    if (!hasField("plataforma")) {
      pushCandidate(candidates, {
        field: "plataforma",
        value: "Compras.gov.br",
        sourceText: "Pregão Eletrônico federal/estadual costuma usar o Compras.gov.br.",
        page: firstBlock?.page ?? null,
        score: 2,
        label: "default por modalidade",
        reason: "Plataforma inferida por padrão da modalidade Pregão Eletrônico.",
        blockId: firstBlock?.id,
        metadata: { fallback: true }
      });
    }
  }
}

// Injeta candidatos a partir de metadados externos (ex.: API do PNCP).
// Esses candidatos têm score deliberadamente baixo (1) para que qualquer
// evidência real do PDF os derrote. Servem como rede de segurança para
// que a UI não exiba "Não localizado" quando a fonte oficial tem o dado.
function applyMetadataHints(
  hints: StructuredMetadataHints,
  candidates: EvidenceCandidate[]
) {
  const source = hints.source ?? "metadados externos";
  const hasField = (field: StructuredFieldKey) =>
    candidates.some((candidate) => candidate.field === field && candidate.score >= 3);

  const push = (
    field: StructuredFieldKey,
    value: EvidenceCandidate["value"],
    rawValue?: string
  ) => {
    pushCandidate(candidates, {
      field,
      value,
      rawValue,
      sourceText: `Valor proveniente de ${source}.`,
      page: null,
      score: 1,
      label: `fallback ${source}`,
      reason: `Campo preenchido por fallback de ${source} porque o edital não trouxe o dado.`,
      metadata: { fallback: true, hintSource: source }
    });
  };

  if (hints.orgao && !hasField("orgao")) {
    push("orgao", hints.orgao);
  }
  if (hints.uasg && !hasField("uasg")) {
    push("uasg", hints.uasg);
  }
  if (hints.objeto && !hasField("objeto")) {
    push("objeto", hints.objeto);
  }
  if (hints.tipo_procedimento && !hasField("tipo_procedimento")) {
    push("tipo_procedimento", hints.tipo_procedimento);
  }
  if (hints.criterio_julgamento && !hasField("criterio_julgamento")) {
    push("criterio_julgamento", hints.criterio_julgamento);
  }
  if (hints.modo_disputa && !hasField("modo_disputa")) {
    push("modo_disputa", hints.modo_disputa);
  }
  if (hints.plataforma && !hasField("plataforma")) {
    push("plataforma", hints.plataforma);
  }
  if (hints.numero_compra && !hasField("numero_compra")) {
    push("numero_compra", hints.numero_compra);
  }
  if (hints.numero_processo && !hasField("numero_processo")) {
    push("numero_processo", hints.numero_processo);
  }
  if (hints.valor_estimado && !hasField("valor_estimado")) {
    const numeric = Number(hints.valor_estimado.numeric);
    if (Number.isFinite(numeric) && numeric > 0) {
      pushCandidate(candidates, {
        field: "valor_estimado",
        value: numeric.toFixed(2),
        rawValue: hints.valor_estimado.display ?? formatMoneyBRL(numeric),
        sourceText: `Valor estimado proveniente de ${source}.`,
        page: null,
        score: 1,
        label: `fallback ${source}`,
        reason: `Valor estimado preenchido por fallback de ${source}.`,
        metadata: { fallback: true, hintSource: source, cents: Math.round(numeric * 100) }
      });
    }
  }
}

function classifyDateWindow(context: string): "proposal" | "bid" | "session" | "publication" | "clarification" | "impugnation" | "opening" | null {
  const normalized = normalizeSearchText(context);
  const hasProposal = /(periodo de propostas|recebimento de propostas|envio de propostas|cadastro de propostas|propostas)/i.test(normalized);
  const hasBid = /(periodo de lances|etapa de lances|lances|inicio da disputa|periodo de disputa|disputa)/i.test(normalized);
  const hasSession = /(sessao publica|abertura da sessao|data da sessao)/i.test(normalized);
  const hasPublication = /(data de publicacao|publicado em|publicacao no|publicacao)/i.test(normalized);
  const hasClarification = /(esclarecimentos|pedido de esclarecimento|solicitacao de esclarecimento)/i.test(normalized);
  const hasImpugnation = /(impugnacao|impugnar|pedido de impugnacao)/i.test(normalized);
  const hasOpening = /(abertura|data de abertura|abertura das propostas)/i.test(normalized);

  if (hasImpugnation) {
    return "impugnation";
  }
  if (hasClarification) {
    return "clarification";
  }
  if (hasBid) {
    return "bid";
  }
  if (hasProposal) {
    return "proposal";
  }
  if (hasOpening) {
    return "opening";
  }
  if (hasSession) {
    return "session";
  }
  if (hasPublication) {
    return "publication";
  }
  return null;
}

function firstLabelIndex(context: string, labels: RegExp[]) {
  const indexes = labels
    .map((label) => context.search(label))
    .filter((index) => index >= 0);
  return indexes.length > 0 ? Math.min(...indexes) : -1;
}

function firstDateAfterLabel(dates: ParsedDateOccurrence[], labelIndex: number) {
  if (labelIndex < 0) return null;
  return dates.find((date) => date.index >= labelIndex) ?? null;
}

function isSameDateOccurrence(left: ParsedDateOccurrence, right: ParsedDateOccurrence) {
  return left.index === right.index && left.normalized === right.normalized && left.raw === right.raw;
}

function isLikelyLegalReferenceDate(date: ParsedDateOccurrence, context: string) {
  const year = Number(date.normalized.slice(0, 4));
  const normalized = normalizeSearchText(context);

  return (
    Number.isFinite(year) &&
    (year <= 2021 ||
      (year <= 2023 &&
        /\b(lei|decreto|constituicao|art\.?|inciso|paragrafo|caput)\b/i.test(normalized)))
  );
}

function hasExplicitTime(date: ParsedDateOccurrence) {
  return /\b\d{1,2}(?::\d{2}|h\d{2}|h)\b/i.test(date.raw);
}

function extractDateFields(blocks: SemanticBlock[], candidates: EvidenceCandidate[], candidateDates: CandidateDate[]) {
  blocks.forEach((block, index) => {
    const context = windowText(blocks, index, 0, 2);
    const dates = parsePortugueseDates(context);
    if (dates.length === 0) {
      return;
    }
    const contextType = classifyDateWindow(block.rawText) ?? classifyDateWindow(context);
    const contextWindow = (date: ParsedDateOccurrence) =>
      compact(context.slice(Math.max(0, date.index - 100), Math.min(context.length, date.index + date.raw.length + 100)));
    const label =
      contextType === "bid"
        ? "periodo de lances/disputa"
        : contextType === "proposal"
          ? "periodo de propostas"
          : contextType === "session"
            ? "sessao publica"
            : contextType === "publication"
              ? "publicacao"
              : contextType === "clarification"
                ? "esclarecimentos"
                : contextType === "impugnation"
                  ? "impugnacao"
                  : contextType === "opening"
                    ? "abertura"
                    : null;
    const labelIndex =
      contextType === "bid"
        ? firstLabelIndex(context, [/per[ií]odo\s+de\s+lances/i, /etapa\s+de\s+lances/i, /per[ií]odo\s+de\s+disputa/i, /in[ií]cio\s+da\s+disputa/i])
        : contextType === "proposal"
          ? firstLabelIndex(context, [/per[ií]odo\s+de\s+propostas/i, /recebimento\s+de\s+propostas/i, /envio\s+de\s+propostas/i, /cadastro\s+de\s+propostas/i])
          : contextType === "session"
            ? firstLabelIndex(context, [/sess[aã]o\s+p[uú]blica/i, /abertura\s+da\s+sess[aã]o/i, /data\s+da\s+sess[aã]o/i])
            : contextType === "publication"
              ? firstLabelIndex(context, [/publica[cç][aã]o/i, /publicado\s+em/i])
              : contextType === "clarification"
                ? firstLabelIndex(context, [/esclarecimentos?/i, /pedido\s+de\s+esclarecimento/i])
                : contextType === "impugnation"
                  ? firstLabelIndex(context, [/impugna[cç][aã]o/i, /impugnar/i])
                  : contextType === "opening"
                    ? firstLabelIndex(context, [/abertura/i])
                    : -1;
    const usableDates = dates.filter((date) => {
      if (isLikelyLegalReferenceDate(date, context)) {
        return false;
      }

      if (
        (contextType === "session" || contextType === "bid" || contextType === "opening") &&
        !hasExplicitTime(date)
      ) {
        return false;
      }

      return true;
    });
    let scopedDates = labelIndex >= 0 ? usableDates.filter((date) => date.index >= labelIndex) : usableDates;
    if (contextType === "proposal" && scopedDates.length > 2) {
      scopedDates = scopedDates.slice(0, 2);
    }

    for (const date of dates) {
      const legalReference = isLikelyLegalReferenceDate(date, context);
      const accepted = Boolean(!legalReference && contextType && scopedDates.some((scoped) => isSameDateOccurrence(scoped, date)));
      candidateDates.push({
        raw: date.raw,
        normalized: date.normalized,
        page: block.page,
        context: compact(context).slice(0, 320),
        label,
        accepted,
        reason: legalReference
          ? "Data rejeitada por parecer referencia normativa historica, nao prazo operacional do edital."
          : (contextType === "session" || contextType === "bid" || contextType === "opening") && !hasExplicitTime(date)
            ? "Data rejeitada porque o contexto operacional exige horario explicito."
          : !contextType
          ? "Data rejeitada por ausencia de label/contexto suficiente."
          : labelIndex >= 0 && date.index < labelIndex
            ? "Data rejeitada por aparecer antes do label do bloco."
            : accepted
              ? "Data aceita por contexto rotulado."
              : "Data rejeitada por estar fora do intervalo semantico do label."
      });
    }

    if (!contextType || scopedDates.length === 0) {
      return;
    }

    if (contextType === "publication" || contextType === "clarification" || contextType === "impugnation" || contextType === "opening") {
      const selected = firstDateAfterLabel(scopedDates, labelIndex) ?? scopedDates[0];
      const field =
        contextType === "publication"
          ? "data_publicacao"
          : contextType === "clarification"
            ? "esclarecimentos_prazo"
            : contextType === "impugnation"
              ? "impugnacao_prazo"
              : "abertura_inicio";

      if (selected) {
        const openingAlsoActsAsSession =
          contextType === "opening" &&
          !/\b(disputa|lances|fase competitiva|periodo de lances)\b/i.test(normalizeSearchText(context));
        const fields =
          contextType === "opening"
            ? (openingAlsoActsAsSession ? (["abertura_inicio", "sessao_inicio"] as const) : (["abertura_inicio"] as const))
            : ([field] as const);
        const baseScore = dateScoreForContext({
          block,
          context,
          contextType
        });
        for (const targetField of fields) {
          pushCandidate(candidates, {
            field: targetField,
            value:
              contextType === "publication"
                ? selected.normalized.replace(/\s+00:00$/, "")
                : selected.normalized,
            sourceText: context,
            page: block.page,
            score: baseScore + (targetField === "sessao_inicio" ? -20 : 8),
            label: label ?? targetField,
            reason: `Data classificada por contexto de ${label ?? targetField}.`,
            blockId: block.id,
            method: "label-window"
          });
        }
      }
      return;
    }

    if (contextType === "proposal") {
      const [start, end] = scopedDates;
      const normalizedContext = normalizeSearchText(context);
      const normalizedLine = normalizeSearchText(block.rawText);
      const explicitEndIndex = firstLabelIndex(context, [
        /\bfim\b/i,
        /\bdata\s+limite\b/i,
        /\bencerramento\b/i,
        /\bprazo\s+final\b/i
      ]);
      const explicitStartIndex = firstLabelIndex(context, [
        /\bin[ií]cio\b/i,
        /\ba\s+partir\b/i,
        /\babertura\b/i
      ]);
      const explicitEndLine =
        /\b(fim|data limite|encerramento|prazo final)\b/i.test(normalizedLine) ||
        (scopedDates.length === 1 && /\bate\b/i.test(normalizedLine));
      const explicitStartLine = /\b(inicio|a partir|abertura)\b/i.test(normalizedLine);
      const singleDateTarget =
        explicitEndLine
          ? "end"
          : explicitStartLine
            ? "start"
            : scopedDates.length === 1 && /\b(fim|ate|data limite|encerramento|prazo final)\b/i.test(normalizedContext)
              ? "end"
              : scopedDates.length === 1 && /\b(inicio|a partir|abertura)\b/i.test(normalizedContext)
                ? "start"
            : null;

      const startDate =
        singleDateTarget === "start"
          ? firstDateAfterLabel(scopedDates, explicitStartIndex) ?? start
          : start;
      const endDate =
        singleDateTarget === "end"
          ? firstDateAfterLabel(scopedDates, explicitEndIndex) ?? start
          : end;

      if (startDate && singleDateTarget !== "end") {
        const score = dateScoreForContext({
          block,
          context,
          contextType
        });
        pushCandidate(candidates, {
          field: "propostas_inicio",
          value: startDate.normalized,
          sourceText: contextWindow(startDate),
          page: block.page,
          score: score + (singleDateTarget === "start" ? 12 : dates.length >= 2 ? 9 : 4),
          label: "periodo de propostas",
          reason: "Inicio de propostas extraido de bloco rotulado de propostas.",
          blockId: block.id,
          method: "label-window",
          confidence: singleDateTarget === "start" ? 0.9 : dates.length >= 2 ? 0.82 : 0.68
        });
      }
      if (endDate && singleDateTarget !== "start") {
        const score = dateScoreForContext({
          block,
          context,
          contextType
        });
        pushCandidate(candidates, {
          field: "propostas_fim",
          value: endDate.normalized,
          sourceText: contextWindow(endDate),
          page: block.page,
          score: score + (singleDateTarget === "end" ? 12 : 9),
          label: "periodo de propostas",
          reason: "Fim de propostas extraido de bloco rotulado de propostas.",
          blockId: block.id,
          method: "label-window",
          confidence: singleDateTarget === "end" ? 0.9 : 0.82
        });
      }
      return;
    }

    if (contextType === "bid") {
      const [start, end] = scopedDates;
      if (start) {
        const score = dateScoreForContext({
          block,
          context,
          contextType
        });
        for (const field of ["lances_inicio", "sessao_inicio"] as const) {
          pushCandidate(candidates, {
            field,
            value: start.normalized,
            sourceText: contextWindow(start),
            page: block.page,
            score: score + 10,
            label: "periodo de lances",
            reason: field === "sessao_inicio" ? "Sessao competitiva herda inicio do periodo de lances." : "Inicio de lances extraido do bloco de lances.",
            blockId: block.id,
            method: "label-window",
            confidence: 0.86
          });
        }
      }
      if (end) {
        const score = dateScoreForContext({
          block,
          context,
          contextType
        });
        for (const field of ["lances_fim", "sessao_fim"] as const) {
          pushCandidate(candidates, {
            field,
            value: end.normalized,
            sourceText: contextWindow(end),
            page: block.page,
            score: score + 10,
            label: "periodo de lances",
            reason: field === "sessao_fim" ? "Sessao competitiva herda fim do periodo de lances." : "Fim de lances extraido do bloco de lances.",
            blockId: block.id,
            method: "label-window",
            confidence: 0.86
          });
        }
      }
      return;
    }

    for (const session of scopedDates) {
      const headerLikeSession = /^(preg[aã]o|edital|dispensa)\b/i.test(normalizeSearchText(block.rawText)) && /sess[aã]o/i.test(normalizeSearchText(block.rawText));
      const score = dateScoreForContext({
        block,
        context,
        contextType
      });
      pushCandidate(candidates, {
        field: "sessao_inicio",
        value: session.normalized,
        sourceText: contextWindow(session),
        page: block.page,
        score: score + (headerLikeSession ? -6 : 8),
        label: "sessao publica",
        reason: headerLikeSession
          ? "Sessao encontrada em linha com aparencia de cabecalho, com prioridade reduzida."
          : "Sessao extraida de abertura/data da sessao sem bloco de lances.",
        blockId: block.id,
        method: "label-window",
        confidence: headerLikeSession ? 0.45 : 0.84
      });
    }
  });
}

// Palavras que indicam que um valor monetário NÃO é o total estimado (unitário, mensal etc.).
const UNIT_VALUE_MARKERS = [
  "valor unitario",
  "preco unitario",
  "valor mensal",
  "valor por mes",
  "valor por hora",
  "valor hora",
  "salario",
  "remuneracao",
  "valor do item",
  "valor total do item"
];

// Palavras que indicam que um valor monetário É um candidato a total estimado.
const TOTAL_VALUE_MARKERS = [
  "valor total estimado",
  "valor global estimado",
  "valor total global",
  "valor total da contratacao",
  "valor total da compra",
  "valor total da dispensa",
  "valor total do pregao",
  "valor total do edital",
  "valor total",
  "valor estimado",
  "valor global",
  "valor maximo",
  "preco estimado",
  "preco maximo",
  "valor de referencia",
  "preco de referencia",
  "valor para a contratacao",
  "importancia de"
];

function findNearestMarker(prefix: string, markers: string[]) {
  let best = -1;
  for (const marker of markers) {
    const position = prefix.lastIndexOf(marker);
    if (position > best) {
      best = position;
    }
  }
  return best;
}

function extractMoney(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  const monetaryValues: Array<{
    block: SemanticBlock;
    context: string;
    money: ParsedMoney;
  }> = [];

  blocks.forEach((block, index) => {
    const context = windowText(blocks, index, 0, 2);
    const normalized = normalizeSearchText(context);
    const contextHasTotalMarker = TOTAL_VALUE_MARKERS.some((marker) => normalized.includes(marker));
    const contextHasValueWord = /\bvalor(es)?\b/.test(normalized) || /\bpreco\b/.test(normalized) || /\br\$/i.test(context);

    // Só rejeita o bloco inteiro se o contexto é exclusivamente sobre valor unitario/mensal
    // e não há nenhum marcador de total no mesmo bloco.
    if (!contextHasValueWord) {
      return;
    }

    for (const money of parseMoneyValues(context).filter((value) => value.numeric > 0)) {
      monetaryValues.push({ block, context, money });

      const prefix = normalizeSearchText(context.slice(0, money.index + money.raw.length));
      const nearestTotal = findNearestMarker(prefix, TOTAL_VALUE_MARKERS);
      const nearestRejected = findNearestMarker(prefix, UNIT_VALUE_MARKERS);

      // Rejeita apenas quando o rótulo de unitário está MUITO mais próximo do número do que o rótulo de total.
      // Caso contrário, preferimos capturar com confiança menor a descartar silenciosamente.
      if (nearestRejected > nearestTotal && (nearestTotal < 0 || nearestRejected - nearestTotal > 60)) {
        continue;
      }

      const hasCurrencyMarker = /r\$/i.test(money.raw);
      const inAnnex = /anexo|termo de referencia/i.test(normalized);
      const sortedByValue = [...parseMoneyValues(context).filter((value) => value.numeric > 0)].sort(
        (left, right) => right.numeric - left.numeric
      );
      const isLargestInContext =
        sortedByValue.length > 0 && sortedByValue[0]?.numeric === money.numeric;
      let score = moneyScoreForContext({
        block,
        context,
        numeric: money.numeric,
        isLargestValue: isLargestInContext
      });
      let confidence = 0.55;
      if (nearestTotal >= 0) {
        score += inAnnex ? 8 : 12;
        confidence = inAnnex ? 0.76 : 0.88;
      } else if (hasCurrencyMarker && contextHasValueWord) {
        score += inAnnex ? 4 : 6;
        confidence = inAnnex ? 0.52 : 0.64;
      }

      pushCandidate(candidates, {
        field: "valor_estimado",
        value: money.numeric.toFixed(2),
        rawValue: hasCurrencyMarker ? money.raw : formatMoneyBRL(money.numeric),
        sourceText: compact(context.slice(Math.max(0, money.index - 100), Math.min(context.length, money.index + money.raw.length + 100))),
        page: block.page,
        score,
        label: aliasHits("valor_estimado", context)[0] ?? (nearestTotal >= 0 ? "valor estimado" : "valor monetario"),
        reason: nearestTotal >= 0
          ? "Valor monetario em contexto de valor estimado/global."
          : "Valor monetario inferido em contexto monetario sem label forte.",
        blockId: block.id,
        metadata: {
          cents: money.cents,
          documentRegion: inAnnex ? "annex" : "main_body",
          fallback: nearestTotal < 0 ? true : undefined
        },
        method: nearestTotal >= 0 ? "label-window" : "regex-context",
        confidence
      });
    }
  });

  const fallbackValue = monetaryValues.sort((left, right) => right.money.numeric - left.money.numeric)[0];
  if (fallbackValue) {
    const score = moneyScoreForContext({
      block: fallbackValue.block,
      context: fallbackValue.context,
      numeric: fallbackValue.money.numeric,
      isLargestValue: true
    });
    pushCandidate(candidates, {
      field: "valor_estimado",
      value: fallbackValue.money.numeric.toFixed(2),
      rawValue: fallbackValue.money.raw,
      sourceText: compact(
        fallbackValue.context.slice(
          Math.max(0, fallbackValue.money.index - 100),
          Math.min(
            fallbackValue.context.length,
            fallbackValue.money.index + fallbackValue.money.raw.length + 100
          )
        )
      ),
      page: fallbackValue.block.page,
      score: score,
      label: "maior valor encontrado",
      reason: "Maior valor monetário encontrado no edital usado como fallback do valor estimado.",
      blockId: fallbackValue.block.id,
      metadata: {
        fallback: true,
        cents: fallbackValue.money.cents
      },
      method: "largest-value-fallback",
      confidence: 0.44
    });
  }
}

function summarizeSection(blocks: SemanticBlock[], aliases: string[], maxBlocks = 4) {
  const selected: SemanticBlock[] = [];
  let active = false;
  for (const block of blocks) {
    const normalized = block.normalizedText;
    if (aliases.some((alias) => normalized.includes(normalizeSearchText(alias)))) {
      active = true;
    } else if (active && block.blockType !== "line" && /^(objeto|valor|sessao|lances|propostas|anexo|pagamento|vigencia|execucao)\b/i.test(normalized)) {
      break;
    }
    if (active && block.rawText.length >= 20) {
      selected.push(block);
    }
    if (selected.length >= maxBlocks) {
      break;
    }
  }
  return selected;
}

function extractSummaries(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  const habilitacao = summarizeSection(blocks, ["habilitacao", "qualificacao tecnica", "regularidade fiscal"], 8);
  if (habilitacao.length > 0) {
    pushCandidate(candidates, {
      field: "habilitacao_resumo",
      value: compact(habilitacao.map((block) => block.rawText).join(" ")).slice(0, 700),
      sourceText: habilitacao.map((block) => block.rawText).join("\n"),
      page: habilitacao[0]?.page ?? null,
      score: 6,
      label: "habilitacao",
      reason: "Resumo extraido da secao de habilitacao.",
      blockId: habilitacao[0]?.id
    });
  }

  for (const [field, labels] of [
    ["prazo_execucao", ["prazo de execucao", "ordem de servico", "prazo de conclusao"]],
    ["prazo_vigencia", ["prazo de vigencia", "vigencia do contrato", "vigencia contratual"]],
    ["local_execucao", ["local de execucao", "local da prestacao", "local de entrega", "endereco"]],
    ["pagamento_resumo", ["pagamento", "parcela unica", "liquidacao"]]
  ] as const) {
    const found = blocks.find((block) => labels.some((label) => block.normalizedText.includes(normalizeSearchText(label))));
    if (found) {
      pushCandidate(candidates, {
        field,
        value: found.rawText.slice(0, 420),
        sourceText: found.rawText,
        page: found.page,
        score: 5,
        label: labels[0],
        reason: "Resumo extraido por label operacional.",
        blockId: found.id
      });
    }
  }
}

function extractBooleansAndAlerts(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  const alerts: string[] = [];
  for (const block of blocks) {
    const parsed = parseMeEppBoolean(block.rawText);
    if (parsed.value !== "desconhecido") {
      pushCandidate(candidates, {
        field: "exclusivo_me_epp",
        value: parsed.value === "sim" ? "Sim" : "Não",
        sourceText: block.rawText,
        page: block.page,
        score: parsed.value === "sim" ? 7 : 6,
        label: "ME/EPP",
        reason: parsed.reason,
        blockId: block.id,
        confidence: parsed.confidence
      });
    }

    const normalized = block.normalizedText;
    if (normalized.includes("vedada a subcontratacao") || normalized.includes("subcontratacao vedada")) {
      alerts.push("Vedacao de subcontratacao.");
    }
    if (normalized.includes("visita tecnica")) {
      alerts.push("Ha mencao a visita tecnica; conferir se e obrigatoria.");
    }
    if (normalized.includes("garantia nao exigida") || normalized.includes("nao sera exigida garantia")) {
      alerts.push("Garantia não exigida.");
    }
    if (normalized.includes("parcela unica")) {
      alerts.push("Pagamento em parcela unica.");
    }
    if (normalized.includes("item unico") || normalized.includes("lote unico")) {
      alerts.push("Item/lote unico.");
    }
  }

  const uniqueAlerts = [...new Set(alerts)];
  if (uniqueAlerts.length > 0) {
    pushCandidate(candidates, {
      field: "observacoes_relevantes",
      value: uniqueAlerts,
      sourceText: uniqueAlerts.join(" "),
      page: null,
      score: 5,
      label: "alertas",
      reason: "Alertas extraidos deterministicamente do texto.",
      confidence: 0.78
    });
  }

    const itemBlock = blocks.find((block) => /(item unico|lote unico|itens?\s+\d+|lotes?\s+\d+|menor preco por item)/i.test(block.normalizedText));
    if (itemBlock) {
    const divided = /(item unico|lote unico|adjudicacao global)/i.test(itemBlock.normalizedText) ? "Não" : "Sim";
      pushCandidate(candidates, {
        field: "itens_lotes",
      value: divided,
        sourceText: itemBlock.rawText,
        page: itemBlock.page,
      score: 5,
      label: "itens/lotes",
      reason: "Arranjo de itens/lotes extraido por contexto.",
      blockId: itemBlock.id
    });
  }
}

function resolveFields(candidates: EvidenceCandidate[]) {
  const fields = Object.fromEntries(STRUCTURED_FIELD_KEYS.map((key) => [key, emptyField()])) as StructuredExtractionResult["fields"];
  const evidenceLog: StructuredExtractionResult["diagnostics"]["evidenceLog"] = [];
  const conflicts: string[] = [];
  const fieldConflicts: Partial<Record<StructuredFieldKey, FieldConflict[]>> = {};
  const warnings: string[] = [];

  for (const key of STRUCTURED_FIELD_KEYS) {
    const ranked = rankCandidates(candidates.filter((candidate) => candidate.field === key));
    const selected = ranked[0] ?? null;
    const discarded = ranked.slice(1).map((candidate) => ({
      ...candidate,
      rejectedReason: "Candidato vencido por score/confianca/contexto."
    }));

      if (selected) {
        const conflictThreshold =
          key.includes("data") || key.includes("sessao") || key.includes("propostas") || key.includes("lances")
            ? 35
            : key === "objeto" || key === "valor_estimado"
              ? 25
              : 8;
        const conflicting = ranked
          .slice(1)
          .filter((candidate) => String(candidate.value) !== String(selected.value))
          .filter((candidate) => Math.abs(candidate.score - selected.score) <= conflictThreshold)
          .slice(0, 4);

      if (conflicting.length > 0) {
        const items = conflicting.map((candidate): FieldConflict => ({
          field: key,
          severity: key.includes("sessao") || key.includes("lances") || key.includes("propostas") ? "high" : "medium",
          selectedValue: selected.value,
          alternativeValue: candidate.value,
          selectedSourceText: selected.sourceText,
          alternativeSourceText: candidate.sourceText,
          selectedPage: selected.page,
          alternativePage: candidate.page,
          reason: `Candidato alternativo com score proximo (${candidate.score} vs ${selected.score}).`
        }));
        fieldConflicts[key] = items;
        conflicts.push(...items.map((item) => `Campo ${key} tem candidato conflitante "${item.alternativeValue}" na pagina ${item.alternativePage ?? "n/a"}.`));
      }

      fields[key] = {
        value: selected.value,
        rawValue: selected.rawValue,
        sourceText: selected.sourceText,
        page: selected.page,
        confidence: selected.confidence,
        score: selected.score,
        evidence: {
          label: selected.label,
          reason: selected.reason,
          method:
            selected.method ??
            (selected.metadata?.fallback ? "fallback-contextual" : "label-contextual"),
          blockId: selected.blockId,
          candidateCount: ranked.length,
          discardedCount: discarded.length
        }
      };
      if (selected.confidence < 0.6) {
        warnings.push(`Campo ${key} abaixo do limiar de confianca.`);
      }
    }

    evidenceLog.push({
      field: key,
      selected,
      candidates: ranked,
      discarded
    });
  }

  return {
    fields,
    evidenceLog,
    conflicts,
    fieldConflicts,
    warnings
  };
}

function buildBusinessAlerts(input: {
  fields: StructuredExtractionResult["fields"];
  candidateDates: CandidateDate[];
  conflicts: Partial<Record<StructuredFieldKey, FieldConflict[]>>;
}): BusinessAlert[] {
  const alerts: BusinessAlert[] = [];
  const add = (alert: BusinessAlert) => alerts.push(alert);
  const field = (key: StructuredFieldKey) => input.fields[key];

  if (input.conflicts.sessao_inicio?.length || input.conflicts.propostas_inicio?.length || input.conflicts.lances_inicio?.length) {
    add({
      type: "risco",
      field: "sessao_inicio",
      title: "Datas conflitantes no edital",
      message: "Há candidatos próximos para datas críticas. Conferir propostas, lances e sessão antes de usar a agenda.",
      sourceText: field("sessao_inicio").sourceText,
      page: field("sessao_inicio").page,
      confidence: 0.86
    });
  }

  const acceptedDateKeys = new Set(
    input.candidateDates
      .filter((date) => date.accepted)
      .map((date) => `${date.normalized}|${date.raw.trim()}`)
  );
  const rejectedLooseDates = input.candidateDates
    .filter((date) => !date.accepted && !acceptedDateKeys.has(`${date.normalized}|${date.raw.trim()}`))
    .filter((date, index, dates) => dates.findIndex((item) => item.normalized === date.normalized && item.raw.trim() === date.raw.trim()) === index);
  if (rejectedLooseDates.length > 0) {
    add({
      type: "atencao",
      title: "Datas soltas rejeitadas",
      message: `${rejectedLooseDates.length} data(s)/horário(s) foram ignorados por falta de label confiável.`,
      sourceText: rejectedLooseDates.map((date) => date.context).join(" | ").slice(0, 500),
      page: rejectedLooseDates[0]?.page ?? null,
      confidence: 0.9
    });
  }

  if (field("exclusivo_me_epp").value === "Sim") {
    add({
      type: "oportunidade",
      field: "exclusivo_me_epp",
      title: "Participação exclusiva ME/EPP",
      message: "O edital indica exclusividade ou benefício ME/EPP, o que pode reduzir concorrência ampla.",
      sourceText: field("exclusivo_me_epp").sourceText,
      page: field("exclusivo_me_epp").page,
      confidence: field("exclusivo_me_epp").confidence
    });
  }

  const habilitacao = String(field("habilitacao_resumo").value ?? "");
  if (/(crea|cau|respons[aá]vel t[eé]cnico|atestado|capacidade t[eé]cnica|visita t[eé]cnica|licen[cç]a|alvar[aá])/i.test(normalizeSearchText(habilitacao))) {
    add({
      type: "risco",
      field: "habilitacao_resumo",
      title: "Exigência técnica sensível",
      message: "A habilitação menciona requisito técnico que pode impactar elegibilidade.",
      sourceText: field("habilitacao_resumo").sourceText,
      page: field("habilitacao_resumo").page,
      confidence: Math.max(0.72, field("habilitacao_resumo").confidence)
    });
  }

  const prazoExecucao = String(field("prazo_execucao").value ?? "");
  if (/\b(?:[1-9]|1[0-5])\s+dias?\b/i.test(normalizeSearchText(prazoExecucao))) {
    add({
      type: "atencao",
      field: "prazo_execucao",
      title: "Prazo de execução curto",
      message: "O prazo identificado parece curto e deve ser conferido contra capacidade operacional.",
      sourceText: field("prazo_execucao").sourceText,
      page: field("prazo_execucao").page,
      confidence: field("prazo_execucao").confidence
    });
  }

  const observacoesValue = field("observacoes_relevantes").value;
  const observacoes: string[] = Array.isArray(observacoesValue)
    ? observacoesValue.filter((item): item is string => typeof item === "string")
    : [];
  for (const observacao of observacoes) {
    add({
      type: /vedacao|obrigatoria|garantia/i.test(observacao) ? "risco" : "atencao",
      field: "observacoes_relevantes",
      title: observacao,
      message: "Alerta extraído deterministicamente do edital.",
      sourceText: field("observacoes_relevantes").sourceText,
      page: field("observacoes_relevantes").page,
      confidence: field("observacoes_relevantes").confidence
    });
  }

  const seen = new Set<string>();
  return alerts.filter((alert) => {
    const key = `${alert.type}:${alert.title}:${alert.page ?? ""}`;
    if (seen.has(key)) {
      return false;
    }
    seen.add(key);
    return true;
  });
}

function validateChronology(fields: StructuredExtractionResult["fields"], warnings: string[]) {
  const proposalStart = String(fields.propostas_inicio.value || "");
  const proposalEnd = String(fields.propostas_fim.value || "");
  const sessionStart = String(fields.sessao_inicio.value || "");
  const bidStart = String(fields.lances_inicio.value || "");

  const parseChronologyDate = (value: string) => {
    const trimmed = value.trim();
    if (!trimmed) {
      return null;
    }

    const isoLocal = structuredDateToIsoLocal(trimmed);
    if (isoLocal) {
      const asDate = new Date(isoLocal);
      return Number.isNaN(asDate.getTime()) ? null : asDate;
    }

    const fallback = Date.parse(trimmed.replace(" ", "T"));
    return Number.isNaN(fallback) ? null : new Date(fallback);
  };

  const isBefore = (left: Date | null, right: Date | null) =>
    Boolean(left && right && left.getTime() < right.getTime());

  const isAfter = (left: Date | null, right: Date | null) =>
    Boolean(left && right && left.getTime() > right.getTime());

  const proposalStartAt = parseChronologyDate(proposalStart);
  const proposalEndAt = parseChronologyDate(proposalEnd);
  const sessionStartAt = parseChronologyDate(sessionStart);
  const bidStartAt = parseChronologyDate(bidStart);

  if (proposalStart && sessionStart && proposalStart === sessionStart) {
    fields.sessao_inicio = emptyField();
    warnings.push("Sessao rejeitada porque coincidia com inicio de propostas.");
  }

  if (bidStart && sessionStart && bidStart !== sessionStart) {
    warnings.push("Sessao e lances possuem valores diferentes; conferir divergencia textual.");
  }

  if (!fields.sessao_inicio.value && proposalEnd) {
    warnings.push("session_date_missing: sessão pública não identificada com segurança; fim de propostas mantido apenas como prazo de proposta.");
  }

  if (isAfter(proposalStartAt, proposalEndAt)) {
    warnings.push("chronology_invalid: início de propostas está após o fim de propostas; manter revisão manual.");
  }

  if (isBefore(sessionStartAt, proposalStartAt)) {
    warnings.push("chronology_invalid: sessão pública encontrada antes do início de propostas; validar marcação temporal.");
  }

  if (isBefore(sessionStartAt, proposalEndAt)) {
    warnings.push("chronology_invalid: sessão pública ocorre antes do fim de propostas; possível confusão entre marcos operacionais.");
  }

  if (isBefore(bidStartAt, proposalEndAt)) {
    warnings.push("chronology_invalid: início de lances ocorre antes do fim de propostas; revisar datas de disputa.");
  }

  if (isAfter(bidStartAt, sessionStartAt)) {
    warnings.push("chronology_attention: lances iniciam após a sessão identificada; revisar contexto de abertura/disputa.");
  }
}

function buildUiSummary(fields: StructuredExtractionResult["fields"], warnings: string[], alerts: BusinessAlert[]) {
  const safe = (key: StructuredFieldKey) => {
    const field = fields[key];
    if (!field.value) {
      return "Não localizado com segurança no edital.";
    }
    const suffix = field.confidence > 0 && field.confidence < 0.6 ? " (conferir no edital)" : "";
    return `${Array.isArray(field.value) ? field.value.join("; ") : field.value}${suffix}`;
  };

  return {
    objeto: safe("objeto"),
    orgao: safe("orgao"),
    valorEstimado: fields.valor_estimado.rawValue || safe("valor_estimado"),
    propostas: `${safe("propostas_inicio")} até ${safe("propostas_fim")}`,
    sessaoLances: `${safe("sessao_inicio")} até ${safe("sessao_fim")}`,
    criterio: safe("criterio_julgamento"),
    plataforma: safe("plataforma"),
    exclusivoMeEpp: safe("exclusivo_me_epp"),
    principaisExigencias: safe("habilitacao_resumo"),
    prazosImportantes: [safe("prazo_execucao"), safe("prazo_vigencia")].filter((item) => !item.startsWith("Não localizado")).join(" | ") || "Não localizado com segurança no edital.",
    alertas: [
      ...(Array.isArray(fields.observacoes_relevantes.value) ? fields.observacoes_relevantes.value : []),
      ...alerts.map((alert) => `${alert.title}: ${alert.message}`),
      ...warnings.filter((warning) => /conflito|divergencia/i.test(warning))
    ]
  };
}

export function extractStructuredEdital(input: StructuredExtractionInput): StructuredExtractionResult {
  const blocks = segmentSemanticBlocks(input.structure);
  const candidates: EvidenceCandidate[] = [];
  const candidateDates: CandidateDate[] = [];

  extractObjectSections(blocks, candidates);
  extractSimpleLabeledFields(blocks, candidates);
  extractDateFields(blocks, candidates, candidateDates);
  extractMoney(blocks, candidates);
  extractBooleansAndAlerts(blocks, candidates);
  extractSummaries(blocks, candidates);
  applyModalityDefaults(blocks, candidates);
  if (input.metadataHints) {
    applyMetadataHints(input.metadataHints, candidates);
  }

  const resolved = resolveFields(candidates);
  const warnings = [...input.structure.quality.warnings, ...resolved.warnings];
  validateChronology(resolved.fields, warnings);
  const alerts = buildBusinessAlerts({
    fields: resolved.fields,
    candidateDates,
    conflicts: resolved.fieldConflicts
  });

  const missingFields = STRUCTURED_FIELD_KEYS.filter((key) => {
    if (!REQUIRED_FIELDS.has(key)) {
      return false;
    }
    return !resolved.fields[key].value;
  });
  const extractedCount = STRUCTURED_FIELD_KEYS.filter((key) => Boolean(resolved.fields[key].value)).length;
  const objectFound = Boolean(resolved.fields.objeto.value);
  const valueFound = Boolean(resolved.fields.valor_estimado.value);
  const dateFound = Boolean(resolved.fields.sessao_inicio.value || resolved.fields.propostas_fim.value || resolved.fields.lances_inicio.value);
  const confidence = Number(
    Math.min(
      0.99,
      (objectFound ? Math.max(0.1, resolved.fields.objeto.confidence) * 0.4 : 0) +
        (valueFound ? Math.max(0.1, resolved.fields.valor_estimado.confidence) * 0.3 : 0) +
        (dateFound
          ? Math.max(
              resolved.fields.sessao_inicio.confidence,
              resolved.fields.propostas_fim.confidence,
              resolved.fields.lances_inicio.confidence,
              0.1
            ) * 0.3
          : 0)
    ).toFixed(3)
  );

  return {
    extractionStatus: missingFields.length === 0 ? "success" : extractedCount > 0 ? "partial" : "failed",
    confidence,
    fields: resolved.fields,
    diagnostics: {
      usedOCR: input.structure.provider === "mistral-ocr",
      pagesRead: input.structure.pages.length,
      conflicts: resolved.conflicts,
      fieldConflicts: resolved.fieldConflicts,
      missingFields,
      warnings,
      alerts,
      candidateDates,
      evidenceLog: resolved.evidenceLog
    },
    uiSummary: buildUiSummary(resolved.fields, warnings, alerts)
  };
}

export function structuredDateToIsoLocal(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}\s+\d{2}:\d{2}$/.test(value)
    ? asIsoLocal(value)
    : null;
}
