import { describe, expect, it } from "vitest";

import { detectTextBlocks } from "@/server/services/pdf/extract-text";
import { parseDocumentStructure } from "@/server/services/parser/parse-document";
import type { TextDocumentStructure } from "@/server/services/parser/types";
import { validateTextQuality } from "@/server/services/parser/validate-text";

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

const edital = structureFromPages([
  `
  PREFEITURA MUNICIPAL DE SANTOS
  Modalidade: Pregao Eletronico
  Edital n 009/2026
  Processo Administrativo n 12345/2026
  Objeto: Contratacao de empresa especializada para manutencao de ar condicionado.
  Abertura da sessao publica: 28/04/2026 as 09:00
  Recebimento de propostas ate 27/04/2026 as 18:00
  Criterio de julgamento: menor preco por item
  Valor total estimado: R$ 125.000,00
  Modo de disputa: aberto e fechado
  Plataforma: Compras.gov.br
  Participação exclusiva para ME/EPP
  Item 1 aparelho tipo split valor unitario R$ 1.250,00
  `
]);

describe("document parser regressions", () => {
  it("returns the same core fields when the same edital is parsed twice", () => {
    const first = parseDocumentStructure({ documentId: "doc-1", structure: edital, parsedAt: new Date("2026-04-20T10:00:00Z") });
    const second = parseDocumentStructure({ documentId: "doc-1", structure: edital, parsedAt: new Date("2026-04-20T10:00:00Z") });

    expect(first.fields.session_datetime).toEqual(second.fields.session_datetime);
    expect(first.fields.estimated_total_value).toEqual(second.fields.estimated_total_value);
    expect(first.fields.notice_number).toEqual(second.fields.notice_number);
  });

  it("distinguishes session date from proposal deadline", () => {
    const parsed = parseDocumentStructure({ documentId: "doc-1", structure: edital });

    expect(parsed.fields.session_datetime?.normalizedValue).toBe("2026-04-28T09:00");
    expect(parsed.fields.proposal_deadline?.normalizedValue).toBe("2026-04-27T18:00");
    expect(parsed.fields.session_datetime?.normalizedValue).not.toBe(parsed.fields.proposal_deadline?.normalizedValue);
    expect(parsed.fields.dispute_mode?.normalizedValue).toBe("aberto e fechado");
    expect(parsed.fields.platform?.normalizedValue).toContain("Compras.gov.br");
    expect(parsed.fields.exclusive_me_epp?.normalizedValue).toBe("Sim");
    expect(parsed.fields.divided_items?.normalizedValue).toBe("Sim");
  });

  it("classifies proposal start, proposal end and session date by context", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-real-date-context",
      structure: structureFromPages([
        `
        PREGAO ELETRONICO N 12/2026
        OBJETO: Contratacao de servicos de apoio operacional.
        Inicio de recebimento de propostas: 22/04/2026 às 05:00
        Fim de recebimento de propostas: 23/04/2026 às 23:59
        Abertura da sessao publica: 24/04/2026 às 09:00
        Valor total estimado: R$ 90.000,00
        `
      ])
    });

    expect(parsed.fields.proposal_start?.normalizedValue).toBe("2026-04-22T05:00");
    expect(parsed.audit.proposal_start?.selectedCandidate?.dateContextType).toBe("INICIO_PROPOSTAS");
    expect(parsed.fields.proposal_deadline?.normalizedValue).toBe("2026-04-23T23:59");
    expect(parsed.audit.proposal_deadline?.selectedCandidate?.dateContextType).toBe("FIM_PROPOSTAS");
    expect(parsed.fields.session_datetime?.normalizedValue).toBe("2026-04-24T09:00");
    expect(parsed.audit.session_datetime?.selectedCandidate?.dateContextType).toBe("DATA_SESSAO");
    expect(parsed.fields.session_datetime?.normalizedValue).not.toBe(parsed.fields.proposal_start?.normalizedValue);
  });

  it("never promotes proposal start to session when no session is present", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-no-session-start",
      structure: structureFromPages([
        `
        PREGAO ELETRONICO N 13/2026
        Inicio de recebimento de propostas: 22/04/2026 às 05:00
        Data limite para envio de propostas: 23/04/2026 às 18:00
        Valor total estimado: R$ 40.000,00
        `
      ])
    });

    expect(parsed.fields.proposal_start?.normalizedValue).toBe("2026-04-22T05:00");
    expect(parsed.fields.proposal_deadline?.normalizedValue).toBe("2026-04-23T18:00");
    expect(parsed.fields.session_datetime?.status).toBe("missing");
  });

  it("distinguishes total estimated value from unit price", () => {
    const parsed = parseDocumentStructure({ documentId: "doc-1", structure: edital });

    expect(parsed.fields.estimated_total_value?.normalizedValue).toBe(12_500_000);
    expect(parsed.fields.estimated_total_value?.sourceTextSnippet).toContain("Valor total estimado");
  });

  it("keeps ambiguous values flagged instead of forcing a final value", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-2",
      structure: structureFromPages([
        `
        Edital n 10/2026
        Sessao publica: 10/05/2026 as 09:00
        Sessao publica: 11/05/2026 as 09:00
        Valor total estimado: R$ 100.000,00
        `
      ])
    });

    expect(parsed.fields.session_datetime?.status).toBe("ambiguous");
    expect(parsed.fields.session_datetime?.displayValue).toBe("Ambiguo");
    expect(parsed.ambiguities.some((item) => item.field === "session_datetime")).toBe(true);
  });

  it("uses page-aware blocks and keeps page evidence for every extracted core field", () => {
    const parsed = parseDocumentStructure({ documentId: "doc-pages", structure: edital });

    expect(parsed.structure.pages[0]?.blocks.length).toBeGreaterThan(0);

    for (const key of ["notice_number", "process_number", "session_datetime", "proposal_deadline", "estimated_total_value"] as const) {
      expect(parsed.fields[key]?.status).toBe("extracted");
      expect(parsed.fields[key]?.sourcePage).toBe(1);
      expect(parsed.fields[key]?.sourceTextSnippet.length).toBeGreaterThan(0);
    }
  });

  it("does not mix session date with vigencia or other unrelated dates", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-dates",
      structure: structureFromPages([
        `
        EDITAL N 77/2026
        PROCESSO N 555/2026
        Vigencia contratual: 01/06/2026 a 01/06/2027
        Recebimento de propostas ate as 05/05/2026 18:00
        Abertura da sessao publica: 06/05/2026 as 10:30
        Valor total estimado: R$ 80.000,00
        `
      ])
    });

    expect(parsed.fields.session_datetime?.normalizedValue).toBe("2026-05-06T10:30");
    expect(parsed.fields.proposal_deadline?.normalizedValue).toBe("2026-05-05T18:00");
    expect(parsed.fields.session_datetime?.normalizedValue).not.toBe("2026-06-01T00:00");
  });

  it("rejects unit and monthly values when extracting estimated total value", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-values",
      structure: structureFromPages([
        `
        EDITAL N 88/2026
        PROCESSO N 999/2026
        Abertura da sessao publica: 12/05/2026 as 09:00
        Recebimento de propostas ate as 11/05/2026 18:00
        Item 1 valor unitario R$ 90,00 valor mensal R$ 900,00
        Valor global estimado da contratacao: R$ 11.100,00
        `
      ])
    });

    expect(parsed.fields.estimated_total_value?.normalizedValue).toBe(1_110_000);
    expect(parsed.fields.estimated_total_value?.sourceTextSnippet).toContain("Valor global estimado");
  });

  it("downranks repeated headers when a body section has stronger context", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-headers",
      structure: structureFromPages([
        `
        Pregao 12/2026 - Sessao publica 01/05/2026 as 08:00
        PREFEITURA MUNICIPAL
        OBJETO
        Contratacao de solucao operacional.
        Abertura da sessao publica: 15/05/2026 as 14:00
        Valor total estimado: R$ 50.000,00
        Pagina 1/2
        `,
        `
        Pregao 12/2026 - Sessao publica 01/05/2026 as 08:00
        HABILITACAO
        Regularidade fiscal perante fazenda federal.
        Recebimento de propostas ate as 14/05/2026 18:00
        Pagina 2/2
        `
      ])
    });

    expect(parsed.fields.session_datetime?.normalizedValue).toBe("2026-05-15T14:00");
    expect(parsed.fields.session_datetime?.sourcePage).toBe(1);
  });

  it("marks estimated value ambiguous when two total values have similar context", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-ambiguous-value",
      structure: structureFromPages([
        `
        EDITAL N 12/2026
        PROCESSO N 12/2026
        Abertura da sessao publica: 20/05/2026 as 09:00
        Recebimento de propostas ate as 19/05/2026 18:00
        Valor total estimado: R$ 100.000,00
        Valor global estimado: R$ 105.000,00
        `
      ])
    });

    expect(parsed.fields.estimated_total_value?.status).toBe("ambiguous");
    expect(parsed.fields.estimated_total_value?.displayValue).toBe("Ambiguo");
    expect(parsed.ambiguities.some((item) => item.field === "estimated_total_value")).toBe(true);
  });

  it("prefers main edital fields over repeated annex values", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-annex",
      structure: structureFromPages([
        `
        EDITAL N 45/2026
        PROCESSO N 123/2026
        OBJETO
        Contratacao de servicos continuados de suporte operacional.
        ABERTURA DA SESSAO PUBLICA
        Abertura da sessao publica: 22/05/2026 as 09:00
        RECEBIMENTO DE PROPOSTAS
        Recebimento de propostas ate as 21/05/2026 18:00
        VALOR ESTIMADO
        Valor total estimado: R$ 220.000,00
        `,
        `
        ANEXO I - TERMO DE REFERENCIA
        EDITAL N 99/2025
        PROCESSO N 999/2025
        Sessao publica: 01/01/2025 as 08:00
        Valor total estimado do termo de referencia anterior: R$ 999.000,00
        `
      ])
    });

    expect(parsed.fields.notice_number?.normalizedValue).toBe("45/2026");
    expect(parsed.fields.process_number?.normalizedValue).toBe("123/2026");
    expect(parsed.fields.session_datetime?.normalizedValue).toBe("2026-05-22T09:00");
    expect(parsed.fields.estimated_total_value?.normalizedValue).toBe(22_000_000);
    expect(parsed.audit.estimated_total_value?.rejectedAlternatives.some((candidate) => candidate.documentRegion === "annex")).toBe(true);
  });

  it("keeps proposal deadline separate when it is close to session date", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-close-dates",
      structure: structureFromPages([
        `
        EDITAL N 67/2026
        PROCESSO N 456/2026
        RECEBIMENTO DE PROPOSTAS
        Recebimento de propostas ate 30/06/2026 as 08:59
        SESSAO PUBLICA
        Abertura da sessao publica: 30/06/2026 as 09:00
        VALOR ESTIMADO
        Valor global: R$ 75.000,00
        `
      ])
    });

    expect(parsed.fields.proposal_deadline?.normalizedValue).toBe("2026-06-30T08:59");
    expect(parsed.fields.session_datetime?.normalizedValue).toBe("2026-06-30T09:00");
  });

  it("does not promote item pricing map values to estimated total value", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-item-pricing-map",
      structure: structureFromPages([
        `
        EDITAL N 70/2026
        PROCESSO N 700/2026
        VALOR ESTIMADO
        Valor total global: R$ 500.000,00
        PLANILHA DE PRECOS
        Item 1 cadeira valor unitario R$ 350,00 valor total do item R$ 35.000,00
        Item 2 mesa valor mensal R$ 1.200,00
        SESSAO PUBLICA
        Inicio da disputa: 10/07/2026 as 10:00
        RECEBIMENTO DE PROPOSTAS
        Recebimento de propostas ate as 09/07/2026 17:00
        `
      ])
    });

    expect(parsed.fields.estimated_total_value?.normalizedValue).toBe(50_000_000);
    expect(parsed.fields.estimated_total_value?.sourceTextSnippet).toContain("Valor total global");
  });

  it("extracts technical qualification requirements from habilitacao sections", () => {
    const parsed = parseDocumentStructure({
      documentId: "doc-technical-qualification",
      structure: structureFromPages([
        `
        EDITAL N 80/2026
        PROCESSO N 800/2026
        HABILITACAO
        QUALIFICACAO TECNICA
        A licitante devera apresentar atestado de capacidade tecnica com comprovacao de servicos similares.
        Tambem podera ser exigido responsavel tecnico registrado no CREA.
        SESSAO PUBLICA
        Sessao publica: 15/08/2026 as 09:00
        RECEBIMENTO DE PROPOSTAS
        Recebimento de propostas ate 14/08/2026 as 18:00
        VALOR ESTIMADO
        Valor estimado: R$ 130.000,00
        `
      ])
    });

    expect(parsed.requirements.technical.length).toBeGreaterThan(0);
    expect(parsed.requirements.technical.map((item) => item.sourceTextSnippet).join(" ")).toMatch(/atestado|CREA|responsavel tecnico/i);
  });

  it("keeps candidate audit for selected and rejected field alternatives", () => {
    const parsed = parseDocumentStructure({ documentId: "doc-audit", structure: edital });
    const audit = parsed.audit.session_datetime;

    expect(audit?.topCandidates.length).toBeGreaterThan(0);
    expect(audit?.selectedCandidate?.normalizedValue).toBe("2026-04-28T09:00");
    expect(audit?.topCandidates[0]?.score).toEqual(expect.any(Number));
    expect(audit?.topCandidates[0]?.sourcePage).toBe(1);
  });

  it("frozen parsed JSON keeps reprocess facts stable", () => {
    const parsed = parseDocumentStructure({ documentId: "doc-1", structure: edital });
    const frozen = JSON.parse(JSON.stringify(parsed)) as typeof parsed;

    expect(frozen.fields.session_datetime?.normalizedValue).toBe("2026-04-28T09:00");
    expect(frozen.fields.estimated_total_value?.normalizedValue).toBe(12_500_000);
  });

  it("marks poor PDF text for OCR fallback without running OCR", () => {
    const quality = validateTextQuality({
      text: "� � scan 12",
      pageCount: 5,
      fileSizeBytes: 800_000
    });

    expect(quality.textQuality).toBe("LOW");
    expect(quality.requiresOcr).toBe(true);
    expect(quality.warnings.length).toBeGreaterThan(0);
  });
});
