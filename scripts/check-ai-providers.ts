import { config as loadEnv } from "dotenv";

loadEnv({ override: true });

const timeoutMs = Math.min(Number(process.env.AI_REQUEST_TIMEOUT_MS ?? 20_000) || 20_000, 25_000);

function maskUrl(value: string | undefined) {
  if (!value) {
    return null;
  }

  try {
    const url = new URL(value);
    return `${url.protocol}//${url.host}${url.pathname.replace(/\/$/, "")}`;
  } catch {
    return value.replace(/[A-Za-z0-9_-]{16,}/g, "***");
  }
}

function limitText(value: unknown, maxLength = 260) {
  return String(value ?? "")
    .replace(/[A-Za-z0-9_-]{24,}/g, "***")
    .slice(0, maxLength);
}

async function main() {
  const baseUrl = process.env.OPENAI_BASE_URL;
  const apiKey = process.env.OPENAI_API_KEY;
  const model = process.env.OPENAI_MODEL;
  const configured = Boolean(baseUrl?.trim() && apiKey?.trim() && model?.trim());
  const result = {
    provider: "openrouter",
    configured,
    baseUrl: maskUrl(baseUrl),
    model: model || null,
    ok: false as boolean,
    status: undefined as number | undefined,
    reason: configured ? undefined : "not_configured",
    sample: undefined as string | undefined
  };

  if (configured) {
    try {
      const response = await fetch(`${baseUrl!.replace(/\/+$/, "")}/chat/completions`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${apiKey}`,
          "HTTP-Referer": process.env.APP_BASE_URL ?? "http://localhost:3000",
          "X-OpenRouter-Title": "LicitaCheck"
        },
        body: JSON.stringify({
          model,
          messages: [
            {
              role: "system",
              content: "Voce e um teste de saude. Responda somente JSON valido."
            },
            {
              role: "user",
              content: 'Retorne exatamente este formato JSON: {"ok":true}'
            }
          ],
          max_tokens: 64,
          temperature: 0,
          response_format: { type: "json_object" }
        }),
        signal: AbortSignal.timeout(timeoutMs)
      });
      const text = await response.text();
      const parsed = JSON.parse(text) as {
        choices?: Array<{ message?: { content?: string } }>;
        error?: { message?: string };
      };

      const content = parsed.choices?.[0]?.message?.content || "";
      let jsonOk = false;
      try {
        const data = JSON.parse(content) as { ok?: unknown };
        jsonOk = data.ok === true;
      } catch {}

      result.ok = response.ok && jsonOk;
      result.status = response.status;
      result.reason = response.ok ? (jsonOk ? undefined : "invalid_json_response") : "http_error";
      result.sample = limitText(content || parsed.error?.message || text);
    } catch (error) {
      result.reason = error instanceof Error && error.name === "TimeoutError" ? "timeout" : "exception";
      result.sample = limitText(error instanceof Error ? error.message : error);
    }
  }

  console.log(
    JSON.stringify(
      {
        aiAnalysisEnabled: process.env.AI_ANALYSIS_ENABLED ?? null,
        activeProvider: "openai",
        timeoutMs,
        anyAvailable: result.ok,
        result
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
