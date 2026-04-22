import { normalizeSearchText } from "@/lib/text";
import type { SemanticBlock } from "@/server/services/structured-extraction/types";
import type { TextDocumentStructure } from "@/server/services/parser/types";

const HEADING_PATTERN =
  /^(?:\d+(?:\.\d+)*\s*[-.)]?\s*)?(OBJETO|DO OBJETO|TERMO DE REFER[ÊE]NCIA|VALOR|PROPOSTAS?|RECEBIMENTO DAS PROPOSTAS|LANCES?|DISPUTA|SESS[AÃ]O|SESS[AÃ]O P[ÚU]BLICA|HABILITA[CÇ][AÃ]O|QUALIFICA[CÇ][AÃ]O T[EÉ]CNICA|VIG[EÊ]NCIA|EXECU[CÇ][AÃ]O|PRAZO|ENTREGA|PAGAMENTO|CRIT[EÉ]RIO|JULGAMENTO|IMPUGNA[CÇ][AÃ]O|ESCLARECIMENTOS?|ITENS?|LOTES?|LOCAL)\b/i;

function compact(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function isHeading(line: string) {
  const letters = line.replace(/[^A-Za-zÀ-ÿ]/g, "");
  const uppercaseRatio = letters.length > 0 ? letters.replace(/[^A-ZÀ-Ý]/g, "").length / letters.length : 0;
  const normalized = normalizeSearchText(line);
  return line.length <= 160 && (HEADING_PATTERN.test(line) || HEADING_PATTERN.test(normalized) || (letters.length >= 5 && uppercaseRatio >= 0.78));
}

function makeBlock(input: {
  id: string;
  page: number;
  text: string;
  heading: string | null;
  blockType: SemanticBlock["blockType"];
  position: number;
}): SemanticBlock {
  const rawText = compact(input.text);
  const normalizedText = normalizeSearchText(rawText);
  return {
    id: input.id,
    heading: input.heading,
    page: input.page,
    rawText,
    normalizedText,
    normalizedTextNoAccents: normalizedText,
    uppercaseText: rawText.toUpperCase(),
    blockType: input.blockType,
    position: input.position
  };
}

export function segmentSemanticBlocks(structure: TextDocumentStructure): SemanticBlock[] {
  const blocks: SemanticBlock[] = [];
  let currentHeading: string | null = null;
  let position = 0;

  for (const page of structure.pages) {
    for (const line of page.lines) {
      const text = compact(line);
      if (!text) {
        continue;
      }
      if (isHeading(text)) {
        currentHeading = text;
      }
      blocks.push(makeBlock({
        id: `p${page.pageNumber}-l${position}`,
        page: page.pageNumber,
        text,
        heading: currentHeading,
        blockType: "line",
        position: position++
      }));
    }

    for (const block of page.blocks) {
      if (!block.text.trim()) {
        continue;
      }
      blocks.push(makeBlock({
        id: `p${page.pageNumber}-b${position}`,
        page: page.pageNumber,
        text: block.text,
        heading: block.type === "section" || block.type === "title" ? block.text : currentHeading,
        blockType: block.type,
        position: position++
      }));
    }
  }

  return blocks;
}
