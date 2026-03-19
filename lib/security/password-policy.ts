export const PASSWORD_POLICY_MIN_LENGTH = 12;

export const PASSWORD_POLICY_HINT =
  "Use ao menos 12 caracteres com letras maiúsculas, minúsculas, números e símbolos.";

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

export function getPasswordPolicyIssues(
  password: string,
  context: PasswordPolicyContext = {}
) {
  const issues: string[] = [];

  if (password.length < PASSWORD_POLICY_MIN_LENGTH) {
    issues.push(PASSWORD_POLICY_HINT);
  }

  if (!/[a-z]/.test(password)) {
    issues.push("Inclua ao menos uma letra minúscula.");
  }

  if (!/[A-Z]/.test(password)) {
    issues.push("Inclua ao menos uma letra maiúscula.");
  }

  if (!/[0-9]/.test(password)) {
    issues.push("Inclua ao menos um número.");
  }

  if (!/[^A-Za-z0-9]/.test(password)) {
    issues.push("Inclua ao menos um símbolo.");
  }

  if (/\s/.test(password)) {
    issues.push("Não use espaços na senha.");
  }

  if (/(.)\1{3,}/.test(password)) {
    issues.push("Evite repetir o mesmo caractere muitas vezes em sequência.");
  }

  const normalizedPassword = normalizeComparableValue(password);
  const fragments = [
    ...extractComparableFragments(context.email?.split("@")[0]),
    ...extractComparableFragments(context.name)
  ];

  if (fragments.some((fragment) => normalizedPassword.includes(fragment))) {
    issues.push("Não use partes do seu nome ou e-mail na senha.");
  }

  return Array.from(new Set(issues));
}

export function isPasswordStrong(
  password: string,
  context: PasswordPolicyContext = {}
) {
  return getPasswordPolicyIssues(password, context).length === 0;
}
