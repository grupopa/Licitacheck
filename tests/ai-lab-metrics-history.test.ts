import { describe, expect, it } from "vitest";

import {
  appendHistoryEntry,
  createHistoryEntry,
  getAllAiLabMetrics,
  normalizeHistoryEntries,
} from "@/server/infra/clients/ai-lab/metrics";

function buildSnapshot(totalCalls: number) {
  const base = getAllAiLabMetrics();

  return {
    ...base,
    edital: {
      ...base.edital,
      totalCalls,
      successfulCalls: Math.max(0, totalCalls - 1),
      failedCalls: totalCalls > 0 ? 1 : 0,
    },
  };
}

describe("AI Lab metrics history", () => {
  it("normalizes historical entries defensively", () => {
    const snapshot = buildSnapshot(3);
    const history = normalizeHistoryEntries([
      null,
      { instanceId: "bad" },
      createHistoryEntry(snapshot),
    ]);

    expect(history).toHaveLength(1);
    expect(history[0]?.instanceId).toBeTruthy();
    expect(history[0]?.metrics.edital.totalCalls).toBe(3);
  });

  it("keeps only the most recent history entries", () => {
    const history = Array.from({ length: 24 }, (_, index) =>
      createHistoryEntry(buildSnapshot(index + 1)),
    );
    const nextSnapshot = buildSnapshot(999);

    const trimmed = appendHistoryEntry(history, nextSnapshot);

    expect(trimmed).toHaveLength(24);
    expect(trimmed[0]?.metrics.edital.totalCalls).toBe(2);
    expect(trimmed.at(-1)?.metrics.edital.totalCalls).toBe(999);
  });
});
