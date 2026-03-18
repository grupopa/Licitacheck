import { describe, expect, it } from "vitest";

import { providerRecords, seedAnalyses } from "@/server/data/mock-data";

describe("seed data consistency", () => {
  it("links every analysis to an available provider record", () => {
    for (const analysis of seedAnalyses) {
      const normalizedCnpj = analysis.competitorCnpj.replace(/\D/g, "");
      expect(providerRecords[normalizedCnpj]).toBeDefined();
    }
  });

  it("uses valid requirement titles and document names in matches", () => {
    for (const analysis of seedAnalyses) {
      const requirementTitles = new Set(analysis.requirements.map((item) => item.title));
      const documentNames = new Set(analysis.documents.map((item) => item.originalName));

      for (const match of analysis.matches) {
        expect(requirementTitles.has(match.requirementTitle)).toBe(true);

        for (const documentName of match.matchedDocumentNames) {
          expect(documentNames.has(documentName)).toBe(true);
        }
      }
    }
  });
});
