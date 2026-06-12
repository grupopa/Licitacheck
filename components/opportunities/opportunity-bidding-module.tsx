"use client";

import type { Route } from "next";
import Link from "next/link";
import { useMemo, useState } from "react";
import { ArrowRight } from "lucide-react";

import { OpportunityBidStrategyPanel } from "@/components/opportunities/opportunity-bid-strategy-panel";
import { Button } from "@/components/ui/button";
import { formatOfficialSessionDateTime } from "@/lib/format";

type BiddingOpportunityOption = {
  id: string;
  caseName: string;
  agency: string;
  sessionDate: string;
};

export function OpportunityBiddingModule({
  opportunities
}: {
  opportunities: BiddingOpportunityOption[];
}) {
  const [selectedAnalysisId, setSelectedAnalysisId] = useState(opportunities[0]?.id ?? "");

  const selectedOpportunity = useMemo(
    () => opportunities.find((item) => item.id === selectedAnalysisId) ?? null,
    [opportunities, selectedAnalysisId]
  );

  if (opportunities.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4">
      <section className="rounded-xl border border-border bg-background p-4 dark:border-border dark:bg-card">
        <p className="text-[11px] font-semibold uppercase tracking-[0.2em] text-muted-foreground">
          Selecionar licitacao
        </p>
        <div className="mt-3 grid gap-3 lg:grid-cols-[minmax(0,1fr)_auto] lg:items-end">
          <div className="space-y-2">
            <label
              htmlFor="bidding-opportunity-select"
              className="text-sm font-medium text-foreground"
            >
              Licitacao para configurar lances
            </label>
            <select
              id="bidding-opportunity-select"
              value={selectedAnalysisId}
              onChange={(event) => setSelectedAnalysisId(event.target.value)}
              className="h-11 w-full rounded-lg border border-[#D0D5DD] bg-card px-3 text-sm text-foreground outline-none ring-0 focus:border-[#93C5FD] dark:border-border dark:bg-background dark:text-foreground"
            >
              {opportunities.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.caseName}
                </option>
              ))}
            </select>
            {selectedOpportunity ? (
              <p className="text-sm text-muted-foreground">
                {selectedOpportunity.agency} | Sessao {formatOfficialSessionDateTime(selectedOpportunity.sessionDate)}
              </p>
            ) : null}
          </div>

          {selectedOpportunity ? (
            <Button asChild variant="outline" className="border-[#D0D5DD]">
              <Link href={`/opportunities/${selectedOpportunity.id}` as Route} className="gap-2">
                Abrir analise completa
                <ArrowRight className="h-4 w-4" />
              </Link>
            </Button>
          ) : null}
        </div>
      </section>

      {selectedAnalysisId ? <OpportunityBidStrategyPanel analysisId={selectedAnalysisId} /> : null}
    </div>
  );
}
