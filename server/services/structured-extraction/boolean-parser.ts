import { normalizeSearchText } from "@/lib/text";

export type ParsedBoolean = {
  value: "sim" | "não" | "desconhecido";
  confidence: number;
  reason: string;
};

export function parseMeEppBoolean(text: string): ParsedBoolean {
  const normalized = normalizeSearchText(text);

  if (/\b(ampla concorrencia|nao\s+(?:sera\s+)?exclusiv|nao exclusivo)\b/i.test(normalized)) {
    return {
      value: "não",
      confidence: 0.9,
      reason: "Contexto declara ampla concorrencia ou ausencia de exclusividade."
    };
  }

  if (/\b(exclusiv[ao]|participacao exclusiva|beneficio me epp|microempresa|empresa de pequeno porte|me\/epp|me e epp)\b/i.test(normalized)) {
    return {
      value: "sim",
      confidence: 0.88,
      reason: "Contexto indica exclusividade ou beneficio ME/EPP."
    };
  }

  return {
    value: "desconhecido",
    confidence: 0,
    reason: "Sem evidencia textual suficiente."
  };
}
