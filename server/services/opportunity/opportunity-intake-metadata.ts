import { normalizeSearchText } from "@/lib/text";

type OpportunityIntakeMetadataInput = {
  caseName?: string;
  agency?: string;
  editalNumber?: string;
  sessionDate?: string;
  notes?: string;
  editalText?: string;
  termText?: string;
  fileNames?: string[];
};

export type OpportunityIntakeMetadata = {
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: string;
  notes?: string;
  inferredAgency: string | null;
  inferredEditalNumber: string | null;
  inferredSessionDate: string | null;
  inferredObject: string | null;
};

const DEFAULT_CASE_NAME = "Leitura automatica de edital";
const DEFAULT_AGENCY = "Orgao em identificacao";
const DEFAULT_EDITAL_NUMBER = "Em identificacao";
const DERIVED_CASE_PREFIX_PATTERN = /^(participacao|leitura|oportunidade)\b/i;
const WEAK_CASE_SUFFIX_PATTERN =
  /(?:\.{4,}|_{4,}|-{4,}|item\s+\d+\s*-\s*\d+|sumario|em identificacao)/i;

const AGENCY_PATTERNS = [
  /prefeitura municipal de [^\n.;]{4,120}/i,
  /camara municipal de [^\n.;]{4,120}/i,
  /tribunal de justica [^\n.;]{0,120}/i,
  /tribunal regional [^\n.;]{0,140}/i,
  /tribunal superior [^\n.;]{0,120}/i,
  /secretaria [^\n.;]{4,140}/i,
  /ministerio [^\n.;]{4,140}/i,
  /governo do estado [^\n.;]{4,140}/i,
  /universidade [^\n.;]{4,140}/i,
  /instituto federal [^\n.;]{4,140}/i,
  /policia militar [^\n.;]{4,140}/i,
  /hospital [^\n.;]{4,140}/i
] as const;

const EDITAL_PATTERNS = [
  /edital\s*(?:n[.oº°-]*\s*)?([a-z]{0,6}[-/\s]*\d{1,4}\/\d{2,4})/i,
  /(?:pregao|concorrencia|dispensa|inexigibilidade|credenciamento|chamamento publico|leilao)(?:\s+eletronico|\s+presencial)?\s*(?:n[.oº°-]*\s*)?([a-z]{0,6}[-/\s]*\d{1,4}\/\d{2,4})/i,
  /\b(?:pe|pregao eletronico|srp|cp)\s*[-/]?\s*(\d{1,4}\/\d{2,4})\b/i
] as const;

const SESSION_PATTERNS = [
  /(?:sessao publica|abertura da sessao|data da sessao|data da disputa|inicio da disputa|disputa|lances)[^0-9\n]{0,50}(\d{2}\/\d{2}\/\d{4})(?:[^0-9]{0,12}(\d{1,2}:\d{2}))?/i,
  /(\d{2}\/\d{2}\/\d{4})(?:\s*(?:as|a partir de|horario)?\s*(\d{1,2}:\d{2}))?[^.\n]{0,70}(?:sessao|disputa|lances)/i
] as const;

const PROPOSAL_END_PATTERNS = [
  /(?:fim de recebimento|fim do recebimento|encerramento|data limite|prazo final|limite para propostas|recebimento d[ae]s propostas ate|envio de propostas ate)[^0-9\n]{0,50}(\d{2}\/\d{2}\/\d{4})(?:[^0-9]{0,12}(\d{1,2}:\d{2}))?/i,
  /(\d{2}\/\d{2}\/\d{4})(?:\s*(?:as|às|horario)?\s*(\d{1,2}:\d{2}))?[^.\n]{0,70}(?:fim de recebimento|encerramento|data limite|prazo final|limite para propostas)/i
] as const;

const OBJECT_PATTERNS = [
  /(?:objeto|objeto da licitacao|objeto da contratacao)[:\s-]+([\s\S]{20,260}?)(?:\n{2,}|1\.|2\.|3\.|4\.|5\.|6\.)/i,
  /registro de precos para ([\s\S]{20,220}?)(?:\n{2,}|1\.|2\.|3\.|4\.)/i,
  /contratacao de ([\s\S]{20,220}?)(?:\n{2,}|1\.|2\.|3\.|4\.)/i,
  /aquisicao de ([\s\S]{20,220}?)(?:\n{2,}|1\.|2\.|3\.|4\.)/i
] as const;

const TABLE_OF_CONTENTS_PATTERN = /\.{4,}\s*\d+\s*$/;

function unique(values: string[]) {
  return [...new Set(values)];
}

