import { normalizeSearchText } from "@/lib/text";
import type { ExtractedDocumentPage } from "./types";
import type { DetectedEditalSection } from "./types";

const sectionPatterns: Array<{ key: string; title: string; pattern: RegExp }> = [
  { key: "objeto", title: "Objeto", pattern: /\b(?:do\s+)?objeto\b|\bobjeto da contratacao\b|\bdescricao do objeto\b/i },
  { key: "publicSession", title: "Abertura / Sessao publica", pattern: /\b(?:abertura|sessao publica|inicio da sessao|data da sessao|disputa)\b/i },
  { key: "proposalSubmission", title: "Recebimento de propostas", pattern: /\b(?:recebimento|envio).{0,35}\bpropostas\b|\bpropostas\s+ate\b/i },
  { key: "judgmentCriteria", title: "Criterio de julgamento", pattern: /\bcriterio de julgamento\b|\bmenor preco\b|\bmaior desconto\b/i },
  { key: "disputeMode", title: "Modo de disputa", pattern: /\bmodo de disputa\b|\bdisputa (?:aberto|fechado)\b/i },
  { key: "estimatedValue", title: "Valor estimado", pattern: /\bvalor (?:estimado|de referencia|total estimado)\b/i },
  { key: "habilitation", title: "Habilitacao", pattern: /\b(?:da\s+)?habilitacao\b|\bexigencias de habilitacao\b|\bdocumentos de habilitacao\b/i },
  { key: "legalQualification", title: "Habilitacao juridica", pattern: /\bhabilitacao juridica\b|\bqualificacao juridica\b/i },
  { key: "fiscalRegularity", title: "Regularidade fiscal", pattern: /\bregularidade fiscal\b|\bfiscal e trabalhista\b/i },
  { key: "technicalQualification", title: "Qualificacao tecnica", pattern: /\bqualificacao tecnica\b|\bcapacidade tecnica\b|\batestado tecnico\b/i },
  { key: "economicQualification", title: "Qualificacao economico-financeira", pattern: /\bqualificacao economico.?financeira\b|\bbalanco patrimonial\b/i },
  { key: "commercialProposal", title: "Proposta comercial", pattern: /\bproposta comercial\b|\bproposta de precos\b/i },
  { key: "deliveryDeadline", title: "Prazo de entrega", pattern: /\bprazo de entrega\b|\bprazo de execucao\b/i },
  { key: "deliveryLocation", title: "Local de entrega", pattern: /\blocal de entrega\b|\blocal de execucao\b/i },
  { key: "contractorObligations", title: "Obrigacoes da contratada", pattern: /\bobrigacoes da contratada\b/i },
  { key: "termsOfReference", title: "Termo de referencia", pattern: /\btermo de referencia\b/i },
  { key: "technicalSpecs", title: "Especificacoes tecnicas", pattern: /\bespecificacoes tecnicas\b|\bdescricao tecnica\b/i },
  { key: "items", title: "Itens / lote / grupo", pattern: /\b(?:itens|lotes|grupo)\b|\bcatmat\b|\bcatser\b/i },
  { key: "sanctions", title: "Sancoes", pattern: /\bsancoes\b|\bpenalidades\b/i },
  { key: "clarifications", title: "Impugnacao / esclarecimentos", pattern: /\bimpugnacao\b|\besclarecimentos\b/i },
  { key: "contractDraft", title: "Minuta de contrato", pattern: /\bminuta de contrato\b|\bcontrato\b/i }
];

const headingPrefix = /^(?:\d+(?:\.\d+)*\s*[-.)]?\s*|clausula\s+\w+\s*[-–]?\s*)?(?:d[ao]s?\s+)?/i;

function looksLikeHeading(line: string) {
  const trimmed = line.trim();
  if (trimmed.length < 4 || trimmed.length > 180) {
    return false;
  }
  return headingPrefix.test(trimmed) || /^[A-ZÀ-Ý0-9 .:/()_-]{8,}$/.test(trimmed);
}

export function detectSectionHints(text: string) {
  const normalized = normalizeSearchText(text);
  return sectionPatterns
    .filter((section) => section.pattern.test(normalized))
    .map((section) => section.key);
}

export function detectEditalSections(pages: ExtractedDocumentPage[]): DetectedEditalSection[] {
  const fullText = pages.map((page) => page.cleanText || page.normalizedText).join("\n\n");
  const pageOffsets = new Map<number, number>();
  let offset = 0;
  for (const page of pages) {
    pageOffsets.set(page.pageNumber, offset);
    offset += (page.cleanText || page.normalizedText).length + 2;
  }

  const found: DetectedEditalSection[] = [];
  const seen = new Set<string>();

  for (const page of pages) {
    const pageText = page.cleanText || page.normalizedText;
    const lines = pageText.split("\n").filter(Boolean);
    let lineOffset = 0;

    for (const line of lines) {
      const normalizedLine = normalizeSearchText(line);
      for (const section of sectionPatterns) {
        if (seen.has(section.key) || !section.pattern.test(normalizedLine)) {
          continue;
        }
        const isHeading = looksLikeHeading(line);
        const startIndex = (pageOffsets.get(page.pageNumber) ?? 0) + lineOffset;
        const preview = fullText.slice(startIndex, startIndex + 700).replace(/\s+/g, " ").trim();
        found.push({
          key: section.key,
          title: line.trim() || section.title,
          startPage: page.pageNumber,
          startIndex,
          textPreview: preview,
          confidence: isHeading ? 0.86 : 0.62
        });
        seen.add(section.key);
      }
      lineOffset += line.length + 1;
    }
  }

  return found
    .sort((left, right) => left.startIndex - right.startIndex)
    .map((section, index, sections) => {
      const next = sections[index + 1];
      return {
        ...section,
        endPage: next ? Math.max(section.startPage, next.startPage) : undefined,
        endIndex: next?.startIndex
      };
    });
}
