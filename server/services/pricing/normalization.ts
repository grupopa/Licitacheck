import { normalizeSearchText, splitSearchTokens } from "@/lib/text";

import type { ExtractedItemAttributes, NormalizedEditalItemInput } from "@/server/services/pricing/types";

const DEFAULT_BANNED_TERMS = [
  "usado",
  "seminovo",
  "recondicionado",
  "refurbished",
  "open box",
  "avariado",
  "defeito",
  "sucata",
  "peça",
  "peca",
  "carcaça",
  "carcaca",
  "tela quebrada"
];

const CATEGORY_PATTERNS: Array<{ category: string; patterns: RegExp[] }> = [
  {
    category: "informatica",
    patterns: [/\bnotebook\b/i, /\blaptop\b/i, /\bdesktop\b/i, /\bservidor\b/i, /\bssd\b/i]
  },
  {
    category: "impressao",
    patterns: [/\bimpressora\b/i, /\bmultifuncional\b/i, /\btoner\b/i, /\bcartucho\b/i]
  },
  {
    category: "rede",
    patterns: [/\bswitch\b/i, /\broteador\b/i, /\bfirewall\b/i, /\bwifi\b/i]
  },
  {
    category: "climatizacao",
    patterns: [/\bar\b[- ]?condicionado\b/i, /\bclimatizacao\b/i, /\bhvac\b/i]
  },
  {
    category: "mobiliario",
    patterns: [/\bcadeira\b/i, /\bmesa\b/i, /\barmario\b/i]
  }
];

function compactSpaces(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function extractFirst(patterns: RegExp[], value: string) {
  for (const pattern of patterns) {
    const match = value.match(pattern);
    const hit = match?.[1]?.trim();
    if (hit) {
      return compactSpaces(hit);
    }
  }

  return null;
}

function uniqueStrings(values: string[]) {
  return [...new Set(values.filter(Boolean))];
}

function normalizeUnit(value: string | null | undefined) {
  const normalized = normalizeSearchText(value ?? "");

  if (!normalized) {
    return null;
  }

  if (normalized.startsWith("un")) {
    return "unidade";
  }

  if (normalized.startsWith("serv")) {
    return "servico";
  }

  if (normalized === "m2" || normalized === "m/2") {
    return "metro quadrado";
  }

  return normalized;
}

export function normalizeItemDescription(value: string) {
  return compactSpaces(
    value
      .normalize("NFKC")
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toLowerCase()
      .replace(/[^\p{L}\p{N}./%+\- ]/gu, " ")
      .replace(/\b(unid(?:ade)?s?)\b/g, " unidade ")
      .replace(/\b(serv(?:ico)?s?)\b/g, " servico ")
      .replace(/\s+/g, " ")
  );
}

export function extractItemAttributes(value: string): ExtractedItemAttributes {
  const normalized = value.normalize("NFKC");

  const category =
    CATEGORY_PATTERNS.find((entry) => entry.patterns.some((pattern) => pattern.test(normalized)))
      ?.category ?? null;

  return {
    category,
    brand: extractFirst([/\bmarca[:\s-]+([a-z0-9 .+\-/]{2,40})/i], normalized),
    model: extractFirst([/\bmodelo[:\s-]+([a-z0-9 .+\-/]{2,60})/i], normalized),
    processor: extractFirst([/\b(i[3579][- ]?\d{3,5}[a-z]{0,2}|ryzen\s*[3579]\s*\d{3,4}[a-z]{0,2})\b/i], normalized),
    ram: extractFirst([/\b(\d{1,3}\s?gb\s?(?:ram|ddr[345])?)\b/i], normalized),
    storage: extractFirst([/\b(\d{2,4}\s?(?:gb|tb)\s?(?:ssd|nvme|hd)?)\b/i], normalized),
    screenSize: extractFirst([/\b(\d{1,2}(?:[.,]\d{1,2})?\s?(?:\"|pol(?:egadas?)?))\b/i], normalized),
    voltage: extractFirst([/\b(110\/220v|110v|127v|220v|bivolt)\b/i], normalized),
    capacity: extractFirst([/\b(\d{1,5}\s?(?:l|litros|mah|btu|btus))\b/i], normalized),
    speed: extractFirst([/\b(\d{2,5}\s?(?:rpm|mb\/s|gbps|mhz|ghz))\b/i], normalized),
    interface: extractFirst([/\b(usb[- ]?c|usb\s?3\.0|hdmi|displayport|wifi\s?6|bluetooth)\b/i], normalized)
  };
}

export function buildRequiredTerms(
  description: string,
  attributes: ExtractedItemAttributes
) {
  const tokens = splitSearchTokens(description).filter((token) => token.length >= 3);
  const attributeTerms = Object.values(attributes)
    .filter((value): value is string => typeof value === "string" && value.trim().length > 0)
    .flatMap((value) => splitSearchTokens(value));

  return uniqueStrings([...tokens, ...attributeTerms]).slice(0, 14);
}

export function buildDefaultBannedTerms(attributes: ExtractedItemAttributes) {
  const tokens = [...DEFAULT_BANNED_TERMS];

  if (attributes.category === "informatica") {
    tokens.push("mouse", "teclado", "fonte", "memoria", "carregador");
  }

  return uniqueStrings(tokens);
}

export function buildNormalizedItemInput(input: {
  title: string;
  catmat?: string | null;
  catser?: string | null;
  unit?: string | null;
  quantity?: number | null;
}): NormalizedEditalItemInput {
  const normalizedDescription = normalizeItemDescription(input.title);
  const attributes = extractItemAttributes(input.title);

  return {
    title: compactSpaces(input.title.normalize("NFKC")),
    normalizedDescription,
    category: attributes.category,
    catmat: input.catmat?.trim() || null,
    catser: input.catser?.trim() || null,
    unit: normalizeUnit(input.unit),
    quantity:
      typeof input.quantity === "number" && Number.isFinite(input.quantity) ? input.quantity : null,
    requiredTerms: buildRequiredTerms(normalizedDescription, attributes),
    bannedTerms: buildDefaultBannedTerms(attributes),
    attributes
  };
}
