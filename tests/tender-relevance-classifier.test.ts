/**
 * Tests for the Tender Relevance Classifier.
 */

import { describe, it, expect } from "vitest";
import {
  classifyTenderRelevance,
  isPotentiallyRelevant,
  MINING_ENVIRONMENTAL_KEYWORDS
} from "@/src/tenders/relevanceClassifier";

describe("classifyTenderRelevance", () => {
  describe("high relevance (score >= 10)", () => {
    it("scores high for PRAD + licenciamento ambiental", () => {
      const result = classifyTenderRelevance(
        "Contratação de empresa para elaboração de PRAD referente a licenciamento ambiental"
      );
      expect(result.score).toBeGreaterThanOrEqual(10);
      expect(result.level).toBe("alta");
      expect(result.matchedKeywords).toContain("prad");
      expect(result.matchedKeywords).toContain("licenciamento ambiental");
    });

    it("scores high for ANM + licenciamento minerário", () => {
      const result = classifyTenderRelevance(
        "Serviços de consultoria para ANM e licenciamento minerário"
      );
      expect(result.score).toBeGreaterThanOrEqual(10);
      expect(result.level).toBe("alta");
    });

    it("scores high for outorga de poço artesiano", () => {
      const result = classifyTenderRelevance(
        "Contratação de serviços para outorga de poço artesiano e perfuração"
      );
      expect(result.score).toBeGreaterThanOrEqual(8);
      expect(result.matchedKeywords).toContain("outorga de poco");
      expect(result.matchedKeywords).toContain("poco artesiano");
    });

    it("scores high for plano de recuperação de área degradada", () => {
      const result = classifyTenderRelevance(
        "Elaboração de plano de recuperação de área degradada para mineração"
      );
      expect(result.score).toBeGreaterThanOrEqual(10);
      expect(result.level).toBe("alta");
    });

    it("scores high for Agência Nacional de Mineração", () => {
      const result = classifyTenderRelevance(
        "Serviços junto à Agência Nacional de Mineração para obtenção de alvará de pesquisa"
      );
      expect(result.score).toBeGreaterThanOrEqual(10);
      expect(result.level).toBe("alta");
    });
  });

  describe("medium relevance (score >= 6 and < 10)", () => {
    it("scores medium for licenciamento ambiental alone", () => {
      const result = classifyTenderRelevance(
        "Contratação de empresa para licenciamento ambiental de empreendimento"
      );
      expect(result.score).toBeGreaterThanOrEqual(6);
      expect(result.level).toBe("media");
    });

    it("scores medium for licença ambiental", () => {
      const result = classifyTenderRelevance(
        "Obtenção de licença ambiental para obra pública"
      );
      expect(result.score).toBeGreaterThanOrEqual(6);
      expect(result.level).toBe("media");
    });
  });

  describe("low relevance (score >= 3 and < 6)", () => {
    it("scores low for consultoria ambiental alone", () => {
      const result = classifyTenderRelevance(
        "Contratação de consultoria ambiental para avaliação"
      );
      expect(result.score).toBeGreaterThanOrEqual(3);
      expect(result.level).toBe("baixa");
    });

    it("scores low for geologia alone", () => {
      const result = classifyTenderRelevance(
        "Serviços de geologia para mapeamento"
      );
      expect(result.score).toBeGreaterThanOrEqual(3);
      expect(result.level).toBe("baixa");
    });
  });

  describe("penalties", () => {
    it("penalizes coleta de lixo urbano without relevant terms", () => {
      const result = classifyTenderRelevance(
        "Contratação de empresa para coleta de lixo urbano no município"
      );
      expect(result.score).toBeLessThan(3);
      expect(result.level).toBe("ignorar");
      expect(result.penalties).toContain("coleta de lixo urbano");
    });

    it("penalizes jardinagem without relevant terms", () => {
      const result = classifyTenderRelevance(
        "Serviços de jardinagem e paisagismo para praças públicas"
      );
      expect(result.score).toBeLessThan(3);
      expect(result.penalties.length).toBeGreaterThan(0);
    });

    it("does NOT penalize when PRAD is present alongside penalty term", () => {
      const result = classifyTenderRelevance(
        "Serviços de recuperação de área degradada incluindo paisagismo e PRAD"
      );
      expect(result.score).toBeGreaterThanOrEqual(8);
      expect(result.penalties).toHaveLength(0);
    });

    it("does NOT penalize when licença ambiental is present alongside penalty term", () => {
      const result = classifyTenderRelevance(
        "Licença ambiental para atividade de coleta seletiva e mineração"
      );
      expect(result.score).toBeGreaterThanOrEqual(6);
      expect(result.penalties).toHaveLength(0);
    });

    it("does NOT penalize when mineração is present", () => {
      const result = classifyTenderRelevance(
        "Serviços de limpeza urbana em área de mineração com recuperação de área degradada"
      );
      expect(result.penalties).toHaveLength(0);
    });
  });

  describe("edge cases", () => {
    it("handles empty string", () => {
      const result = classifyTenderRelevance("");
      expect(result.score).toBe(0);
      expect(result.level).toBe("ignorar");
    });

    it("handles unrelated procurement", () => {
      const result = classifyTenderRelevance(
        "Aquisição de material de escritório e suprimentos de informática"
      );
      expect(result.score).toBe(0);
      expect(result.level).toBe("ignorar");
    });

    it("is accent-insensitive", () => {
      const result = classifyTenderRelevance(
        "Licenciamento ambiental e outorga de poco artesiano"
      );
      expect(result.score).toBeGreaterThanOrEqual(10);
    });
  });
});

describe("isPotentiallyRelevant", () => {
  it("returns true for text with relevant keywords", () => {
    expect(isPotentiallyRelevant("Elaboração de PRAD para mineração")).toBe(true);
  });

  it("returns false for unrelated text", () => {
    expect(isPotentiallyRelevant("Aquisição de material de escritório")).toBe(false);
  });

  it("returns true for ANM mention", () => {
    expect(isPotentiallyRelevant("Serviços junto à ANM")).toBe(true);
  });
});

describe("MINING_ENVIRONMENTAL_KEYWORDS", () => {
  it("contains expected keywords", () => {
    expect(MINING_ENVIRONMENTAL_KEYWORDS).toContain("ANM");
    expect(MINING_ENVIRONMENTAL_KEYWORDS).toContain("PRAD");
    expect(MINING_ENVIRONMENTAL_KEYWORDS).toContain("licenciamento ambiental");
    expect(MINING_ENVIRONMENTAL_KEYWORDS).toContain("outorga de poço artesiano");
    expect(MINING_ENVIRONMENTAL_KEYWORDS).toContain("alvará de pesquisa");
  });

  it("has at least 20 keywords", () => {
    expect(MINING_ENVIRONMENTAL_KEYWORDS.length).toBeGreaterThanOrEqual(20);
  });
});
