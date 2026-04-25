import { describe, expect, it } from "vitest";

import { formatDate, formatDateTime } from "@/lib/format";

describe("format helpers", () => {
  it("renders PNCP timestamps in Brasilia time", () => {
    expect(formatDateTime("2026-04-09T03:00:00.000Z")).toBe("09/04/2026 às 00:00");
    expect(formatDateTime("2026-04-27T17:00:00.000Z")).toBe("27/04/2026 às 14:00");
  });

  it("renders date-only values in Brasilia time", () => {
    expect(formatDate("2026-04-07T03:00:00.000Z")).toBe("07/04/2026");
  });
});
