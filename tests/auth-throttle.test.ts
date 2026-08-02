import { describe, expect, it } from "vitest";

import { calculateThrottleUpdate } from "@/server/infra/security/auth-throttle";

describe("auth throttle policy", () => {
  it("starts counting from the first failure", () => {
    const now = new Date("2026-03-19T12:00:00.000Z");
    const result = calculateThrottleUpdate({
      existing: null,
      now
    });

    expect(result.failures).toBe(1);
    expect(result.blockedUntil).toBeNull();
  });

  it("blocks after repeated failures inside the throttle window", () => {
    const now = new Date("2026-03-19T12:00:00.000Z");
    const result = calculateThrottleUpdate({
      existing: {
        failures: 4,
        blockedUntil: null,
        lastAttemptAt: new Date("2026-03-19T11:50:00.000Z")
      },
      now
    });

    expect(result.failures).toBe(5);
    expect(result.blockedUntil).not.toBeNull();
  });

  it("resets the counter after the evaluation window expires", () => {
    const now = new Date("2026-03-19T12:00:00.000Z");
    const result = calculateThrottleUpdate({
      existing: {
        failures: 4,
        blockedUntil: null,
        lastAttemptAt: new Date("2026-03-19T10:00:00.000Z")
      },
      now
    });

    expect(result.failures).toBe(1);
    expect(result.blockedUntil).toBeNull();
  });
});
