/**
 * Validation Regression Suite — Ensures consolidation does not change behavior.
 *
 * This suite tests the shared validation primitives against the expected
 * behavior of the original lib/validators.ts schemas. Shared schemas may be
 * MORE permissive than originals (they set minimum acceptable constraints),
 * but they must NEVER be stricter — that would break existing consumers.
 */

import { describe, expect, it } from "vitest";
import { z } from "zod";

import {
  emailSchema,
  passwordSchema,
  nameSchema,
  cnpjSchema,
  optionalCnpjSchema,
  dateStringSchema,
  urlSchema,
  positiveIntSchema,
  moneyCentsSchema,
} from "@/server/shared/validation";

import {
  loginSchema,
  registerSchema,
  newAnalysisSchema,
  accountProfileSchema,
} from "@/lib/validators";

// ─── Shared schema vs original: shared must not be stricter ─────────────────

function assertSharedNotStricter(
  shared: z.ZodTypeAny,
  original: z.ZodTypeAny,
  samples: string[]
) {
  for (const sample of samples) {
    const originalOk = original.safeParse(sample).success;
    const sharedOk = shared.safeParse(sample).success;
    if (originalOk && !sharedOk) {
      throw new Error(
        `Shared schema rejects "${sample}" but original accepts it — shared is stricter.`
      );
    }
  }
}

// ─── Email ──────────────────────────────────────────────────────────────────

describe("emailSchema", () => {
  it("accepts valid email", () => {
    expect(emailSchema.safeParse("test@example.com").success).toBe(true);
  });

  it("rejects invalid email", () => {
    expect(emailSchema.safeParse("not-an-email").success).toBe(false);
  });

  it("rejects empty email", () => {
    expect(emailSchema.safeParse("").success).toBe(false);
  });

  it("trims whitespace", () => {
    expect(emailSchema.parse("  test@example.com  ")).toBe("test@example.com");
  });

  it("shared is not stricter than loginSchema email", () => {
    assertSharedNotStricter(emailSchema, loginSchema.shape.email, [
      "test@example.com",
      "  spaced@example.com  ",
      "",
    ]);
  });
});

// ─── Password ───────────────────────────────────────────────────────────────

describe("passwordSchema", () => {
  it("accepts password with 8+ chars", () => {
    expect(passwordSchema.safeParse("password123").success).toBe(true);
  });

  it("rejects password with <8 chars", () => {
    expect(passwordSchema.safeParse("short").success).toBe(false);
  });

  it("shared is not stricter than registerSchema password", () => {
    assertSharedNotStricter(passwordSchema, registerSchema.shape.password, [
      "password123",
      "short",
      "12345678",
      "",
    ]);
  });
});

// ─── Name ───────────────────────────────────────────────────────────────────

describe("nameSchema", () => {
  it("accepts valid name", () => {
    expect(nameSchema.safeParse("João da Silva").success).toBe(true);
  });

  it("rejects empty name", () => {
    expect(nameSchema.safeParse("").success).toBe(false);
  });

  it("shared is not stricter than registerSchema name", () => {
    assertSharedNotStricter(nameSchema, registerSchema.shape.name, [
      "João da Silva",
      "Ana",
      "A".repeat(120),
      "A".repeat(121),
    ]);
  });

  it("shared is not stricter than accountProfileSchema name", () => {
    assertSharedNotStricter(nameSchema, accountProfileSchema.shape.name, [
      "João",
      "A".repeat(120),
      "A".repeat(121),
    ]);
  });
});

// ─── CNPJ ───────────────────────────────────────────────────────────────────

describe("cnpjSchema", () => {
  it("accepts valid CNPJ (with formatting)", () => {
    expect(cnpjSchema.safeParse("11.222.333/0001-81").success).toBe(true);
  });

  it("accepts valid CNPJ (digits only)", () => {
    expect(cnpjSchema.safeParse("11222333000181").success).toBe(true);
  });

  it("rejects invalid CNPJ", () => {
    expect(cnpjSchema.safeParse("11.222.333/0001-00").success).toBe(false);
  });

  it("rejects empty CNPJ", () => {
    expect(cnpjSchema.safeParse("").success).toBe(false);
  });

  it("shared is not stricter than newAnalysisSchema competitorCnpj", () => {
    assertSharedNotStricter(cnpjSchema, newAnalysisSchema.shape.competitorCnpj, [
      "11.222.333/0001-81",
      "11222333000181",
      "11.222.333/0001-00",
      "invalid",
      "",
    ]);
  });
});

describe("optionalCnpjSchema", () => {
  it("accepts empty string", () => {
    expect(optionalCnpjSchema.safeParse("").success).toBe(true);
  });

  it("accepts undefined", () => {
    expect(optionalCnpjSchema.safeParse(undefined).success).toBe(true);
  });

  it("accepts valid CNPJ", () => {
    expect(optionalCnpjSchema.safeParse("11.222.333/0001-81").success).toBe(true);
  });

  it("rejects invalid CNPJ", () => {
    expect(optionalCnpjSchema.safeParse("invalid").success).toBe(false);
  });
});

// ─── Dates ──────────────────────────────────────────────────────────────────

describe("dateStringSchema", () => {
  it("accepts ISO date", () => {
    expect(dateStringSchema.safeParse("2026-07-31").success).toBe(true);
  });

  it("accepts full ISO datetime", () => {
    expect(dateStringSchema.safeParse("2026-07-31T12:00:00.000Z").success).toBe(true);
  });

  it("rejects invalid date", () => {
    expect(dateStringSchema.safeParse("not-a-date").success).toBe(false);
  });

  it("rejects empty string", () => {
    expect(dateStringSchema.safeParse("").success).toBe(false);
  });
});

// ─── URL ────────────────────────────────────────────────────────────────────

describe("urlSchema", () => {
  it("accepts valid URL", () => {
    expect(urlSchema.safeParse("https://example.com").success).toBe(true);
  });

  it("rejects invalid URL", () => {
    expect(urlSchema.safeParse("not-a-url").success).toBe(false);
  });

  it("rejects empty URL", () => {
    expect(urlSchema.safeParse("").success).toBe(false);
  });
});

// ─── Numbers ────────────────────────────────────────────────────────────────

describe("positiveIntSchema", () => {
  it("accepts positive integer", () => {
    expect(positiveIntSchema.safeParse(42).success).toBe(true);
  });

  it("rejects zero", () => {
    expect(positiveIntSchema.safeParse(0).success).toBe(false);
  });

  it("rejects negative", () => {
    expect(positiveIntSchema.safeParse(-5).success).toBe(false);
  });

  it("rejects float", () => {
    expect(positiveIntSchema.safeParse(3.14).success).toBe(false);
  });
});

describe("moneyCentsSchema", () => {
  it("accepts zero", () => {
    expect(moneyCentsSchema.safeParse(0).success).toBe(true);
  });

  it("accepts positive cents", () => {
    expect(moneyCentsSchema.safeParse(10000).success).toBe(true);
  });

  it("rejects negative", () => {
    expect(moneyCentsSchema.safeParse(-1).success).toBe(false);
  });

  it("rejects float cents", () => {
    expect(moneyCentsSchema.safeParse(10.5).success).toBe(false);
  });
});
