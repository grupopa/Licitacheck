import { z } from "zod";

export const finalDecisionV2Schema = z.object({
  decision: z.enum(["PARTICIPAR", "ANALISAR", "DESCARTAR"]),
  summary: z.string().min(1),
  favorPoints: z.array(z.string()),
  attentionPoints: z.array(z.string()),
  basicInfo: z.object({
    objeto: z.string().nullable(),
    orgao: z.string().nullable(),
    dataSessao: z.string().nullable(),
    valorEstimado: z.string().nullable()
  }),
  sourceVersion: z.literal("v2")
});

export type FinalDecisionV2 = z.infer<typeof finalDecisionV2Schema>;

export function executiveStatusToFinalDecision(
  status: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR" | null | undefined
) {
  if (status === "PRIORIZAR") {
    return "PARTICIPAR";
  }

  if (status === "ENTRAR_COM_CAUTELA") {
    return "ANALISAR";
  }

  return "DESCARTAR";
}

export function uniqueDecisionItems(items: Array<string | null | undefined>, maxItems: number) {
  const seen = new Set<string>();
  const result: string[] = [];

  for (const item of items) {
    const cleaned = item?.replace(/\s+/g, " ").trim();
    const key = cleaned?.toLowerCase();

    if (!cleaned || !key || seen.has(key)) {
      continue;
    }

    seen.add(key);
    result.push(cleaned);

    if (result.length >= maxItems) {
      break;
    }
  }

  return result;
}

export function normalizeFinalDecisionV2(value: unknown): FinalDecisionV2 | null {
  const parsed = finalDecisionV2Schema.safeParse(value);
  return parsed.success ? parsed.data : null;
}
