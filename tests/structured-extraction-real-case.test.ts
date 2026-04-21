import { describe, expect, it } from "vitest";

import { detectTextBlocks } from "@/server/services/pdf/extract-text";
import { parseDocumentStructure } from "@/server/services/parser/parse-document";
import type { TextDocumentStructure } from "@/server/services/parser/types";
import type { StructuredExtractionResult } from "@/server/services/structured-extraction/types";

function structureFromPages(pages: string[]): TextDocumentStructure {
  const normalizedPages = pages.map((text, index) => ({
    pageNumber: index + 1,
    text: text.trim(),
    lines: text.split("\n").map((line) => line.trim()).filter(Boolean),
    blocks: detectTextBlocks(text.split("\n").map((line) => line.trim()).filter(Boolean))
  }));

  return {
    provider: "pdf-parse-text",
    providerRequestId: null,
    rawText: pages.join("\n"),
    fullText: pages.join("\n").trim(),
    normalizedText: pages.join("\n").trim(),
    pages: normalizedPages,
    quality: {
      textQuality: "HIGH",
      requiresOcr: false,
      characterDensity: 80,
      readableWordPercentage: 0.95,
      brokenEncodingPercentage: 0,
      textLength: pages.join("\n").length,
      pageCount: pages.length,
      warnings: []
    },
    readingOrder: normalizedPages.flatMap((page) => page.lines)
  };
}

const realCase = structureFromPages([
  `
  PREFEITURA MUNICIPAL DE UBERLÂNDIA
  SECRETARIA MUNICIPAL DE SAÚDE
  AVISO DE DISPENSA ELETRÔNICA 132/2026
  Processo Administrativo nº 132/2026
  Compra ComprasGov nº 127/2026
  UASG: 926922
  Órgão: Prefeitura Municipal de Uberlândia
  Plataforma: Compras.gov.br / Comprasnet 4.0
  OBJETO: Contratação de serviços de serralheria para adaptação em camas hospitalares, compreendendo a confecção e instalação de extensores metálicos, em atendimento à Secretaria Municipal de Saúde.
  Valor total estimado: R$ 25.000,00
  Critério de julgamento: Menor preço global
  Participação exclusiva para ME/EPP.
  Período de propostas: de 22/04/2026 às 08:00h até 24/04/2026 às 18:00h.
  Uma rotina operacional menciona 22/04/2026 às 05:00 sem relação com sessão.
  Período de lances: de 27/04/2026 às 10:30h até 27/04/2026 às 16:30h.
  Modo de disputa: aberto.
  HABILITAÇÃO
  Será exigida habilitação jurídica, regularidade fiscal e trabalhista e SICAF.
  `
]);

describe("structured edital extraction real acceptance case", () => {
  it("extracts critical fields and never promotes proposal or loose time to session", () => {
    const parsed = parseDocumentStructure({
      documentId: "uberlandia-real-case",
      structure: realCase
    });
    const structured = parsed.structuredExtraction as StructuredExtractionResult;

    expect(structured.fields.tipo_procedimento.value).toMatch(/Dispensa Eletr/i);
    expect(structured.fields.numero_processo.value).toBe("132/2026");
    expect(structured.fields.numero_compra.value).toBe("127/2026");
    expect(structured.fields.uasg.value).toBe("926922");
    expect(structured.fields.orgao.value).toMatch(/Prefeitura Municipal de Uberlândia/i);
    expect(structured.fields.objeto.value).toContain("Contratação de serviços de serralheria");
    expect(structured.fields.valor_estimado.rawValue).toBe("R$ 25.000,00");
    expect(structured.fields.criterio_julgamento.value).toMatch(/Menor preço global/i);
    expect(structured.fields.plataforma.value).toMatch(/Compras.gov.br/i);
    expect(structured.fields.propostas_inicio.value).toBe("2026-04-22 08:00");
    expect(structured.fields.propostas_fim.value).toBe("2026-04-24 18:00");
    expect(structured.fields.lances_inicio.value).toBe("2026-04-27 10:30");
    expect(structured.fields.lances_fim.value).toBe("2026-04-27 16:30");
    expect(structured.fields.sessao_inicio.value).toBe("2026-04-27 10:30");
    expect(structured.fields.sessao_fim.value).toBe("2026-04-27 16:30");
    expect(structured.fields.exclusivo_me_epp.value).toBe("Sim");
    expect(structured.fields.sessao_inicio.value).not.toBe("2026-04-22 05:00");
    expect(parsed.fields.session_datetime?.normalizedValue).toBe("2026-04-27T10:30");
  });
});
