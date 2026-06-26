import { describe, expect, it } from "vitest";

import { normalizeRadarConfidenceDisplay } from "@/components/radar/radar-stats-bar";

describe("radar stats bar confidence display", () => {
  it("keeps the displayed confidence as the real score", () => {
    expect(normalizeRadarConfidenceDisplay(100)).toBe(100);
    expect(normalizeRadarConfidenceDisplay(99)).toBe(99);
  });

  it("keeps ordinary confidence values intact", () => {
    expect(normalizeRadarConfidenceDisplay(87)).toBe(87);
    expect(normalizeRadarConfidenceDisplay(42.2)).toBe(42);
  });

  it("never returns negative values", () => {
    expect(normalizeRadarConfidenceDisplay(-3)).toBe(0);
  });
});
