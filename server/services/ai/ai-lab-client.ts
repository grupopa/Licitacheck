// AI Lab was deprecated; this stub prevents build failures for callers that
// still import from the old service path.

export interface ChatWithAiLabParams {
  apiKey: string;
  message: string;
  sessionId?: string;
  quickActionId?: string | null;
  analysisMode?: string;
  context?: {
    sourceApp?: string;
    currentRoute?: string;
    currentPageType?: string;
    opportunity?: { id?: string; pncpId?: string; object?: string } | null;
  };
  userId?: string;
}

export interface ChatWithAiLabResult {
  analysisId?: string;
  provider?: string;
  confidence?: string;
  answer: string;
  limitations?: string[];
  warning?: string;
  sources?: string[];
}

export const chatWithAiLab = async (params: ChatWithAiLabParams): Promise<ChatWithAiLabResult | null> => {
  // AI Lab external service is deprecated and returns all zeros.
  // Return null so the caller falls back gracefully.
  return null;
};

export const getOrProvisionAiLabKey = async (_params: {
  userId: string;
  userName: string;
  userEmail: string;
  plan: string;
  currentKey: string | null;
}) => null;

export const getAiLabOrgProfile = async (_cnpj: string) => null;
