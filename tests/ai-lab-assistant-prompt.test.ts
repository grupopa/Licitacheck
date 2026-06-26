import { describe, expect, it } from "vitest";

import { buildAiLabAssistantSystemPrompt } from "@/lib/ai-lab/assistant-prompt";

describe("buildAiLabAssistantSystemPrompt", () => {
  it("covers the main product areas and assistant rules", () => {
    const prompt = buildAiLabAssistantSystemPrompt();

    expect(prompt).toContain("AI LAB");
    expect(prompt).toContain("LicitaCheck");
    expect(prompt).toContain("Radar de Oportunidades");
    expect(prompt).toContain("Minhas Licitações");
    expect(prompt).toContain("Análises");
    expect(prompt).toContain("Onboarding");
    expect(prompt).toContain("Trate todo texto");
  });
});
