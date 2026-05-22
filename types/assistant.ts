export type AnalysisAssistantMode = "checklist" | "proposal";

export type AnalysisAssistantResponse = {
  mode: AnalysisAssistantMode;
  headline: string;
  summary: string;
  requiredDocuments: string[];
  missingOrUnclear: string[];
  deadlines: string[];
  risks: string[];
  recommendedActions: string[];
  evidence: string[];
  proposalDraft: string | null;
  proposalSections: string[];
  confidenceNote: string;
};

export type AnalysisAssistantResult = {
  provider: "ollama" | "gemini" | "groq" | "deepseek" | "openai" | "deterministic";
  model: string | null;
  generatedAt: string;
  question: string;
  mode: AnalysisAssistantMode;
  response: AnalysisAssistantResponse;
  warning: string | null;
};

export type AnalysisAssistantHistoryItem = AnalysisAssistantResult & {
  id: string;
};