function cleanInlineText(value: string) {
  return value
    .replace(/\r/g, " ")
    .replace(/\n+/g, " ")
    .replace(/\s+/g, " ")
    .replace(/[;:,.-]\s*$/g, "")
    .trim();
}

function looksLikeTableOfContentsEntry(value: string) {
  return TABLE_OF_CONTENTS_PATTERN.test(cleanInlineText(value));
}

function titleCaseAgency(value: string) {
  return value
    .toLowerCase()
    .split(/\s+/)
    .map((part) =>
      ["de", "do", "da", "dos", "das", "e"].includes(part)
        ? part
        : `${part.slice(0, 1).toUpperCase()}${part.slice(1)}`
    )
    .join(" ");
}

function extractAgency(text: string) {
  const scope = text.slice(0, 5000);

  for (const pattern of AGENCY_PATTERNS) {
    const match = scope.match(pattern);

    if (match?.[0]) {
      return titleCaseAgency(cleanInlineText(match[0]));
    }
  }

  return null;
}

function normalizeEditalNumber(value: string) {
  return cleanInlineText(value).replace(/\s{2,}/g, " ");
}

function extractEditalNumber(text: string, fileNames: string[]) {
  const scope = `${text.slice(0, 6000)}\n${fileNames.join("\n")}`;

  for (const pattern of EDITAL_PATTERNS) {
    const match = scope.match(pattern);

    if (match?.[1]) {
      return normalizeEditalNumber(match[1]);
    }
  }

  return null;
}

function toDateTimeLocalString(datePart: string, timePart?: string | null) {
  const [day, month, year] = datePart.split("/");
  const normalizedTime = timePart && /^\d{1,2}:\d{2}$/.test(timePart) ? timePart.padStart(5, "0") : "09:00";
  return `${year}-${month}-${day}T${normalizedTime}`;
}

function extractSessionDate(text: string) {
  const scope = text.slice(0, 12000);

  for (const pattern of SESSION_PATTERNS) {
    const match = scope.match(pattern);

    if (match?.[1]) {
      return toDateTimeLocalString(match[1], match[2] ?? null);
    }
  }

  for (const pattern of PROPOSAL_END_PATTERNS) {
    const match = scope.match(pattern);

    if (match?.[1]) {
      return toDateTimeLocalString(match[1], match[2] ?? null);
    }
  }

  return null;
}

function extractObject(text: string) {
  const normalized = text.replace(/\r/g, "");
  const lines = normalized
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

  for (let index = 0; index < lines.length; index += 1) {
    const line = lines[index] ?? "";

    if (!/^1\.1\.\s+o objeto/i.test(normalizeSearchText(line))) {
      continue;
    }

    const collected = [line.replace(/^1\.1\.\s*/i, "")];

    for (let cursor = index + 1; cursor < lines.length; cursor += 1) {
      const nextLine = lines[cursor] ?? "";

      if (/^\d+(?:\.\d+){1,3}\s+/.test(nextLine) || looksLikeTableOfContentsEntry(nextLine)) {
        break;
      }

      collected.push(nextLine);

      if (nextLine.endsWith(".") || collected.length >= 5) {
        break;
      }
    }

    const candidate = cleanInlineText(collected.join(" "));

    if (candidate.length >= 20 && !looksLikeTableOfContentsEntry(candidate)) {
      return candidate.slice(0, 220);
    }
  }

  const lineMatch = normalized.match(
    /(?:^|\n)\s*(?:objeto|objeto da licitacao|objeto da contratacao)\s*[:\-]\s*([^\n]{12,220})/i
  );

  if (lineMatch?.[1]) {
    const candidate = cleanInlineText(lineMatch[1]);

    if (candidate.length >= 12 && !looksLikeTableOfContentsEntry(candidate)) {
      return candidate.slice(0, 220);
    }
  }

  for (const pattern of OBJECT_PATTERNS) {
    const match = normalized.match(pattern);

    if (match?.[1]) {
      const candidate = cleanInlineText(match[1]);

      if (candidate.length >= 20 && !looksLikeTableOfContentsEntry(candidate)) {
        return candidate.slice(0, 220);
      }
    }
  }

  return null;
}

function deriveCaseName(input: {
  explicitCaseName?: string;
  inferredObject: string | null;
  inferredEditalNumber: string | null;
  fileNames: string[];
}) {
  if (input.explicitCaseName?.trim()) {
    return input.explicitCaseName.trim();
  }

  if (input.inferredObject) {
    return `Participacao - ${input.inferredObject}`.slice(0, 160);
  }

  if (input.inferredEditalNumber) {
    return `Edital ${input.inferredEditalNumber}`.slice(0, 160);
  }

  const fileStem = input.fileNames
    .map((fileName) => fileName.replace(/\.[a-z0-9]+$/i, ""))
    .find(Boolean);

  if (fileStem) {
    return `Leitura - ${cleanInlineText(fileStem)}`.slice(0, 160);
  }

  return DEFAULT_CASE_NAME;
}

