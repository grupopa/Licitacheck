// AI Lab deprecated — stub to unblock build
"use client";

import { createContext, useContext } from "react";
import type { AiLabPageType, AiLabOpportunityContext } from "@/types/ai-lab-context";

export interface AiLabRadarSummary {
  topItems: Array<{
    object: string;
    agency: string;
    uf?: string;
    estimatedValue?: string;
    disputeDate?: string;
  }>;
  totalVisible: number;
}

export interface AiLabRegisteredContextValue {
  isRegistered: boolean;
  radarSummary: AiLabRadarSummary | null;
  openChat: () => void;
  closeChat: () => void;
  isOpen: boolean;
  pageType?: AiLabPageType;
  opportunity?: AiLabOpportunityContext | null;
  currentPageType?: string;
}

export const AiLabRegisteredContext = createContext<AiLabRegisteredContextValue>({
  isRegistered: false,
  radarSummary: null,
  openChat: () => {},
  closeChat: () => {},
  isOpen: false,
});

export interface AiLabPageContextValue {
  pageType?: AiLabPageType;
  currentPageType?: string;
  opportunity?: AiLabOpportunityContext | null;
}

export const AiLabPageContext = createContext<AiLabPageContextValue>({});

export function useAiLabRegisteredContext() {
  return useContext(AiLabRegisteredContext);
}
