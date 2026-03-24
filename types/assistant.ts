export type AnalysisAssistantResponse = {
  headline: string;
  summary: string;
  requiredDocuments: string[];
  missingOrUnclear: string[];
  deadlines: string[];
  risks: string[];
  recommendedActions: string[];
  evidence: string[];
  confidenceNote: string;
};

export type AnalysisAssistantResult = {
  provider: "ollama" | "deterministic";
  model: string | null;
  generatedAt: string;
  question: string;
  response: AnalysisAssistantResponse;
  warning: string | null;
};

export type AnalysisAssistantHistoryItem = AnalysisAssistantResult & {
  id: string;
};
