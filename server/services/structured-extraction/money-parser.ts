import { normalizeSearchText } from "@/lib/text";

const MONEY_PATTERN = /\b(?:r\$\s*)?(?<value>\d{1,3}(?:\.\d{3})*(?:,\d{2})|\d+(?:,\d{2}))\b/gi;

const SMALL_NUMBERS: Record<string, number> = {
  um: 1,
  uma: 1,
  dois: 2,
  duas: 2,
  tres: 3,
  quatro: 4,
  cinco: 5,
  seis: 6,
  sete: 7,
  oito: 8,
  nove: 9,
  dez: 10,
  onze: 11,
  doze: 12,
  treze: 13,
  quatorze: 14,
  quinze: 15,
  vinte: 20,
  trinta: 30,
  quarenta: 40,
  cinquenta: 50,
  cem: 100,
  cento: 100
};

export type ParsedMoney = {
  raw: string;
  numeric: number;
  cents: number;
  index: number;
};

export function parseMoneyNumber(rawValue: string) {
  const amount = Number(rawValue.replace(/\./g, "").replace(",", "."));
  return Number.isFinite(amount) ? amount : null;
}

function parseMoneyWords(text: string): ParsedMoney[] {
  const normalized = normalizeSearchText(text);
  const match = normalized.match(/\b(?<words>(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove|dez|onze|doze|treze|quatorze|quinze|vinte|trinta|quarenta|cinquenta|cem|cento)(?:\s+e\s+(?:um|uma|dois|duas|tres|quatro|cinco|seis|sete|oito|nove))?)\s+mil\s+reais\b/i);
  if (!match?.groups?.words) {
    return [];
  }

  const total = match.groups.words
    .split(/\s+e\s+|\s+/)
    .reduce((sum, token) => sum + (SMALL_NUMBERS[token] ?? 0), 0);

  if (total <= 0) {
    return [];
  }

  return [{
    raw: match[0],
    numeric: total * 1000,
    cents: total * 1000 * 100,
    index: match.index ?? 0
  }];
}

export function parseMoneyValues(text: string): ParsedMoney[] {
  const values: ParsedMoney[] = [];

  for (const match of text.matchAll(MONEY_PATTERN)) {
    const rawNumber = match.groups?.value;
    if (!rawNumber) {
      continue;
    }
    const numeric = parseMoneyNumber(rawNumber);
    if (numeric == null) {
      continue;
    }
    values.push({
      raw: match[0],
      numeric,
      cents: Math.round(numeric * 100),
      index: match.index ?? 0
    });
  }

  return [...values, ...parseMoneyWords(text)].sort((left, right) => left.index - right.index);
}

export function formatMoneyBRL(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  }).format(value);
}
