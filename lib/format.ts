import { formatCnpj, maskCnpj } from "@/lib/cnpj";

const BRAZIL_TIME_ZONE = "America/Sao_Paulo";

function coerceDate(value: Date | string) {
  return value instanceof Date ? value : new Date(value);
}

function padDatePart(value: number) {
  return String(value).padStart(2, "0");
}

function formatOfficialDateParts(day: string, month: string, year: string, hour?: string, minute?: string) {
  return hour && minute ? `${day}/${month}/${year} às ${hour}:${minute}` : `${day}/${month}/${year}`;
}

export function formatDate(value: Date | string) {
  const date = coerceDate(value);

  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: BRAZIL_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric"
  }).format(date);
}

export function formatDateTime(value: Date | string) {
  const date = coerceDate(value);
  const parts = new Intl.DateTimeFormat("pt-BR", {
    timeZone: BRAZIL_TIME_ZONE,
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false
  }).formatToParts(date);
  const readPart = (type: Intl.DateTimeFormatPartTypes) =>
    parts.find((part) => part.type === type)?.value ?? "";

  return `${readPart("day")}/${readPart("month")}/${readPart("year")} às ${readPart("hour")}:${readPart("minute")}`;
}

export function formatOfficialSessionDateTime(value: Date | string) {
  if (typeof value === "string") {
    const trimmed = value.trim();
    const br = trimmed.match(/(\d{2})\/(\d{2})\/(\d{4})(?:\s*(?:às|as)\s*(\d{2}):(\d{2}))?/i);

    if (br) {
      return formatOfficialDateParts(br[1], br[2], br[3], br[4], br[5]);
    }

    const iso = trimmed.match(/(\d{4})-(\d{2})-(\d{2})(?:[T\s](\d{2}):(\d{2}))?/);

    if (iso) {
      return formatOfficialDateParts(iso[3], iso[2], iso[1], iso[4], iso[5]);
    }
  }

  const date = coerceDate(value);

  if (Number.isNaN(date.getTime())) {
    return typeof value === "string" ? value.trim() : "";
  }

  return formatOfficialDateParts(
    padDatePart(date.getUTCDate()),
    padDatePart(date.getUTCMonth() + 1),
    String(date.getUTCFullYear()),
    padDatePart(date.getUTCHours()),
    padDatePart(date.getUTCMinutes())
  );
}

export function formatPercent(value: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "percent",
    maximumFractionDigits: 0
  }).format(value);
}

export function formatQuantity(value: number | string, unit?: string): string {
  const numericValue = typeof value === "number" ? value : Number(value);
  const formattedValue = Number.isFinite(numericValue)
    ? new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 4 }).format(numericValue)
    : String(value);

  return unit ? `${formattedValue} ${unit}` : formattedValue;
}

export function formatCurrencyBRL(valueInCents: number) {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(valueInCents / 100);
}

export function formatCompanyIdentifier(cnpj: string | null | undefined) {
  if (!cnpj) {
    return "Não aplicável";
  }

  return formatCnpj(cnpj);
}

export function maskCompanyIdentifier(cnpj: string | null | undefined) {
  if (!cnpj) {
    return "Não aplicável";
  }

  return maskCnpj(cnpj);
}

export function formatFileSize(bytes: number) {
  if (bytes < 1024) {
    return `${bytes} B`;
  }

  if (bytes < 1024 * 1024) {
    return `${(bytes / 1024).toFixed(1)} KB`;
  }

  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}
