import { describe, expect, it } from "vitest";

import { clampEstimatedTotalValueCents } from "@/server/services/analysis/analysis-number-utils";

describe("clampEstimatedTotalValueCents", () => {
  it("returns null for invalid or non-positive values", () => {
    expect(clampEstimatedTotalValueCents(null)).toBeNull();
    expect(clampEstimatedTotalValueCents(undefined)).toBeNull();
    expect(clampEstimatedTotalValueCents(0)).toBeNull();
    expect(clampEstimatedTotalValueCents(-1)).toBeNull();
    expect(clampEstimatedTotalValueCents(Number.NaN)).toBeNull();
  });

  it("clamps values above INT32 max", () => {
    expect(clampEstimatedTotalValueCents(9_000_000_000)).toBe(2_147_483_647);
  });

  it("rounds finite positive values", () => {
    expect(clampEstimatedTotalValueCents(1234.4)).toBe(1234);
    expect(clampEstimatedTotalValueCents(1234.6)).toBe(1235);
  });
});
