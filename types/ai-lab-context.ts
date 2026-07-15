// AI Lab was deprecated; types stub to unblock build

export interface AiLabChatMessage {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string;
}

export interface AiLabChatResponse {
  answer: string;
  confidence?: string;
  limitations?: string[];
  warning?: string;
  sources?: string[];
  message?: AiLabChatMessage;
  tokensUsed?: number;
}

export interface AiLabOpportunityContext {
  id: string;
  agency?: string;
  object?: string;
  pncpId?: string;
}

export type AiLabPageType =
  | "opportunity_details"
  | "proposal"
  | "radar"
  | "dashboard"
  | "unknown"
  | "organization"
  | "calendar"
  | "monitoring"
  | "tools"
  | "notifications"
  | "account"
  | "admin"
  | "ai_lab_workspace"
  | "generic";

export interface AiLabQuickAction {
  id: string;
  label: string;
  analysisMode: "quick" | "deep";
  defaultMessage: string;
}
