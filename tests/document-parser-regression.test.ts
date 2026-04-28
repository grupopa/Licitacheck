import { describe, expect, it } from "vitest";

import { detectTextBlocks } from "@/server/services/pdf/extract-text";
import { extractItems } from "@/server/services/parser/extract-items";
import { parseDocumentStructure } from "@/server/services/parser/parse-document";
import type { TextDocumentStructure } from "@/server/services/parser/types";
import { validateTextQuality } from "@/server/services/parser/validate-text";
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

function structured(pages: string[]) {
  return parseDocumentStructure({
    documentId: "doc-regression",
    structure: structureFromPages(pages)
  }).structuredExtraction as StructuredExtractionResult;
}

describe("document parser regressions on structured architecture", () => {
  it("keeps proposals separate from session and rejects loose dates", () => {
    const parsed = structured([
      `
      PREGAO ELETRONICO N 12/2026
      OBJETO: Contratacao de servicos de apoio operacional.
      Inicio de recebimento de propostas: 22/04/2026 às 05:00
      Fim de recebimento de propostas: 23/04/2026 às 23:59
      Horario interno de publicacao: 22/04/2026 as 06:00
      Abertura da sessao publica: 24/04/2026 às 09:00
      Valor total estimado: R$ 90.000,00
      `
    ]);

    expect(parsed.fields.propostas_inicio.value).toBe("2026-04-22 05:00");
    expect(parsed.fields.propostas_fim.value).toBe("2026-04-23 23:59");
    expect(parsed.fields.sessao_inicio.value).toBe("2026-04-24 09:00");
    expect(parsed.fields.sessao_inicio.value).not.toBe(parsed.fields.propostas_inicio.value);
    expect(parsed.diagnostics.candidateDates.some((date) => date.raw.includes("06:00") && !date.accepted)).toBe(true);
  });

  it("uses lances as the competitive session when present", () => {
    const parsed = structured([
      `
      DISPENSA ELETRONICA N 132/2026
      UASG 926922
      ORGAO: Prefeitura Municipal de Uberlandia
      OBJETO: Contratacao de servicos de serralheria para adaptacao em camas hospitalares.
      Periodo de propostas: de 22/04/2026 as 08:00 ate 24/04/2026 as 18:00.
      Periodo de lances: de 27/04/2026 as 10:30 ate 27/04/2026 as 16:30.
      Valor total estimado: R$ 25.000,00
      Criterio de julgamento: Menor preco global
      Plataforma: Compras.gov.br
      Participacao exclusiva para ME/EPP
      `
    ]);

    expect(parsed.fields.lances_inicio.value).toBe("2026-04-27 10:30");
    expect(parsed.fields.sessao_inicio.value).toBe("2026-04-27 10:30");
    expect(parsed.fields.sessao_fim.value).toBe("2026-04-27 16:30");
  });

  it("keeps complete evidence and page for selected fields", () => {
    const parsed = structured([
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
      Plataforma: Compras.gov.br
      `
    ]);

    for (const key of ["objeto", "valor_estimado", "sessao_inicio", "propostas_fim"] as const) {
      expect(parsed.fields[key].sourceText.length).toBeGreaterThan(0);
      expect(parsed.fields[key].page).toBe(1);
      expect(parsed.fields[key].score).toBeGreaterThan(0);
      expect(parsed.fields[key].evidence?.reason).toEqual(expect.any(String));
      expect(parsed.fields[key].evidence?.method).toEqual(expect.any(String));
    }
  });

  it("rejects clause text as orgao and does not invent session from proposal deadline", () => {
    const parsed = structured([
      `
      CONTRATACAO DE EMPRESA ESPECIALIZADA NA PRESTACAO DE SERVICOS DE SEGUROS
      11.2.1 Fiscalizar o cumprimento do contrato e exigir a regularidade da execucao.
      Recebimento de propostas ate 06/05/2026
      Valor total estimado: R$ 14.133,00
      `
    ]);

    expect(parsed.fields.orgao.value).toBe("");
    expect(parsed.fields.propostas_fim.value).toBe("2026-05-06 00:00");
    expect(parsed.fields.sessao_inicio.value).toBe("");
  });

  it("rejects date-only session candidates that do not include an explicit time", () => {
    const parsed = structured([
      `
      PREGAO ELETRONICO N 91/2026
      OBJETO: Aquisicao de materiais de limpeza.
      Sessao publica: 06/05/2026
      Valor total estimado: R$ 14.133,00
      `
    ]);

    expect(parsed.fields.sessao_inicio.value).toBe("");
    expect(parsed.diagnostics.candidateDates.some((date) => /06\/05\/2026/.test(date.raw) && !date.accepted)).toBe(true);
  });

  it("classifies multiple edital date contexts and restrictive qualification clauses", () => {
    const result = parseDocumentStructure({
      documentId: "doc-date-contexts",
      structure: structureFromPages([
        `
        PREGAO ELETRONICO N 77/2026
        ORGAO: Prefeitura Municipal de Teste
        PROCESSO ADMINISTRATIVO N 456/2026
        OBJETO: Aquisicao de reagentes laboratoriais e materiais de consumo.
        Data de publicacao: 01/04/2026
        Inicio de recebimento de propostas: 02/04/2026 as 08:00
        Fim de recebimento de propostas: 10/04/2026 as 09:00
        Abertura da sessao publica: 10/04/2026 as 09:30
        Disputa de lances: 10/04/2026 as 10:00
        Pedido de esclarecimentos ate 07/04/2026 as 18:00
        Impugnacao ate 08/04/2026 as 18:00
        HABILITACAO
        QUALIFICACAO TECNICA
        A licitante devera apresentar registro na ANVISA, certificado ISO 9001,
        declaracao do fabricante, parceria autorizada e atestado tecnico compativel.
        `
      ])
    });
    const parsed = result.structuredExtraction as StructuredExtractionResult;
    const output = result.extractionJson as {
      dates: Record<string, { value?: string | null }>;
      habilitation: { additionalRestrictiveRequirements: Array<{ description: string }> };
      riskFlags: string[];
    };

    expect(parsed.fields.data_publicacao.value).toBe("2026-04-01");
    expect(parsed.fields.propostas_inicio.value).toBe("2026-04-02 08:00");
    expect(parsed.fields.propostas_fim.value).toBe("2026-04-10 09:00");
    expect(parsed.fields.abertura_inicio.value).toBe("2026-04-10 09:30");
    expect(parsed.fields.sessao_inicio.value).toBe("2026-04-10 10:00");
    expect(parsed.fields.esclarecimentos_prazo.value).toBe("2026-04-07 18:00");
    expect(parsed.fields.impugnacao_prazo.value).toBe("2026-04-08 18:00");
    expect(output.dates.publication.value).toBe("2026-04-01");
    expect(
      output.habilitation.additionalRestrictiveRequirements.some((requirement) =>
        /ANVISA|ISO|fabricante|parceria/i.test(requirement.description)
      )
    ).toBe(true);
    expect(output.riskFlags).toContain("hidden_restrictive_requirement");
    expect(result.markdownReport).toContain("## Datas críticas");
  });

  it("records field conflicts instead of silently overwriting close candidates", () => {
    const parsed = structured([
      `
      EDITAL N 12/2026
      PROCESSO N 12/2026
      Abertura da sessao publica: 20/05/2026 as 09:00
      Sessao publica: 21/05/2026 as 09:00
      Valor total estimado: R$ 100.000,00
      Valor global estimado: R$ 105.000,00
      `
    ]);

    expect(parsed.diagnostics.fieldConflicts.sessao_inicio?.length).toBeGreaterThan(0);
    expect(parsed.diagnostics.fieldConflicts.valor_estimado?.length).toBeGreaterThan(0);
  });

  it("prefers main edital values over annex evidence while keeping rejected candidates", () => {
    const parsed = structured([
      `
      EDITAL N 45/2026
      PROCESSO N 123/2026
      OBJETO: Contratacao de servicos continuados de suporte operacional.
      ABERTURA DA SESSAO PUBLICA
      Abertura da sessao publica: 22/05/2026 as 09:00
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
    ]);

    expect(parsed.fields.numero_compra.value).toBe("45/2026");
    expect(parsed.fields.numero_processo.value).toBe("123/2026");
    expect(parsed.fields.valor_estimado.rawValue).toBe("R$ 220.000,00");
    expect(parsed.diagnostics.evidenceLog.find((item) => item.field === "valor_estimado")?.discarded.length).toBeGreaterThan(0);
  });

  it("uses contextual fallback without inventing low-evidence fields", () => {
    const parsed = structured([
      `
      AVISO DE CONTRATACAO DIRETA 55/2026
      A administracao pretende realizar contratacao de suporte tecnico especializado para implantacao de rede sem fio corporativa.
      O julgamento observara menor preco.
      Valor estimado: R$ 44.000,00
      `
    ]);

    expect(String(parsed.fields.objeto.value)).toContain("contratacao de suporte tecnico");
    expect(parsed.fields.objeto.evidence?.method).toBe("fallback-contextual");
    expect(parsed.fields.sessao_inicio.value).toBe("");
  });

  it("builds business alerts from risks and opportunities", () => {
    const parsed = structured([
      `
      DISPENSA ELETRONICA N 1/2026
      OBJETO: Contratacao de manutencao predial.
      Participacao exclusiva para ME/EPP.
      HABILITACAO
      A licitante devera apresentar atestado de capacidade tecnica e responsavel tecnico registrado no CREA.
      A subcontratacao e vedada.
      `
    ]);

    expect(parsed.diagnostics.alerts.some((alert) => alert.type === "oportunidade" && /ME\/EPP/i.test(alert.title))).toBe(true);
    expect(parsed.diagnostics.alerts.some((alert) => alert.type === "risco" && /t[eé]cnica/i.test(alert.title))).toBe(true);
    expect(parsed.uiSummary.alertas.length).toBeGreaterThan(0);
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

  it("does not extract numbered legal clauses as proposal items", () => {
    const items = extractItems(structureFromPages([
      `
      2.7.4. O impedimento de licitar e contratar será observado nos termos da legislação.
      2.7.6. A vedação de participação também se aplica às empresas consorciadas.
      5.12.1. Não havendo manifestação, será considerado encerrado o julgamento.
      DA HABILITAÇÃO
      A licitante deverá apresentar documentos conforme disposto neste edital.
      `
    ]));

    expect(items).toEqual([]);
  });

  it("extracts only clear item table rows with quantity and unit", () => {
    const items = extractItems(structureFromPages([
      `
      Item Descrição Unidade Qtd Valor unitário Valor total
      1 Notebook corporativo com processador i5 e 16GB RAM 10 UN R$ 3.500,00 R$ 35.000,00
      2 Serviço de instalação e configuração inicial 1 SERV R$ 2.000,00 R$ 2.000,00
      5.12.1. Não havendo manifestação, será considerado encerrado o julgamento.
      `
    ]));

    expect(items).toHaveLength(2);
    expect(items.map((item) => item.itemCode)).toEqual(["1", "2"]);
    expect(items[0]?.quantity).toBe(10);
    expect(items[0]?.unit).toBe("UN");
    expect(items.some((item) => item.description.includes("Não havendo"))).toBe(false);
  });
});
