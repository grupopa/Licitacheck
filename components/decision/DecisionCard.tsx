import { Lightbulb } from "lucide-react";

import { Card, CardContent } from "@/components/ui/card";
import { ActionableList } from "@/components/decision/ActionableList";
import { DecisionHeader } from "@/components/decision/DecisionHeader";
import { NextActionBox } from "@/components/decision/NextActionBox";
import { RiskList } from "@/components/decision/RiskList";
import type { DecisionEngineOutput } from "@/src/modules/decision-engine/domain/decision.types";
import { cn } from "@/lib/utils";

export function DecisionAnalysisCard({
  output,
  className
}: {
  output: DecisionEngineOutput;
  className?: string;
}) {
  const insights = output.additionalInsights.filter(Boolean).slice(0, 3);

  return (
    <Card className={cn("rounded-lg border border-[#E5E7EB] bg-white shadow-[0_24px_64px_-38px_rgba(15,23,42,0.55)]", className)}>
      <CardContent className="space-y-7 p-5 md:p-7">
        <DecisionHeader output={output} />

        <section className="rounded-lg border border-[#E5E7EB] bg-[#F8FAFC] px-5 py-4 shadow-sm">
          <p className="text-sm font-bold uppercase text-[#64748B]">Resumo executivo</p>
          <p className="mt-2 line-clamp-2 max-w-4xl text-base font-medium leading-7 text-[#1F2937]">
            {output.executiveMessage}
          </p>
        </section>

        <ActionableList items={output.actionableChecks} />

        <RiskList risks={output.risks} riskHighlights={output.riskHighlights} />

        {insights.length > 0 ? (
          <section className="space-y-3">
            <h3 className="text-lg font-bold text-[#111827]">Insights adicionais</h3>
            <ul className="grid gap-2">
              {insights.map((insight, index) => (
                <li key={`${insight}-${index}`} className="flex gap-3 text-sm leading-6 text-[#475569]">
                  <Lightbulb className="mt-0.5 h-5 w-5 shrink-0 text-[#2563EB]" />
                  <span className="line-clamp-2">{insight}</span>
                </li>
              ))}
            </ul>
          </section>
        ) : null}

        <NextActionBox nextAction={output.nextAction} />
      </CardContent>
    </Card>
  );
}

export { DecisionAnalysisCard as DecisionCard };
