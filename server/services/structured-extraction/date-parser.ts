import { normalizeSearchText } from "@/lib/text";

const MONTHS: Record<string, string> = {
  janeiro: "01",
  fevereiro: "02",
  marco: "03",
  abril: "04",
  maio: "05",
  junho: "06",
  julho: "07",
  agosto: "08",
  setembro: "09",
  outubro: "10",
  novembro: "11",
  dezembro: "12"
};

const NUMERIC_DATE_PATTERN =
  /\b(?<date>\d{1,2}[/-]\d{1,2}[/-]\d{2,4})(?:\s*(?:as|às|a partir de|,|-)?\s*(?<time>\d{1,2}(?:(?::|h)\d{2}|h)?)\s*h?)?/gi;

const LONG_DATE_PATTERN =
  /\b(?<day>\d{1,2})\s+de\s+(?<month>janeiro|fevereiro|mar[cç]o|abril|maio|junho|julho|agosto|setembro|outubro|novembro|dezembro)\s+de\s+(?<year>\d{4})(?:\s*(?:as|às)?\s*(?<time>\d{1,2}(?:(?::|h)\d{2}|h)?)\s*h?)?/gi;

export type ParsedDateOccurrence = {
  raw: string;
  normalized: string;
  index: number;
};

function normalizeTime(value: string | undefined) {
  const safe = value?.replace("h", ":") ?? "00:00";
  const [hour = "00", minute = "00"] = safe.split(":");
  return `${String(Number(hour)).padStart(2, "0")}:${String(Number(minute)).padStart(2, "0")}`;
}

export function normalizeDateTime(day: string, month: string, year: string, time?: string) {
  const fullYear = year.length === 2 ? `20${year}` : year;
  const date = `${fullYear.padStart(4, "0")}-${String(Number(month)).padStart(2, "0")}-${String(Number(day)).padStart(2, "0")}`;
  return `${date} ${normalizeTime(time)}`;
}

export function parsePortugueseDates(text: string): ParsedDateOccurrence[] {
  const dates: ParsedDateOccurrence[] = [];

  for (const match of text.matchAll(NUMERIC_DATE_PATTERN)) {
    const date = match.groups?.date;
    if (!date) {
      continue;
    }
    const [day = "", month = "", year = ""] = date.split(/[/-]/);
    dates.push({
      raw: match[0],
      normalized: normalizeDateTime(day, month, year, match.groups?.time),
      index: match.index ?? 0
    });
  }

  for (const match of text.matchAll(LONG_DATE_PATTERN)) {
    const month = normalizeSearchText(match.groups?.month ?? "").replace("c", "c");
    const normalizedMonth = MONTHS[month.replace("marco", "marco")];
    if (!match.groups?.day || !normalizedMonth || !match.groups.year) {
      continue;
    }
    dates.push({
      raw: match[0],
      normalized: normalizeDateTime(match.groups.day, normalizedMonth, match.groups.year, match.groups.time),
      index: match.index ?? 0
    });
  }

  return dates.sort((left, right) => left.index - right.index);
}

export function asIsoLocal(value: string) {
  return value.replace(" ", "T");
}