function shouldReplaceExisting(value: string | undefined, placeholders: string[]) {
  if (!value?.trim()) {
    return true;
  }

  const normalized = normalizeSearchText(value);
  return placeholders.some((placeholder) => normalized === normalizeSearchText(placeholder));
}

function countMeaningfulTokens(value: string) {
  return cleanInlineText(value)
    .split(/\s+/)
    .filter((part) => /[a-z0-9]/i.test(part))
    .length;
}

function extractDerivedCaseSuffix(value: string) {
  return cleanInlineText(value).replace(/^(participacao|leitura|oportunidade)\s*[-:]\s*/i, "");
}

function shouldRefreshCaseName(value: string) {
  if (shouldReplaceExisting(value, [DEFAULT_CASE_NAME])) {
    return true;
  }

  const cleaned = cleanInlineText(value);

  if (!DERIVED_CASE_PREFIX_PATTERN.test(cleaned)) {
    return false;
  }

  const suffix = extractDerivedCaseSuffix(cleaned);

  if (!suffix) {
    return true;
  }

  if (suffix === cleaned) {
    return false;
  }

  if (WEAK_CASE_SUFFIX_PATTERN.test(suffix) || looksLikeTableOfContentsEntry(suffix)) {
    return true;
  }

  if (countMeaningfulTokens(suffix) <= 3 || suffix.length < 28) {
    return true;
  }

  return false;
}

function shouldRefreshAgency(value: string) {
  return shouldReplaceExisting(value, [DEFAULT_AGENCY]) || /em identificacao/i.test(value);
}

function shouldRefreshEditalNumber(value: string) {
  return shouldReplaceExisting(value, [DEFAULT_EDITAL_NUMBER]) || /em identificacao/i.test(value);
}

export function deriveOpportunityIntakeMetadata(
  input: OpportunityIntakeMetadataInput
): OpportunityIntakeMetadata {
  const combinedText = [input.editalText, input.termText].filter(Boolean).join("\n");
  const fileNames = unique((input.fileNames ?? []).filter(Boolean));
  const inferredAgency = extractAgency(combinedText);
  const inferredEditalNumber = extractEditalNumber(combinedText, fileNames);
  const inferredSessionDate = extractSessionDate(combinedText);
  const inferredObject = extractObject(combinedText);

  const caseName = deriveCaseName({
    explicitCaseName: input.caseName,
    inferredObject,
    inferredEditalNumber,
    fileNames
  });

  const agency =
    input.agency?.trim() ||
    inferredAgency ||
    DEFAULT_AGENCY;

  const editalNumber =
    input.editalNumber?.trim() ||
    inferredEditalNumber ||
    DEFAULT_EDITAL_NUMBER;

  const sessionDate =
    input.sessionDate?.trim() ||
    inferredSessionDate ||
    new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString().slice(0, 16);

  return {
    caseName,
    agency,
    editalNumber,
    sessionDate,
    notes: input.notes?.trim() || undefined,
    inferredAgency,
    inferredEditalNumber,
    inferredSessionDate,
    inferredObject
  };
}

export function mergeOpportunityMetadataWithExisting(input: {
  caseName: string;
  agency: string;
  editalNumber: string;
  sessionDate: Date;
  notes?: string | null;
  editalText?: string;
  termText?: string;
  fileNames?: string[];
}) {
  const inferred = deriveOpportunityIntakeMetadata({
    notes: input.notes ?? undefined,
    editalText: input.editalText,
    termText: input.termText,
    fileNames: input.fileNames
  });

  const refreshCaseName = shouldRefreshCaseName(input.caseName);
  const refreshAgency = shouldRefreshAgency(input.agency);
  const refreshEditalNumber = shouldRefreshEditalNumber(input.editalNumber);
  const refreshSessionDate =
    Boolean(inferred.inferredSessionDate) && (refreshAgency || refreshEditalNumber || refreshCaseName);

  return {
    caseName: refreshCaseName ? inferred.caseName : input.caseName,
    agency: refreshAgency && inferred.inferredAgency ? inferred.agency : input.agency,
    editalNumber:
      refreshEditalNumber && inferred.inferredEditalNumber ? inferred.editalNumber : input.editalNumber,
    sessionDate: refreshSessionDate ? new Date(inferred.sessionDate) : input.sessionDate
  };
}
