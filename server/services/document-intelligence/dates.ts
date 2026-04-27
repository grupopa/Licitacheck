import type { ExtractedDocumentPage } from "./types";
import type { ExtractedCriticalDate, ExtractedCriticalDates } from "./types";

const datePattern = /(\d{1,2}\/\d{1,2}\/\d{2,4})(?:\s*(?:as|às|-)?\s*(\d{1,2}:\d{2}))?/gi;

const classifiers: Array<{ type: string; priority: number; confidence: number; pattern: RegExp }> = [
  { type: "proposalSubmissionEnd", priority: 1, confidence: 0.94, pattern: /\b(?:data\s*)?(?:fim|limite|encerramento).{0,55}\b(?:recebimento|envio)?.{0,35}\bpropostas\b|\brecebimento das propostas ate\b|\benvio de propostas ate\b/i },
  { type: "publicSession", priority: 3, confidence: 0.9, pattern: /\babertura da sess[aã]o p[uú]blica\b|\bsess[aã]o p[uú]blica\b|\bin[ií]cio da sess[aã]o\b|\bdata da sess[aã]o\b/i },
  { type: "publicSession", priority: 3, confidence: 0.72, pattern: /^\s*dia\s+\d{1,2}\/\d{1,2}\/\d{2,4}\s+(?:as|às)\s+\d{1,2}:\d{2}\b/i },
  { type: "disputeStart", priority: 4, confidence: 0.88, pattern: /\binicio da disputa\b|\bdata da disputa\b|\blances\b/i },
  { type: "openingDate", priority: 5, confidence: 0.78, pattern: /\bdata de abertura\b|\babertura\b/i },
  { type: "proposalSubmissionStart", priority: 8, confidence: 0.82, pattern: /\b(?:data\s*)?inicio.{0,45}\b(?:recebimento|envio)?.{0,35}\bpropostas\b/i },
  { type: "clarificationDeadline", priority: 6, confidence: 0.76, pattern: /\besclarecimento/i },
  { type: "impugnationDeadline", priority: 6, confidence: 0.76, pattern: /\bimpugnacao/i },
  { type: "deliveryDeadline", priority: 7, confidence: 0.62, pattern: /\bprazo de entrega\b|\bentrega em ate\b|\bdias corridos\b/i }
];

function parseBrDate(date: string, time?: string) {
  const [day, month, year] = date.split("/").map((part) => Number.parseInt(part, 10));
  if (!day || !month || !year) {
    return undefined;
  }
  const fullYear = year < 100 ? 2000 + year : year;
  const normalizedTime = time ?? "00:00";
  return `${fullYear.toString().padStart(4, "0")}-${month.toString().padStart(2, "0")}-${day
    .toString()
    .padStart(2, "0")}T${normalizedTime}:00`;
}

function classifyContext(context: string) {
  return classifiers.find((classifier) => classifier.pattern.test(context));
}

export function extractCriticalDates(pages: ExtractedDocumentPage[]): ExtractedCriticalDates {
  const candidates: ExtractedCriticalDate[] = [];

  for (const page of pages) {
    const text = page.cleanText || page.normalizedText;
    for (const match of text.matchAll(datePattern)) {
      const value = match[0].trim();
      const index = match.index ?? 0;
      const labelStart = Math.max(
        0,
        text.lastIndexOf("\n", index - 1) + 1,
        text.lastIndexOf(".", index - 1) + 1,
        index - 120
      );
      const labelContext = text.slice(labelStart, index + value.length + 20).replace(/\s+/g, " ").trim();
      const context = text.slice(Math.max(0, index - 120), index + value.length + 120).replace(/\s+/g, " ").trim();
      const classifier = classifyContext(labelContext);

      if (!classifier) {
        continue;
      }

      candidates.push({
        label: labelContext.slice(0, 110),
        value,
        normalizedDateTime: parseBrDate(match[1] ?? "", match[2]),
        type: classifier.type,
        sourcePage: page.pageNumber,
        confidence: classifier.confidence,
        context
      });
    }
  }

  const priorityFor = (candidate: ExtractedCriticalDate) =>
    classifiers.find((classifier) => classifier.type === candidate.type)?.priority ?? 99;
  const operationalDate = candidates
    .filter((candidate) => candidate.type !== "proposalSubmissionStart")
    .sort((left, right) => priorityFor(left) - priorityFor(right) || right.confidence - left.confidence)[0];
  const fallbackOperational = operationalDate ?? candidates.sort((left, right) => priorityFor(left) - priorityFor(right))[0];
  const dateValues = new Set(candidates.map((candidate) => `${candidate.type}:${candidate.normalizedDateTime ?? candidate.value}`));
  const warnings: string[] = [];

  if (candidates.length === 0) {
    warnings.push("Nenhuma data critica classificada deterministicamente.");
  }
  if (dateValues.size > 1 && candidates.length > 1) {
    warnings.push("Multiplas datas criticas encontradas; data operacional escolhida por prioridade.");
  }
  if (fallbackOperational?.type === "proposalSubmissionStart") {
    warnings.push("Somente inicio de propostas foi encontrado; nao usar como prazo final sem revisao.");
  }

  return {
    candidates,
    operationalDate: fallbackOperational,
    warnings
  };
}
