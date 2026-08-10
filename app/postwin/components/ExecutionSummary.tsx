"use client";

import { Package, TrendingUp, CheckCircle2, Clock } from "lucide-react";
import { SectionCard } from "@/components/workspace/ops-components";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";

interface ExecutionItem {
  id: string;
  description: string;
  awardedQuantity: number | null;
  deliveredQuantity: number | null;
  unit: string | null;
  status: string;
}

interface PostWinCase {
  id: string;
  caseName: string;
  status: string;
  executionItems?: ExecutionItem[];
  supplyOrders?: Array<{
    id: string;
    orderNumber: string;
    status: string;
    items: Array<{
      id: string;
      description: string;
      requestedQuantity: number;
    }>;
  }>;
}

interface ExecutionSummaryProps {
  postWinCase: PostWinCase;
  formatCurrency: (cents: number | null | undefined) => string;
}

export function ExecutionSummary({
  postWinCase,
  formatCurrency,
}: ExecutionSummaryProps) {
  const items = postWinCase.executionItems || [];

  // Calculate totals
  const totalAwarded = items.reduce(
    (sum, item) => sum + (item.awardedQuantity || 0),
    0
  );
  const totalDelivered = items.reduce(
    (sum, item) => sum + (item.deliveredQuantity || 0),
    0
  );
  const fulfillmentRate =
    totalAwarded > 0 ? Math.round((totalDelivered / totalAwarded) * 100) : 0;

  // Get pending items
  const pendingItems = items.filter((item) => item.status === "PENDING");
  const completedItems = items.filter((item) => item.status === "COMPLETED");

  // Calculate remaining balance per item
  function getAvailableBalance(
    awarded: number | null,
    delivered: number | null
  ): number {
    return (awarded || 0) - (delivered || 0);
  }

  return (
    <SectionCard
      title="Saldo de Execução"
      subtitle={`${items.length} item(ns) no contrato`}
    >
      {items.length === 0 ? (
        <div className="py-8 text-center">
          <Package className="mx-auto h-12 w-12 text-muted-foreground/50" />
          <p className="mt-3 text-sm text-muted-foreground">
            Nenhum item de execução cadastrado
          </p>
          <p className="mt-1 text-xs text-muted-foreground/70">
            Adicione os itens do contrato para acompanhar o saldo disponível
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {/* Summary metrics */}
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="rounded-lg border border-border/50 bg-muted/30 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Package className="h-4 w-4" />
                Total contratado
              </div>
              <p className="mt-1 text-xl font-semibold tabular-nums text-foreground">
                {totalAwarded.toLocaleString("pt-BR")}
              </p>
            </div>
            <div className="rounded-lg border border-border/50 bg-muted/30 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <CheckCircle2 className="h-4 w-4" />
                Entregue
              </div>
              <p className="mt-1 text-xl font-semibold tabular-nums text-success">
                {totalDelivered.toLocaleString("pt-BR")}
              </p>
            </div>
            <div className="rounded-lg border border-border/50 bg-muted/30 p-3">
              <div className="flex items-center gap-2 text-xs text-muted-foreground">
                <Clock className="h-4 w-4" />
                Disponível
              </div>
              <p className="mt-1 text-xl font-semibold tabular-nums text-primary">
                {(totalAwarded - totalDelivered).toLocaleString("pt-BR")}
              </p>
            </div>
          </div>

          {/* Progress bar */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-sm">
              <span className="text-muted-foreground">Taxa de execução</span>
              <span className="font-medium text-foreground">
                {fulfillmentRate}%
              </span>
            </div>
            <Progress value={fulfillmentRate} className="h-2" />
          </div>

          {/* Status summary */}
          <div className="flex items-center gap-3 text-xs">
            <Badge variant="success" className="gap-1">
              <CheckCircle2 className="h-3 w-3" />
              {completedItems.length} concluído(s)
            </Badge>
            <Badge variant="warning" className="gap-1">
              <Clock className="h-3 w-3" />
              {pendingItems.length} pendente(s)
            </Badge>
          </div>

          {/* Items table */}
          <div className="overflow-hidden rounded-lg border border-border/50">
            <table className="w-full text-sm">
              <thead className="bg-muted/50">
                <tr>
                  <th className="px-3 py-2 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Item
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Unit.
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Contratado
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Entregue
                  </th>
                  <th className="px-3 py-2 text-right text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Disponível
                  </th>
                  <th className="px-3 py-2 text-center text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border/50">
                {items.slice(0, 5).map((item) => {
                  const available = getAvailableBalance(
                    item.awardedQuantity,
                    item.deliveredQuantity
                  );
                  const itemProgress =
                    item.awardedQuantity && item.awardedQuantity > 0
                      ? Math.round(
                          ((item.deliveredQuantity || 0) / item.awardedQuantity) *
                            100
                        )
                      : 0;

                  return (
                    <tr key={item.id} className="hover:bg-muted/30">
                      <td className="px-3 py-2.5">
                        <span className="line-clamp-1 text-foreground">
                          {item.description}
                        </span>
                      </td>
                      <td className="px-3 py-2.5 text-right text-muted-foreground">
                        {item.unit || "-"}
                      </td>
                      <td className="px-3 py-2.5 text-right font-medium tabular-nums text-foreground">
                        {(item.awardedQuantity || 0).toLocaleString("pt-BR")}
                      </td>
                      <td className="px-3 py-2.5 text-right tabular-nums text-success">
                        {(item.deliveredQuantity || 0).toLocaleString("pt-BR")}
                      </td>
                      <td
                        className={`px-3 py-2.5 text-right font-semibold tabular-nums ${
                          available > 0 ? "text-primary" : "text-muted-foreground"
                        }`}
                      >
                        {available.toLocaleString("pt-BR")}
                      </td>
                      <td className="px-3 py-2.5 text-center">
                        <div className="flex items-center justify-center gap-2">
                          <Progress
                            value={itemProgress}
                            className="h-1.5 w-12"
                          />
                          <Badge
                            variant={
                              item.status === "COMPLETED"
                                ? "success"
                                : item.status === "IN_PROGRESS"
                                  ? "info"
                                  : "warning"
                            }
                            className="text-[10px]"
                          >
                            {item.status === "COMPLETED"
                              ? "OK"
                              : item.status === "IN_PROGRESS"
                                ? "Em"
                                : "Pendente"}
                          </Badge>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            {items.length > 5 && (
              <div className="border-t border-border/50 bg-muted/30 px-3 py-2 text-center text-xs text-muted-foreground">
                + {items.length - 5} outro(s) item(ns)
              </div>
            )}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
