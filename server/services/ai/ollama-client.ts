import { z } from "zod";

const ollamaResponseSchema = z.object({
  model: z.string().min(1),
  response: z.string(),
  done: z.boolean().optional()
});

function resolveGenerateUrl(baseUrl: string) {
  const normalized = baseUrl.replace(/\/+$/, "");

  if (normalized.endsWith("/api/generate")) {
    return normalized;
  }

  if (normalized.endsWith("/api")) {
    return `${normalized}/generate`;
  }

  return `${normalized}/api/generate`;
}

function parseJsonObject(payload: string) {
  const direct = payload.trim();

  try {
    return JSON.parse(direct) as unknown;
  } catch {}

  const start = direct.indexOf("{");
  const end = direct.lastIndexOf("}");

  if (start >= 0 && end > start) {
    return JSON.parse(direct.slice(start, end + 1)) as unknown;
  }

  throw new Error("Ollama response did not contain a valid JSON object.");
}

export async function generateOllamaJson<T>(input: {
  baseUrl: string;
  model: string;
  system: string;
  prompt: string;
  schema: z.ZodType<T>;
  timeoutMs: number;
  keepAlive?: string;
}) {
  const response = await fetch(resolveGenerateUrl(input.baseUrl), {
    method: "POST",
    headers: {
      "Content-Type": "application/json"
    },
    body: JSON.stringify({
      model: input.model,
      system: input.system,
      prompt: input.prompt,
      format: "json",
      stream: false,
      keep_alive: input.keepAlive,
      options: {
        temperature: 0.2
      }
    }),
    signal: AbortSignal.timeout(input.timeoutMs)
  });

  if (!response.ok) {
    throw new Error(`Ollama request failed with status ${response.status}.`);
  }

  const payload = ollamaResponseSchema.parse(await response.json());
  const data = input.schema.parse(parseJsonObject(payload.response));

  return {
    model: payload.model,
    data
  };
}
