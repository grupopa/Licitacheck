import { describe, expect, it } from "vitest";

import { evaluateCompliance } from "@/server/services/compliance/compliance-engine";

const sessionDate = new Date("2026-03-28T14:00:00.000Z");

const baseRequirement = {
  id: "req-1",
  analysisId: "analysis-1",
  category: "REGULARIDADE_FISCAL_TRABALHISTA" as const,
  title: "Certificado de regularidade do FGTS",
  description: "Apresentar FGTS válido na data da sessão.",
  sourceSection: "8.2.2",
  sourceExcerpt: "FGTS válido",
  isRequired: true,
  confidence: 0.9,
  manualEdited: false,
  status: "DETECTED" as const,
  createdAt: new Date("2026-03-10T00:00:00.000Z"),
  updatedAt: new Date("2026-03-10T00:00:00.000Z")
};

const baseDocument = {
  id: "doc-1",
  category: "FGTS" as const,
  classificationConfidence: 0.91,
  parsedExpiryDate: null,
  parsedIssueDate: null,
  unreadable: false,
  extractionStatus: "EXTRACTED" as const,
  extractedText: "CRF FGTS válido.",
  originalName: "fgts.pdf"
};

describe("evaluateCompliance", () => {
  it("returns non compliant when required document is missing", () => {
    const [result] = evaluateCompliance({
      requirements: [baseRequirement],
      documents: [],
      sessionDate
    });

    expect(result.status).toBe("NON_COMPLIANT");
    expect(result.warnings).toContain("Missing required document.");
  });

  it("returns non compliant when the matching document appears expired", () => {
    const [result] = evaluateCompliance({
      requirements: [baseRequirement],
      documents: [
        {
          ...baseDocument,
          parsedExpiryDate: new Date("2026-03-15T00:00:00.000Z")
        }
      ],
      sessionDate
    });

    expect(result.status).toBe("NON_COMPLIANT");
    expect(result.warnings).toContain(
      "Possible expired document relative to session date."
    );
  });

  it("uses edital age window when only the issue date is available", () => {
    const [result] = evaluateCompliance({
      requirements: [
        {
          ...baseRequirement,
          id: "req-falencia",
          category: "QUALIFICACAO_ECONOMICO_FINANCEIRA",
          title: "Certidão negativa de falência ou recuperação judicial",
          description: "Certidão do distribuidor da sede.",
          sourceExcerpt: "Certidão negativa de falência expedida há no máximo 90 dias."
        }
      ],
      documents: [
        {
          ...baseDocument,
          id: "doc-falencia",
          category: "FALENCIA_CONCORDATA",
          parsedIssueDate: new Date("2025-12-01T00:00:00.000Z"),
          extractedText: "Certidão negativa de falência emitida em 01/12/2025."
        }
      ],
      sessionDate
    });

    expect(result.status).toBe("NON_COMPLIANT");
    expect(result.warnings).toContain(
      "Possible expired document relative to session date."
    );
  });

  it("returns manual review when a declaration does not confirm the specific required content", () => {
    const [result] = evaluateCompliance({
      requirements: [
        {
          ...baseRequirement,
          id: "req-declaracao",
          category: "DECLARACOES",
          title: "Declaração de inexistência de fato impeditivo",
          description: "Declaração assinada pelo representante legal.",
          sourceExcerpt: "Apresentar declaração de inexistência de fato impeditivo."
        }
      ],
      documents: [
        {
          ...baseDocument,
          id: "doc-declaracao",
          category: "DECLARACAO",
          classificationConfidence: 0.88,
          extractedText:
            "Declaração de cumprimento do art. 7º, XXXIII, da Constituição."
        }
      ],
      sessionDate
    });

    expect(result.status).toBe("MANUAL_REVIEW");
    expect(result.warnings).toContain(
      "Requirement-specific content was not found in document text."
    );
  });

  it("returns partially compliant when there is a valid document and an additional expired file", () => {
    const [result] = evaluateCompliance({
      requirements: [baseRequirement],
      documents: [
        {
          ...baseDocument,
          id: "doc-valid",
          originalName: "fgts_valido.pdf",
          parsedExpiryDate: new Date("2026-04-15T00:00:00.000Z"),
          extractedText: "Certificado de regularidade do FGTS válido até 15/04/2026."
        },
        {
          ...baseDocument,
          id: "doc-expired",
          originalName: "fgts_antigo.pdf",
          parsedExpiryDate: new Date("2026-03-10T00:00:00.000Z"),
          extractedText: "Certificado de regularidade do FGTS válido até 10/03/2026."
        }
      ],
      sessionDate
    });

    expect(result.status).toBe("PARTIALLY_COMPLIANT");
    expect(result.matchedDocumentIds).toContain("doc-valid");
    expect(result.warnings).toContain(
      "Possible expired document relative to session date."
    );
  });

  it("returns compliant when a strong matching document is available without critical warnings", () => {
    const [result] = evaluateCompliance({
      requirements: [
        {
          ...baseRequirement,
          id: "req-cndt",
          title: "Certidão negativa de débitos trabalhistas",
          description: "CNDT válida na data da sessão.",
          sourceExcerpt: "Apresentar CNDT."
        }
      ],
      documents: [
        {
          ...baseDocument,
          id: "doc-cndt",
          category: "CNDT",
          originalName: "cndt.pdf",
          classificationConfidence: 0.95,
          parsedExpiryDate: new Date("2026-04-15T00:00:00.000Z"),
          extractedText:
            "Certidão negativa de débitos trabalhistas - CNDT válida até 15/04/2026."
        }
      ],
      sessionDate
    });

    expect(result.status).toBe("COMPLIANT");
    expect(result.explanation).toContain("Atendimento preliminar identificado");
  });

  it("converts non compliant to manual review in opportunity checklist mode", () => {
    const [result] = evaluateCompliance({
      mode: "OPPORTUNITY",
      requirements: [baseRequirement],
      documents: [],
      sessionDate
    });

    expect(result.status).toBe("MANUAL_REVIEW");
    expect(result.explanation).toContain("Checklist de oportunidade");
    expect(result.warnings).toContain(
      "Requirement found in edital but no matching document uploaded."
    );
  });
});
