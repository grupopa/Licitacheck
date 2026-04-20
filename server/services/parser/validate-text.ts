import type { TextQualityReport } from "@/server/services/parser/types";

function normalizeWhitespace(value: string) {
  return value.replace(/\s+/g, " ").trim();
}

function countReadableWords(text: string) {
  const words = normalizeWhitespace(text).split(/\s+/).filter(Boolean);
  const readable = words.filter((word) => {
    const normalized = word.replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
    return normalized.length >= 2 && /[\p{L}]/u.test(normalized);
  });

  return {
    total: words.length,
    readable: readable.length
  };
}

export function validateTextQuality(input: {
  text: string;
  pageCount: number;
  fileSizeBytes?: number;
}): TextQualityReport {
  const text = input.text ?? "";
  const normalized = normalizeWhitespace(text);
  const readableWords = countReadableWords(normalized);
  const brokenEncodingCount = (normalized.match(/\uFFFD|�|Ã.|Â.|â€|[\x00-\x08\x0E-\x1F]/g) ?? []).length;
  const textLength = normalized.length;
  const characterDensity = input.fileSizeBytes
    ? textLength / Math.max(1, input.fileSizeBytes / 1024)
    : textLength / Math.max(1, input.pageCount);
  const readableWordPercentage =
    readableWords.total > 0 ? readableWords.readable / readableWords.total : 0;
  const brokenEncodingPercentage =
    textLength > 0 ? brokenEncodingCount / Math.max(1, textLength) : 1;
  const warnings: string[] = [];

  if (textLength < 300) {
    warnings.push("Texto extraido muito curto; PDF pode ser digitalizado ou conter imagem.");
  }

  if (characterDensity < 20) {
    warnings.push("Baixa densidade de caracteres por tamanho/pagina.");
  }

  if (readableWordPercentage < 0.45) {
    warnings.push("Baixo percentual de palavras legiveis.");
  }

  if (brokenEncodingPercentage > 0.015) {
    warnings.push("Sinais de encoding quebrado no texto extraido.");
  }

  const textQuality =
    textLength < 300 ||
    characterDensity < 12 ||
    readableWordPercentage < 0.35 ||
    brokenEncodingPercentage > 0.03
      ? "LOW"
      : textLength < 1000 ||
          characterDensity < 28 ||
          readableWordPercentage < 0.58 ||
          brokenEncodingPercentage > 0.01
        ? "MEDIUM"
        : "HIGH";

  return {
    textQuality,
    requiresOcr: textQuality === "LOW",
    characterDensity,
    readableWordPercentage,
    brokenEncodingPercentage,
    textLength,
    pageCount: input.pageCount,
    warnings
  };
}
