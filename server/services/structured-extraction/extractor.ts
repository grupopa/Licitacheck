import { normalizeSearchText } from "@/lib/text";
import { aliasHits, hasAlias } from "@/server/services/structured-extraction/aliases";
import { parseMeEppBoolean } from "@/server/services/structured-extraction/boolean-parser";
import { asIsoLocal, parsePortugueseDates } from "@/server/services/structured-extraction/date-parser";
import type { ParsedDateOccurrence } from "@/server/services/structured-extraction/date-parser";
import { formatMoneyBRL, parseMoneyValues } from "@/server/services/structured-extraction/money-parser";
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
  StructuredFieldKey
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
  "lances_inicio",
  "lances_fim",
  "sessao_inicio",
  "sessao_fim",
  "exclusivo_me_epp",
  "modo_disputa",
  "itens_lotes",
  "prazo_execucao",
  "prazo_vigencia",
  "local_execucao",
  "pagamento_resumo",
  "habilitacao_resumo",
  "observacoes_relevantes"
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

function extractSimpleLabeledFields(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  blocks.forEach((block, index) => {
    const context = windowText(blocks, index, 0, 2);
    const normalized = normalizeSearchText(context);

    const object = textAfterLabel(context, [
      /(?:objeto|objeto da contrata[cç][aã]o|descri[cç][aã]o do objeto)\s*[:\-]\s*(?<value>.+?)(?=\s+(?:valor|crit[eé]rio|per[ií]odo|propostas|lances|uasg|$))/i
    ], 520);
    if (object && object.length >= 20 && hasAlias("objeto", context)) {
      pushCandidate(candidates, {
        field: "objeto",
        value: object,
        sourceText: context,
        page: block.page,
        score: 7,
        label: aliasHits("objeto", context)[0] ?? "objeto",
        reason: "Objeto extraido por label forte e contexto proximo.",
        blockId: block.id
      });
    }

    if (!object) {
      const fallbackObject = context.match(/\b(?<value>(?:contrata[cç][aã]o|aquisi[cç][aã]o|registro\s+de\s+pre[cç]os|fornecimento|presta[cç][aã]o)\s+de\s+.+?)(?=\s+(?:valor|crit[eé]rio|per[ií]odo|propostas|lances|uasg|$))/i)?.groups?.value;
      if (fallbackObject && fallbackObject.length >= 35) {
        pushCandidate(candidates, {
          field: "objeto",
          value: compact(fallbackObject).slice(0, 520),
          sourceText: context,
          page: block.page,
          score: 4,
          label: "fallback objeto por verbo de contratacao",
          reason: "Objeto inferido com baixa prioridade por verbo de contratacao sem label principal.",
          blockId: block.id,
          metadata: {
            fallback: true
          }
        });
      }
    }

    const organ = textAfterLabel(context, [
      /(?:[oó]rg[aã]o|contratante|unidade\s+compradora)\s*[:\-]\s*(?<value>.+?)(?=\s+(?:plataforma|uasg|objeto|processo|compra|valor|crit[eé]rio|$))/i
    ], 180);
    const prefeitura = context.match(/\b(prefeitura municipal de [A-Za-zÀ-ÿ\s]{3,80})\b/i)?.[1];
    const organValue = organ ?? prefeitura;
    if (organValue) {
      pushCandidate(candidates, {
        field: "orgao",
        value: compact(organValue),
        sourceText: context,
        page: block.page,
        score: organ ? 7 : 5,
        label: organ ? "orgao/contratante" : "prefeitura",
        reason: "Orgao localizado em label institucional.",
        blockId: block.id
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

    const criterion = context.match(/\b(?<value>menor\s+pre[cç]o\s+global|menor\s+pre[cç]o\s+por\s+item|menor\s+pre[cç]o\s+por\s+lote|maior\s+desconto|t[eé]cnica\s+e\s+pre[cç]o|menor\s+pre[cç]o)\b/i)?.groups?.value;
    if (criterion && (hasAlias("criterio_julgamento", context) || normalized.includes("julgamento"))) {
      pushCandidate(candidates, {
        field: "criterio_julgamento",
        value: compact(criterion),
        sourceText: context,
        page: block.page,
        score: 7,
        label: "criterio de julgamento",
        reason: "Criterio extraido em contexto de julgamento.",
        blockId: block.id
      });
    }

    if (!criterion && normalized.includes("julgamento")) {
      const fallbackCriterion = context.match(/julgamento.{0,80}\b(?<value>menor\s+pre[cç]o|maior\s+desconto|t[eé]cnica\s+e\s+pre[cç]o)\b/i)?.groups?.value;
      if (fallbackCriterion) {
        pushCandidate(candidates, {
          field: "criterio_julgamento",
          value: compact(fallbackCriterion),
          sourceText: context,
          page: block.page,
          score: 4,
          label: "fallback julgamento",
          reason: "Criterio inferido em frase de julgamento sem label padrao.",
          blockId: block.id,
          metadata: {
            fallback: true
          }
        });
      }
    }

    const platform = context.match(/\b(?<value>compras\.gov\.br(?:\s*\/\s*comprasnet\s*4\.0)?|comprasnet(?:\s*4\.0)?|bll|bbmnet|licitar digital|portal de compras p[uú]blicas)\b/i)?.groups?.value;
    if (platform) {
      pushCandidate(candidates, {
        field: "plataforma",
        value: compact(platform),
        sourceText: context,
        page: block.page,
        score: 7,
        label: "plataforma",
        reason: "Plataforma eletronica localizada por nome reconhecido.",
        blockId: block.id
      });
    }

    const dispute = context.match(/(?:modo\s+de\s+disputa\s*[:\-]?\s*)?(?<value>aberto\s+e\s+fechado|aberto|fechado|dispensa\s+com\s+lances)\b/i)?.groups?.value;
    if (dispute && (normalized.includes("modo de disputa") || normalized.includes("lances"))) {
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
    }
  });
}

function classifyDateWindow(context: string): "proposal" | "bid" | "session" | null {
  const normalized = normalizeSearchText(context);
  const hasProposal = /(periodo de propostas|recebimento de propostas|envio de propostas|cadastro de propostas|propostas)/i.test(normalized);
  const hasBid = /(periodo de lances|etapa de lances|lances|inicio da disputa|periodo de disputa|disputa)/i.test(normalized);
  const hasSession = /(sessao publica|abertura da sessao|data da sessao)/i.test(normalized);

  if (hasBid) {
    return "bid";
  }
  if (hasProposal) {
    return "proposal";
  }
  if (hasSession) {
    return "session";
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

function extractDateFields(blocks: SemanticBlock[], candidates: EvidenceCandidate[], candidateDates: CandidateDate[]) {
  blocks.forEach((block, index) => {
    const context = windowText(blocks, index, 0, 2);
    const dates = parsePortugueseDates(context);
    if (dates.length === 0) {
      return;
    }
    const contextType = classifyDateWindow(block.rawText) ?? classifyDateWindow(context);
    const label = contextType === "bid" ? "periodo de lances/disputa" : contextType === "proposal" ? "periodo de propostas" : contextType === "session" ? "sessao publica" : null;
    const labelIndex =
      contextType === "bid"
        ? firstLabelIndex(context, [/per[ií]odo\s+de\s+lances/i, /etapa\s+de\s+lances/i, /per[ií]odo\s+de\s+disputa/i, /in[ií]cio\s+da\s+disputa/i])
        : contextType === "proposal"
          ? firstLabelIndex(context, [/per[ií]odo\s+de\s+propostas/i, /recebimento\s+de\s+propostas/i, /envio\s+de\s+propostas/i, /cadastro\s+de\s+propostas/i])
          : contextType === "session"
            ? firstLabelIndex(context, [/sess[aã]o\s+p[uú]blica/i, /abertura\s+da\s+sess[aã]o/i, /data\s+da\s+sess[aã]o/i])
            : -1;
    let scopedDates = labelIndex >= 0 ? dates.filter((date) => date.index >= labelIndex) : dates;
    if (contextType === "proposal" && scopedDates.length > 2) {
      scopedDates = scopedDates.slice(0, 2);
    }

    for (const date of dates) {
      const accepted = Boolean(contextType && scopedDates.some((scoped) => isSameDateOccurrence(scoped, date)));
      candidateDates.push({
        raw: date.raw,
        normalized: date.normalized,
        page: block.page,
        context: compact(context).slice(0, 320),
        label,
        accepted,
        reason: !contextType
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
        pushCandidate(candidates, {
          field: "propostas_inicio",
          value: startDate.normalized,
          sourceText: context,
          page: block.page,
          score: singleDateTarget === "start" ? 10 : dates.length >= 2 ? 8 : 5,
          label: "periodo de propostas",
          reason: "Inicio de propostas extraido de bloco rotulado de propostas.",
          blockId: block.id
        });
      }
      if (endDate && singleDateTarget !== "start") {
        pushCandidate(candidates, {
          field: "propostas_fim",
          value: endDate.normalized,
          sourceText: context,
          page: block.page,
          score: singleDateTarget === "end" ? 10 : 7,
          label: "periodo de propostas",
          reason: "Fim de propostas extraido de bloco rotulado de propostas.",
          blockId: block.id
        });
      }
      return;
    }

    if (contextType === "bid") {
      const [start, end] = scopedDates;
      if (start) {
        for (const field of ["lances_inicio", "sessao_inicio"] as const) {
          pushCandidate(candidates, {
            field,
            value: start.normalized,
            sourceText: context,
            page: block.page,
            score: 10,
            label: "periodo de lances",
            reason: field === "sessao_inicio" ? "Sessao competitiva herda inicio do periodo de lances." : "Inicio de lances extraido do bloco de lances.",
            blockId: block.id
          });
        }
      }
      if (end) {
        for (const field of ["lances_fim", "sessao_fim"] as const) {
          pushCandidate(candidates, {
            field,
            value: end.normalized,
            sourceText: context,
            page: block.page,
            score: 10,
            label: "periodo de lances",
            reason: field === "sessao_fim" ? "Sessao competitiva herda fim do periodo de lances." : "Fim de lances extraido do bloco de lances.",
            blockId: block.id
          });
        }
      }
      return;
    }

    for (const session of scopedDates) {
      const headerLikeSession = /^(preg[aã]o|edital|dispensa)\b/i.test(normalizeSearchText(block.rawText)) && /sess[aã]o/i.test(normalizeSearchText(block.rawText));
      pushCandidate(candidates, {
        field: "sessao_inicio",
        value: session.normalized,
        sourceText: context,
        page: block.page,
        score: headerLikeSession ? 4 : 7,
        label: "sessao publica",
        reason: headerLikeSession
          ? "Sessao encontrada em linha com aparencia de cabecalho, com prioridade reduzida."
          : "Sessao extraida de abertura/data da sessao sem bloco de lances.",
        blockId: block.id
      });
    }
  });
}

function extractMoney(blocks: SemanticBlock[], candidates: EvidenceCandidate[]) {
  blocks.forEach((block, index) => {
    const context = windowText(blocks, index, 0, 2);
    if (!hasAlias("valor_estimado", context)) {
      return;
    }
    const normalized = normalizeSearchText(context);
    if (/(valor unitario|preco unitario|valor mensal|mensal)/i.test(normalized) && !/(valor total estimado|valor global|valor total global)/i.test(normalized)) {
      return;
    }
    for (const money of parseMoneyValues(context).filter((value) => value.numeric > 0)) {
      const prefix = normalizeSearchText(context.slice(0, money.index + money.raw.length));
      const nearestTotal = Math.max(
        prefix.lastIndexOf("valor total estimado"),
        prefix.lastIndexOf("valor global estimado"),
        prefix.lastIndexOf("valor total global"),
        prefix.lastIndexOf("valor estimado"),
        prefix.lastIndexOf("valor global")
      );
      const nearestRejected = Math.max(
        prefix.lastIndexOf("valor unitario"),
        prefix.lastIndexOf("preco unitario"),
        prefix.lastIndexOf("valor mensal"),
        prefix.lastIndexOf("valor total do item"),
        prefix.lastIndexOf("valor do item")
      );
      if (nearestRejected > nearestTotal) {
        continue;
      }
      pushCandidate(candidates, {
        field: "valor_estimado",
        value: money.numeric.toFixed(2),
        rawValue: money.raw.toLowerCase().startsWith("r$") ? money.raw : formatMoneyBRL(money.numeric),
        sourceText: context,
        page: block.page,
        score: /anexo|termo de referencia/i.test(normalized) ? 5 : nearestTotal >= 0 ? 8 : 4,
        label: aliasHits("valor_estimado", context)[0] ?? "valor estimado",
        reason: nearestTotal >= 0
          ? "Valor monetario extraido somente em contexto de valor estimado/global."
          : "Valor monetario inferido por fallback em contexto monetario sem label forte.",
        blockId: block.id,
        metadata: {
          cents: money.cents,
          documentRegion: /anexo|termo de referencia/i.test(normalized) ? "annex" : "main_body"
        }
      });
    }
  });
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
      alerts.push("Garantia nao exigida.");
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
      const conflicting = ranked
        .slice(1)
        .filter((candidate) => String(candidate.value) !== String(selected.value))
        .filter((candidate) => Math.abs(candidate.score - selected.score) <= (key.includes("data") || key.includes("sessao") || key.includes("propostas") || key.includes("lances") ? 3 : 2))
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
        evidence: {
          label: selected.label,
          reason: selected.reason,
          method: selected.metadata?.fallback ? "fallback-contextual" : "label-contextual",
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
  const sessionStart = String(fields.sessao_inicio.value || "");
  const bidStart = String(fields.lances_inicio.value || "");

  if (proposalStart && sessionStart && proposalStart === sessionStart) {
    fields.sessao_inicio = emptyField();
    warnings.push("Sessao rejeitada porque coincidia com inicio de propostas.");
  }

  if (bidStart && sessionStart && bidStart !== sessionStart) {
    warnings.push("Sessao e lances possuem valores diferentes; conferir divergencia textual.");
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

  extractSimpleLabeledFields(blocks, candidates);
  extractDateFields(blocks, candidates, candidateDates);
  extractMoney(blocks, candidates);
  extractBooleansAndAlerts(blocks, candidates);
  extractSummaries(blocks, candidates);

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
  const confidence = extractedCount === 0
    ? 0
    : Number((STRUCTURED_FIELD_KEYS.reduce((sum, key) => sum + resolved.fields[key].confidence, 0) / STRUCTURED_FIELD_KEYS.length).toFixed(3));

  return {
    extractionStatus: missingFields.length === 0 ? "success" : extractedCount > 0 ? "partial" : "failed",
    confidence,
    fields: resolved.fields,
    diagnostics: {
      usedOCR: input.structure.provider !== "pdf-parse-text",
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
