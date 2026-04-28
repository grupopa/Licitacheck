import { describe, expect, it } from "vitest";

import { isValidProposalItem } from "@/server/services/proposal-item-validation";

describe("proposal item validation", () => {
  it("rejects edital clauses even when they have hierarchical numbering", () => {
    for (const description of [
      "2.7.4. O impedimento de licitar e contratar será observado.",
      "2.7.6. A vedação de participação será aplicada.",
      "5.12.1. Não havendo recurso, será considerado encerrado."
    ]) {
      expect(
        isValidProposalItem({
          itemNumber: "1",
          description,
          unit: "UN",
          quantity: 1,
          inItemTable: false
        })
      ).toMatchObject({
        valid: false,
        reason: "legal_or_administrative_clause"
      });
    }
  });

  it("accepts strong product or service items with unit and quantity", () => {
    expect(
      isValidProposalItem({
        itemNumber: "1",
        description: "Notebook corporativo com processador i5, 16GB de memoria e SSD 512GB",
        unit: "UN",
        quantity: 10,
        estimatedUnitValue: 3500,
        source: "PNCP_STRUCTURED",
        inItemTable: true
      })
    ).toMatchObject({
      valid: true,
      reason: "strong_licitavel_item_signals"
    });
  });

  it("rejects candidates without reliable unit and quantity", () => {
    expect(
      isValidProposalItem({
        itemNumber: "1",
        description: "Serviço de manutenção preventiva em equipamentos de climatização"
      })
    ).toMatchObject({
      valid: false,
      reason: "missing_reliable_unit_or_quantity"
    });
  });
});
