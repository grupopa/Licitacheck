import { CheckCircle2, Sparkles } from "lucide-react";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrencyBRL } from "@/lib/format";

type PricingPlan = {
  id?: string;
  key: "STARTER" | "PRO" | "ENTERPRISE";
  name: string;
  description: string | null;
  priceMonthlyCents: number;
  analysesPerMonth: number;
  aiEnabled: boolean;
  exportEnabled: boolean;
  prioritySupport: boolean;
  teamSeats: number;
};

function getPlanFeatures(plan: PricingPlan) {
  return [
    `${plan.analysesPerMonth} análises por mês`,
    `${plan.teamSeats} assento(s)`,
    plan.aiEnabled ? "Resumo executivo com IA local" : "Motor determinístico sem IA local",
    plan.exportEnabled ? "Exportação e relatório imprimível" : "Sem exportação",
    plan.prioritySupport ? "Suporte prioritário" : "Suporte padrão"
  ];
}

export function PricingGrid({
  plans,
  showCallToAction = true,
  currentPlanKey
}: {
  plans: PricingPlan[];
  showCallToAction?: boolean;
  currentPlanKey?: PricingPlan["key"] | null;
}) {
  return (
    <div className="grid gap-5 xl:grid-cols-3">
      {plans.map((plan) => {
        const isFeatured = plan.key === "PRO";
        const isCurrent = currentPlanKey === plan.key;

        return (
          <Card
            key={plan.key}
            className={`relative overflow-hidden ${
              isFeatured
                ? "border-slate-900 bg-slate-950 text-white shadow-[0_28px_70px_-36px_rgba(15,23,42,0.78)]"
                : "surface-strong"
            }`}
          >
            {isFeatured ? (
              <div className="absolute right-4 top-4">
                <Badge className="gap-1 rounded-full bg-white/10 px-3 py-1 text-white">
                  <Sparkles className="h-3.5 w-3.5" />
                  Mais escolhido
                </Badge>
              </div>
            ) : null}
            <CardHeader className="space-y-4">
              <div>
                <p
                  className={`text-[11px] font-semibold uppercase tracking-[0.24em] ${
                    isFeatured ? "text-slate-400" : "text-muted-foreground"
                  }`}
                >
                  Plano
                </p>
                <CardTitle className={`mt-2 text-3xl ${isFeatured ? "text-white" : ""}`}>
                  {plan.name}
                </CardTitle>
              </div>
              <div>
                <p className={`text-4xl font-semibold tracking-tight ${isFeatured ? "text-white" : "text-slate-950"}`}>
                  {formatCurrencyBRL(plan.priceMonthlyCents)}
                </p>
                <p className={`mt-2 text-sm ${isFeatured ? "text-slate-300" : "text-muted-foreground"}`}>
                  por mês
                </p>
              </div>
              <p className={`text-sm leading-6 ${isFeatured ? "text-slate-300" : "text-slate-700"}`}>
                {plan.description}
              </p>
            </CardHeader>
            <CardContent className="space-y-5">
              <ul className="space-y-3">
                {getPlanFeatures(plan).map((feature) => (
                  <li
                    key={feature}
                    className={`flex items-start gap-3 rounded-[18px] px-3 py-2 ${
                      isFeatured ? "bg-white/5 text-slate-200" : "bg-secondary/35 text-slate-700"
                    }`}
                  >
                    <CheckCircle2 className={`mt-0.5 h-4 w-4 shrink-0 ${isFeatured ? "text-cyan-300" : "text-primary"}`} />
                    <span className="text-sm leading-6">{feature}</span>
                  </li>
                ))}
              </ul>

              {showCallToAction ? (
                isCurrent ? (
                  <div className={`rounded-[20px] border px-4 py-3 text-sm font-medium ${
                    isFeatured
                      ? "border-white/10 bg-white/5 text-slate-200"
                      : "border-success/30 bg-success/10 text-success"
                  }`}>
                    Plano atual
                  </div>
                ) : (
                  <Button asChild variant={isFeatured ? "secondary" : "default"} className="w-full">
                    <a href={currentPlanKey ? "/dashboard" : "/register"}>
                      {currentPlanKey ? "Solicitar mudança interna" : "Começar com este plano"}
                    </a>
                  </Button>
                )
              ) : null}
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
