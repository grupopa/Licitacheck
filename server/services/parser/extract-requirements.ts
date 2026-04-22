import { normalizeSearchText } from "@/lib/text";
import type { ParsedRequirement } from "@/server/services/parser/types";
import type { TextDocumentStructure } from "@/server/services/parser/types";

function compact(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function classifyRequirement(text: string): ParsedRequirement["category"] {
  const normalized = normalizeSearchText(text);

  if (/(atestado|capacidade tecnica|qualificacao tecnica|cat\b|crea|cau|crq|anvisa|mapa|inmetro|iso\b|fabricante|parceria|certificacao|certificado|alvara sanitario|licenca sanitaria)/i.test(normalized)) {
    return "technical";
  }

  if (/(balanco|patrimonio liquido|capital social|falencia|recuperacao judicial|economico|indices? contabeis?|liquidez|endividamento)/i.test(normalized)) {
    return "economic";
  }

  if (/(cnpj|fgts|cndt|fazenda|regularidade fiscal|certidao|tributos|municipal|estadual|federal)/i.test(normalized)) {
    return "fiscal";
  }

  if (/(habilitacao juridica|contrato social|declaracao|procuracao)/i.test(normalized)) {
    return "legal";
  }

  return "other";
}

export function extractRequirements(document: TextDocumentStructure) {
  const requirements: ParsedRequirement[] = [];
  let activeSection: string | null = null;

  for (const page of document.pages) {
    for (const block of page.blocks) {
      const normalizedBlock = normalizeSearchText(block.text);

      if (
        block.type === "section" &&
        /(habilitacao|qualificacao tecnica|exigencias|condicoes de participacao)/i.test(normalizedBlock)
      ) {
        activeSection = normalizedBlock;
        continue;
      }

      if (block.type === "section" && /(objeto|valor|sessao|julgamento|anexo)/i.test(normalizedBlock)) {
        activeSection = null;
      }

      if (
        activeSection &&
        block.text.length >= 24 &&
        /(crea|cau|crq|crm|anvisa|mapa|inmetro|iso\b|fabricante|parceria|responsavel tecnico|respons[aá]vel t[eé]cnico|alvara sanitario|alvar[aá] sanit[aá]rio|licen[cç]a ambiental|licen[cç]a sanit[aá]ria|certifica[cç][aã]o|atestado de capacidade|qualifica[cç][aã]o t[eé]cnica|equipe t[eé]cnica|profissional habilitado|registro em conselho|balanco|indices? contabeis?)/i.test(normalizedBlock)
      ) {
        const text = compact(block.text);
        const category = classifyRequirement(text);

        requirements.push({
          category,
          title: text.slice(0, 110).replace(/[.;:,]+$/g, ""),
          description: text.slice(0, 420),
          confidence: category === "technical" ? 0.84 : 0.7,
          sourcePage: page.pageNumber,
          sourceTextSnippet: text.slice(0, 420),
          matchedLabel: activeSection,
          extractionMethod: "requirement-section-block-context"
        });
      }
    }

    for (const line of page.lines) {
      const text = compact(line);
      const normalized = normalizeSearchText(text);

      if (
        text.length < 24 ||
        !/(habilitacao|regularidade|qualificacao|atestado|certidao|fgts|cndt|balanco|declaracao|crea|cau|crq|anvisa|mapa|inmetro|iso\b|fabricante|parceria|alvara sanitario|licenca sanitaria|indices? contabeis?)/i.test(normalized)
      ) {
        continue;
      }

      const category = classifyRequirement(text);

      requirements.push({
        category,
        title: text.slice(0, 110).replace(/[.;:,]+$/g, ""),
        description: text.slice(0, 420),
        confidence: category === "other" ? 0.56 : 0.74,
        sourcePage: page.pageNumber,
        sourceTextSnippet: text.slice(0, 420),
        matchedLabel: category,
        extractionMethod: "requirement-keyword-context"
      });
    }
  }

  const seen = new Set<string>();
  const grouped = {
    fiscal: [] as ParsedRequirement[],
    technical: [] as ParsedRequirement[],
    economic: [] as ParsedRequirement[],
    legal: [] as ParsedRequirement[],
    other: [] as ParsedRequirement[]
  };

  for (const requirement of requirements) {
    const key = normalizeSearchText(requirement.title).slice(0, 120);

    if (!key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    grouped[requirement.category].push(requirement);
  }

  return grouped;
}
