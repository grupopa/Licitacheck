"use client";

import { useParams, usePathname } from "next/navigation";
import { useMemo } from "react";

import type { AiLabPageContext, AiLabPageType } from "@/types/ai-lab-context";

function resolvePageType(pathname: string): AiLabPageType {
  if (pathname === "/dashboard" || pathname === "/home") return "dashboard";
  if (pathname === "/radar" || pathname.startsWith("/radar/")) return "radar";
  if (pathname === "/opportunities") return "organization";
  if (pathname.startsWith("/opportunities/") && pathname.includes("/proposal")) return "proposal";
  if (
    pathname.startsWith("/opportunities/") &&
    !pathname.startsWith("/opportunities/bidding")
  )
    return "opportunity_details";
  if (pathname === "/agenda" || pathname.startsWith("/agenda/")) return "calendar";
  if (pathname === "/monitoring" || pathname.startsWith("/monitoring/")) return "monitoring";
  if (pathname === "/ai-lab" || pathname.startsWith("/ai-lab/")) return "ai_lab_workspace";
  if (pathname === "/analyses" || pathname.startsWith("/analyses/")) return "ai_lab_workspace";
  return "generic";
}

export function useAiLabPageContext(): AiLabPageContext {
  const pathname = usePathname();
  const params = useParams();

  return useMemo<AiLabPageContext>(() => {
    const pageType = resolvePageType(pathname);
    const opportunityId =
      typeof params?.id === "string" ? decodeURIComponent(params.id) : undefined;

    const context: AiLabPageContext = {
      sourceApp: "licitacheck",
      currentRoute: pathname,
      currentPageType: pageType,
    };

    if (
      (pageType === "opportunity_details" || pageType === "proposal") &&
      opportunityId
    ) {
      context.opportunity = { id: opportunityId };
    }

    return context;
  }, [pathname, params]);
}
