import { describe, expect, it } from "vitest";

import { calculateAiThrottleUpdate } from "@/server/infra/security/ai-throttle";

describe("ai throttle policy", () => {
  it("increments attempts inside the active rate window", () => {
    const now = new Date("2026-04-09T12:00:00.000Z");
    const result = calculateAiThrottleUpdate({
      existing: {
        failures: 3,
        blockedUntil: null,
        lastAttemptAt: new Date("2026-04-09T11:59:40.000Z")
      },
      now,
      maxAttempts: 10
    });

    expect(result.failures).toBe(4);
    expect(result.blockedUntil).toBeNull();
  });

  it("applies temporary block when max attempts is exceeded", () => {
    const now = new Date("2026-04-09T12:00:00.000Z");
    const result = calculateAiThrottleUpdate({
      existing: {
        failures: 5,
        blockedUntil: null,
        lastAttemptAt: new Date("2026-04-09T11:59:55.000Z")
      },
      now,
      maxAttempts: 5
    });

    expect(result.failures).toBe(6);
    expect(result.blockedUntil).not.toBeNull();
  });

  it("resets attempts after the rate window expires", () => {
    const now = new Date("2026-04-09T12:00:00.000Z");
    const result = calculateAiThrottleUpdate({
      existing: {
        failures: 20,
        blockedUntil: null,
        lastAttemptAt: new Date("2026-04-09T11:55:00.000Z")
      },
      now,
      maxAttempts: 30
    });

    expect(result.failures).toBe(1);
    expect(result.blockedUntil).toBeNull();
  });
});
