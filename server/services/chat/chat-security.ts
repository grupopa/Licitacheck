const CONTROL_CHARACTERS_REGEX = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/g;
const MULTI_SPACES_REGEX = /[ \t]{2,}/g;

function normalizeText(value: string) {
  return value
    .replace(CONTROL_CHARACTERS_REGEX, "")
    .replace(/\r/g, "")
    .replace(/\u2028|\u2029/g, " ")
    .replace(MULTI_SPACES_REGEX, " ")
    .replace(/\n{4,}/g, "\n\n\n")
    .trim();
}

function limitText(value: string, maxLength: number) {
  if (value.length <= maxLength) {
    return value;
  }

  return `${value.slice(0, maxLength - 1).trimEnd()}...`;
}

export function sanitizeChatQuestion(value: string) {
  const normalized = normalizeText(value)
    .replace(/```/g, "'''")
    .replace(/<\|/g, "< |")
    .replace(/\s+/g, " ")
    .trim();

  return limitText(normalized, 4000);
}

export function sanitizeChatSessionTitle(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const normalized = normalizeText(value).replace(/\s+/g, " ").trim();
  if (!normalized) {
    return null;
  }

  return limitText(normalized, 120);
}

export function sanitizeChatDocumentName(value: string | null | undefined) {
  if (!value) {
    return "documento";
  }

  const base = normalizeText(value)
    .replace(/[\\/]+/g, "_")
    .replace(/[^a-zA-Z0-9._()\- ]+/g, "_")
    .replace(/\s+/g, " ")
    .trim();

  if (!base) {
    return "documento";
  }

  return limitText(base, 140);
}

export function sanitizePromptDocumentChunk(value: string, maxLength: number) {
  return limitText(
    normalizeText(value)
      .replace(/```/g, "'''")
      .replace(/<\|/g, "< |"),
    Math.max(300, maxLength)
  );
}

export function sanitizeChatMetadataText(value: string | null | undefined, maxLength = 160) {
  if (!value) {
    return "";
  }

  return limitText(normalizeText(value), Math.max(40, maxLength));
}

export function normalizeCompanyScopeCnpj(value: string | null | undefined) {
  if (!value) {
    return null;
  }

  const digits = value.replace(/\D/g, "");
  return digits.length === 14 ? digits : null;
}
