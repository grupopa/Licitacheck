// AI Lab deprecated — stub to unblock build
"use client";

import { createContext, useContext } from "react";

export interface AiLabPageContextValue {
  pageType: "opportunity_details" | "proposal" | "radar" | "dashboard" | "unknown";
  currentRoute: string;
}

export const AiLabPageContext = createContext<AiLabPageContextValue>({
  pageType: "unknown",
  currentRoute: "",
});

export function useAiLabPageContext() {
  return useContext(AiLabPageContext);
}
