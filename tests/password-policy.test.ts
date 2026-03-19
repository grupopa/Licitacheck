import { describe, expect, it } from "vitest";

import {
  getPasswordPolicyIssues,
  isPasswordStrong,
  PASSWORD_POLICY_HINT
} from "@/lib/security/password-policy";

describe("password policy", () => {
  it("accepts a strong password", () => {
    expect(
      isPasswordStrong("Plataforma#2026Segura", {
        email: "contato@empresa.com.br",
        name: "Equipe Empresa"
      })
    ).toBe(true);
  });

  it("rejects weak passwords with clear guidance", () => {
    const issues = getPasswordPolicyIssues("senha123", {
      email: "contato@empresa.com.br",
      name: "Equipe Empresa"
    });

    expect(issues).toContain(PASSWORD_POLICY_HINT);
    expect(issues).toContain("Inclua ao menos uma letra maiúscula.");
    expect(issues).toContain("Inclua ao menos um símbolo.");
  });

  it("rejects passwords containing the user email fragment", () => {
    const issues = getPasswordPolicyIssues("Contato#2026forte", {
      email: "contato@empresa.com.br",
      name: "Equipe Empresa"
    });

    expect(issues).toContain("Não use partes do seu nome ou e-mail na senha.");
  });
});
