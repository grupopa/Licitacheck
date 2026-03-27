import { afterEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { generateOllamaJson } from "@/server/services/ai/ollama-client";

describe("generateOllamaJson", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("normalizes the base URL and parses JSON payloads", async () => {
    const payload = {
      model: "qwen2.5:7b",
      response: JSON.stringify({
        executive_summary: "Resumo local."
      }),
      done: true
    };

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      text: async () => JSON.stringify(payload)
    });

    vi.stubGlobal("fetch", fetchMock);

    const result = await generateOllamaJson({
      baseUrl: "http://127.0.0.1:11434",
      model: "qwen2.5:7b",
      system: "system",
      prompt: "prompt",
      schema: z.object({
        executive_summary: z.string()
      }),
      timeoutMs: 5000
    });

    expect(fetchMock).toHaveBeenCalledWith(
      "http://127.0.0.1:11434/api/generate",
      expect.objectContaining({
        method: "POST"
      })
    );
    expect(result.model).toBe("qwen2.5:7b");
    expect(result.data.executive_summary).toBe("Resumo local.");
  });

  it("extracts the first JSON object when the model wraps the payload", async () => {
    const payload = {
      model: "qwen2.5:7b",
      response: '```json\n{"executive_summary":"Resumo com wrapper."}\n```',
      done: true
    };

    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue({
        ok: true,
        text: async () => JSON.stringify(payload)
      })
    );

    const result = await generateOllamaJson({
      baseUrl: "http://127.0.0.1:11434/api",
      model: "qwen2.5:7b",
      system: "system",
      prompt: "prompt",
      schema: z.object({
        executive_summary: z.string()
      }),
      timeoutMs: 5000
    });

    expect(result.data.executive_summary).toBe("Resumo com wrapper.");
  });
});
