import { describe, expect, it } from "vitest";

import { adaptEditalResponse } from "@/server/infra/clients/ai-lab/adapters/edital-adapter";
import { adaptChatResponse } from "@/server/infra/clients/ai-lab/adapters/chat-adapter";
import { adaptSearchResponse } from "@/server/infra/clients/ai-lab/adapters/search-adapter";
import { adaptRecursoResponse } from "@/server/infra/clients/ai-lab/adapters/recurso-adapter";

describe("adaptEditalResponse", () => {
  it("transforms completed response with result wrapper", () => {
    const raw = {
      status: "completed",
      analysisRunId: "run_123",
      jobId: "job_456",
      result: {
        decisao: "PARTICIPAR",
        confianca: 0.85,
        resumoExecutivo: "Edital adequado.",
        riscos: ["Prazo curto"],
        exigenciasRelevantes: ["Certidão negativa"],
        professionalReport: { titulo: "Relatório" },
        documentSelection: { docs: ["TR.pdf"] },
      },
    };

    const output = adaptEditalResponse(raw, "analysis_1");

    expect(output.status).toBe("completed");
    expect(output.analysisRunId).toBe("run_123");
    expect(output.jobId).toBe("job_456");
    expect(output.decision).toBe("PARTICIPAR");
    expect(output.confidence).toBe(0.85);
    expect(output.summary).toBe("Edital adequado.");
    expect(output.risks).toEqual(["Prazo curto"]);
    expect(output.requirements).toEqual(["Certidão negativa"]);
    expect(output.professionalReport).toEqual({ titulo: "Relatório" });
    expect(output.documentSelection).toEqual({ docs: ["TR.pdf"] });
    expect(output.rawResponse).toEqual(raw);
  });

  it("transforms flat response without result wrapper", () => {
    const raw = {
      status: "completed",
      decisao: "NAO PARTICIPAR",
      confianca: 0.3,
      resumoExecutivo: "Não compatível.",
    };

    const output = adaptEditalResponse(raw, "analysis_2");

    expect(output.decision).toBe("NAO_PARTICIPAR");
    expect(output.confidence).toBe(0.3);
    expect(output.risks).toEqual([]);
    expect(output.requirements).toEqual([]);
  });

  it("maps decision variations", () => {
    expect(adaptEditalResponse({ status: "completed", result: { decisao: "PARTICIPAR COM ATENÇÃO" } }, "1").decision).toBe("PARTICIPAR_COM_ATENCAO");
    expect(adaptEditalResponse({ status: "completed", result: { decisao: "PARTICIPAR COM ATENCAO" } }, "1").decision).toBe("PARTICIPAR_COM_ATENCAO");
    expect(adaptEditalResponse({ status: "completed", result: { decisao: "IMPUGNAR" } }, "1").decision).toBe("IMPUGNAR");
    expect(adaptEditalResponse({ status: "completed", result: { decisao: "PEDIR ESCLARECIMENTO" } }, "1").decision).toBe("PEDIR_ESCLARECIMENTO");
    expect(adaptEditalResponse({ status: "completed", result: { decisao: "unknown" } }, "1").decision).toBe("ANALISE_INSUFICIENTE");
    expect(adaptEditalResponse({ status: "completed", result: {} }, "1").decision).toBe("ANALISE_INSUFICIENTE");
  });

  it("marks failed status correctly", () => {
    const output = adaptEditalResponse({ status: "failed" }, "analysis_3");
    expect(output.status).toBe("failed");
  });
});

describe("adaptChatResponse", () => {
  it("transforms chat response with answer", () => {
    const raw = {
      answer: "O edital tem prazo de 30 dias.",
      confidence: 0.9,
      limitations: ["Não verificou anexos"],
      sources: ["edital.pdf"],
    };

    const output = adaptChatResponse(raw);

    expect(output.answer).toBe("O edital tem prazo de 30 dias.");
    expect(output.confidence).toBe(0.9);
    expect(output.limitations).toEqual(["Não verificou anexos"]);
    expect(output.sources).toEqual(["edital.pdf"]);
  });

  it("handles minimal response", () => {
    const output = adaptChatResponse({});
    expect(output.answer).toBe("");
    expect(output.confidence).toBe(0);
    expect(output.limitations).toEqual([]);
    expect(output.sources).toEqual([]);
  });
});

describe("adaptSearchResponse", () => {
  it("transforms search results", () => {
    const raw = {
      results: [
        {
          title: "Pregão Eletrônico 001/2026",
          excerpt: "Aquisição de notebooks",
          relevance: 0.95,
          source: "pncp",
          chunkId: "chunk_1",
        },
      ],
    };

    const output = adaptSearchResponse(raw);

    expect(output.results).toHaveLength(1);
    expect(output.results[0].title).toBe("Pregão Eletrônico 001/2026");
    expect(output.results[0].relevance).toBe(0.95);
  });

  it("handles empty results", () => {
    const output = adaptSearchResponse({});
    expect(output.results).toEqual([]);
  });
});

describe("adaptRecursoResponse", () => {
  it("transforms recurso response with decision", () => {
    const raw = {
      decision: "RECURSO_VIAVEL",
      confidence: 0.75,
      resumo: "Recurso parcialmente deferido.",
      irregularidades: ["Especificação restritiva"],
      fundamentosJuridicos: ["Art. 37 da CF"],
      recomendacoes: ["Solicitar esclarecimento"],
      minutaRecurso: "Exmo. Sr. Presidente...",
      prazoRecurso: "5 dias úteis",
      checklistHabilitacao: ["CNPJ", "Certidão"],
      validadeCertidoes: ["FGTS válido"],
      conformidadeProposta: ["Preço compatível"],
      dadosEdital: { numero: "001/2026" },
    };

    const output = adaptRecursoResponse(raw);

    expect(output.decision).toBe("RECURSO_VIAVEL");
    expect(output.confidence).toBe(0.75);
    expect(output.resumo).toBe("Recurso parcialmente deferido.");
    expect(output.irregularidades).toEqual(["Especificação restritiva"]);
    expect(output.fundamentosJuridicos).toEqual(["Art. 37 da CF"]);
    expect(output.recomendacoes).toEqual(["Solicitar esclarecimento"]);
    expect(output.minutaRecurso).toBe("Exmo. Sr. Presidente...");
    expect(output.prazoRecurso).toBe("5 dias úteis");
    expect(output.checklistHabilitacao).toEqual(["CNPJ", "Certidão"]);
  });

  it("maps decisao (PT-BR) field", () => {
    const output = adaptRecursoResponse({ decisao: "IMPROVAVEL" });
    expect(output.decision).toBe("RECURSO_IMPROVAVEL");
  });

  it("maps confianca (PT-BR) field", () => {
    const output = adaptRecursoResponse({ confianca: 0.6 });
    expect(output.confidence).toBe(0.6);
  });

  it("handles minimal response", () => {
    const output = adaptRecursoResponse({});
    expect(output.decision).toBe("CONSULTAR_ADVOGADO");
    expect(output.confidence).toBe(0);
    expect(output.resumo).toBe("");
    expect(output.irregularidades).toEqual([]);
    expect(output.minutaRecurso).toBeUndefined();
  });
});
