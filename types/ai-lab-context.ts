export type AiLabPageType =
  | "dashboard"
  | "radar"
  | "opportunity_details"
  | "organization"
  | "calendar"
  | "proposal"
  | "monitoring"
  | "ai_lab_workspace"
  | "generic";

export interface AiLabOpportunityContext {
  id?: string;
  pncpId?: string;
  object?: string;
  cleanObject?: string;
  modality?: string;
  portal?: string;
  agency?: string;
  municipality?: string;
  state?: string;
  estimatedValue?: string;
  proposalDeadline?: string;
  disputeDate?: string;
  sessionDate?: string;
  itemCount?: number;
}

export interface AiLabPageContext {
  sourceApp: "licitacheck";
  currentRoute: string;
  currentPageType: AiLabPageType;
  opportunity?: AiLabOpportunityContext;
  userIntent?: string;
  quickActionId?: string;
}

export interface AiLabChatRequest {
  message: string;
  quickActionId?: string;
  analysisMode: "quick" | "deep";
  context: AiLabPageContext;
}

export interface AiLabChatResponse {
  answer: string;
  confidence: "low" | "medium" | "high";
  limitations: string[];
  sources: string[];
}

export interface AiLabQuickAction {
  id: string;
  label: string;
  analysisMode: "quick" | "deep";
  defaultMessage: string;
}
