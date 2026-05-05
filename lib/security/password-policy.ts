export const PASSWORD_POLICY_MIN_LENGTH = 8;

export const PASSWORD_POLICY_HINT =
  "Use ao menos 8 caracteres com letras maiúsculas, minúsculas, números e símbolos.";

export type PasswordCriterion = {
  key: string;
  label: string;
  met: boolean;
};

type PasswordPolicyContext = {
  email?: string | null;
  name?: string | null;
};

function normalizeComparableValue(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();
}

function extractComparableFragments(input: string | null | undefined) {
  if (!input) {
    return [];
  }

  return normalizeComparableValue(input)
    .split(/[^a-z0-9]+/g)
    .map((item) => item.trim())
    .filter((item) => item.length >= 4);
}

export function getPasswordCriteria(
  password: string,
  context: PasswordPolicyContext = {}
): PasswordCriterion[] {
  const normalizedPassword = normalizeComparableValue(password);
  const fragments = [
    ...extractComparableFragments(context.email?.split("@")[0]),
    ...extractComparableFragments(context.name)
  ];

  return [
    {
      key: "min_length",
      label: `Mínimo ${PASSWORD_POLICY_MIN_LENGTH} caracteres`,
      met: password.length >= PASSWORD_POLICY_MIN_LENGTH
    },
    {
      key: "uppercase",
      label: "Uma letra maiúscula",
      met: /[A-Z]/.test(password)
    },
    {
      key: "lowercase",
      label: "Uma letra minúscula",
      met: /[a-z]/.test(password)
    },
    {
      key: "number",
      label: "Um número",
      met: /[0-9]/.test(password)
    },
    {
      key: "symbol",
      label: "Um símbolo (!@#$...)",
      met: /[^A-Za-z0-9]/.test(password)
    },
    {
      key: "no_spaces",
      label: "Sem espaços",
      met: !/\s/.test(password)
    },
    {
      key: "no_repeats",
      label: "Sem repetições excessivas",
      met: !/(.)\1{3,}/.test(password)
    },
    {
      key: "no_personal",
      label: "Sem nome ou e-mail na senha",
      met:
        fragments.length === 0 ||
        !fragments.some((fragment) => normalizedPassword.includes(fragment))
    }
  ];
}

export function getPasswordPolicyIssues(
  password: string,
  context: PasswordPolicyContext = {}
) {
  const criteria = getPasswordCriteria(password, context);
  const issues: string[] = [];

  const coreCriteria = ["min_length", "uppercase", "lowercase", "number", "symbol"];
  const hasCoreIssue = criteria.some((criterion) => coreCriteria.includes(criterion.key) && !criterion.met);

  if (hasCoreIssue) {
    issues.push(PASSWORD_POLICY_HINT);
  }

  if (!criteria.find((c) => c.key === "lowercase")!.met) {
    issues.push("Inclua ao menos uma letra minúscula.");
  }

  if (!criteria.find((c) => c.key === "uppercase")!.met) {
    issues.push("Inclua ao menos uma letra maiúscula.");
  }

  if (!criteria.find((c) => c.key === "number")!.met) {
    issues.push("Inclua ao menos um número.");
  }

  if (!criteria.find((c) => c.key === "symbol")!.met) {
    issues.push("Inclua ao menos um símbolo.");
  }

  if (!criteria.find((c) => c.key === "no_spaces")!.met) {
    issues.push("Não use espaços na senha.");
  }

  if (!criteria.find((c) => c.key === "no_repeats")!.met) {
    issues.push("Evite repetir o mesmo caractere muitas vezes em sequência.");
  }

  if (!criteria.find((c) => c.key === "no_personal")!.met) {
    issues.push("Não use partes do seu nome ou e-mail na senha.");
  }

  return Array.from(new Set(issues));
}

export function getPasswordStrengthScore(
  password: string,
  context: PasswordPolicyContext = {}
): { score: number; label: string; color: string } {
  if (!password) {
    return { score: 0, label: "", color: "" };
  }

  const criteria = getPasswordCriteria(password, context);
  // Core requirements (must-have): min_length, uppercase, lowercase, number, symbol
  const coreKeys = ["min_length", "uppercase", "lowercase", "number", "symbol"];
  const coreMet = criteria.filter((c) => coreKeys.includes(c.key) && c.met).length;
  // Bonus: no_spaces, no_repeats, no_personal
  const bonusKeys = ["no_spaces", "no_repeats", "no_personal"];
  const bonusMet = criteria.filter((c) => bonusKeys.includes(c.key) && c.met).length;
  // Extra length bonus
  const lengthBonus = password.length >= 16 ? 1 : 0;

  const total = coreMet + bonusMet + lengthBonus;
  // Max possible: 5 core + 3 bonus + 1 length = 9
  const score = Math.round((total / 9) * 100);

  if (score < 40) return { score, label: "Fraca", color: "bg-destructive" };
  if (score < 65) return { score, label: "Razoável", color: "bg-warning" };
  if (score < 85) return { score, label: "Boa", color: "bg-success" };
  return { score, label: "Forte", color: "bg-success" };
}

export function isPasswordStrong(
  password: string,
  context: PasswordPolicyContext = {}
) {
  return getPasswordPolicyIssues(password, context).length === 0;
}
