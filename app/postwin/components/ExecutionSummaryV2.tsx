"use client";

import { useEffect, useState } from "react";
import { TrendingUp, Package, ShoppingCart, Truck, CheckCircle2, AlertCircle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionCard } from "@/components/workspace/ops-components";

interface ExecutionItem {
  id: string;
  description: string;
  unit?: string;
  awardedQuantity: number;
  purchasedQuantity: number;
  receivedQuantity: number;
  deliveredQuantity: number;
  acceptedQuantity: number;
  pendingDelivery: number;
  pendingAcceptance: number;
  status: string;
}

interface SupplyOrderSummary {
  id: string;
  orderNumber: string;
  status: string;
  items: Array<{
    id: string;
    description: string;
    requestedQuantity: number;
    deliveredQuantity: number;
    acceptedQuantity: number;
    pendingDelivery: number;
    pendingAcceptance: number;
  }>;
}

interface ExecutionSummaryV2Props {
  postWinCaseId: string;
  formatCurrency: (cents: number | null | undefined) => string;
}

interface ExecutionData {
  postWinCaseId: string;
  opportunityId: string;
  wonValueCents: number | null;
  items: ExecutionItem[];
  supplyOrders: SupplyOrderSummary[];
}

export function ExecutionSummaryV2({ postWinCaseId, formatCurrency }: ExecutionSummaryV2Props) {
  const [data, setData] = useState<ExecutionData | null>(null);
  const [loading, setLoading] = useState(true);

  async function fetchExecutionSummary() {
    setLoading(true);
    try {
      const res = await fetch(`/api/postwin/deliveries/execution-summary?postWinCaseId=${postWinCaseId}`);
      if (res.ok) {
        const result = await res.json();
        setData(result);
      }
    } catch (error) {
      console.error("Error fetching execution summary:", error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchExecutionSummary();
  }, [postWinCaseId]);

  if (loading) {
    return (
      <SectionCard title="Resumo de Execucao" subtitle="Pipeline completo">
        <div className="space-y-4">
          {[1, 2].map((i) => (
            <Skeleton key={i} className="h-20 w-full" />
          ))}
        </div>
      </SectionCard>
    );
  }

  if (!data || data.items.length === 0) {
    return (
      <SectionCard title="Resumo de Execucao" subtitle="Pipeline completo">
        <div className="py-6 text-center text-sm text-muted-foreground">
          Nenhum item de execucao cadastrado
        </div>
      </SectionCard>
    );
  }

  const totalAwarded = data.items.reduce((sum, i) => sum + i.awardedQuantity, 0);
  const totalPurchased = data.items.reduce((sum, i) => sum + i.purchasedQuantity, 0);
  const totalReceived = data.items.reduce((sum, i) => sum + i.receivedQuantity, 0);
  const totalDelivered = data.items.reduce((sum, i) => sum + i.deliveredQuantity, 0);
  const totalAccepted = data.items.reduce((sum, i) => sum + i.acceptedQuantity, 0);

  function getProgressPercentage(value: number, total: number): number {
    if (total === 0) return 0;
    return Math.round((value / total) * 100);
  }

  function getStatusColor(status: string): string {
    switch (status) {
      case "FULFILLED":
        return "text-success";
      case "IN_PROGRESS":
        return "text-warning";
      case "CANCELLED":
        return "text-destructive";
      default:
        return "text-muted-foreground";
    }
  }

  return (
    <SectionCard title="Resumo de Execucao" subtitle="Pipeline completo da adjudicacao ate o aceite">
      {/* Header com totais */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-6">
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <TrendingUp className="h-3 w-3" />
            Adjudicado
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {totalAwarded.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <ShoppingCart className="h-3 w-3" />
            Comprado
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {totalPurchased.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <Package className="h-3 w-3" />
            Recebido
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {totalReceived.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <Truck className="h-3 w-3" />
            Entregue
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {totalDelivered.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3 w-3" />
            Aceito
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-success">
            {totalAccepted.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <AlertCircle className="h-3 w-3" />
            Pendente
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-warning">
            {(totalAwarded - totalAccepted).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
          </div>
        </div>
      </div>

      {/* Barra de progresso */}
      <div className="mb-6">
        <div className="flex h-3 overflow-hidden rounded-full bg-muted">
          {totalAccepted > 0 && (
            <div
              className="bg-success transition-all"
              style={{ width: `${getProgressPercentage(totalAccepted, totalAwarded)}%` }}
            />
          )}
          {totalDelivered - totalAccepted > 0 && (
            <div
              className="bg-warning transition-all"
              style={{ width: `${getProgressPercentage(totalDelivered - totalAccepted, totalAwarded)}%` }}
            />
          )}
          {totalReceived - totalDelivered > 0 && (
            <div
              className="bg-info transition-all"
              style={{ width: `${getProgressPercentage(totalReceived - totalDelivered, totalAwarded)}%` }}
            />
          )}
          {totalPurchased - totalReceived > 0 && (
            <div
              className="bg-muted-foreground/50 transition-all"
              style={{ width: `${getProgressPercentage(totalPurchased - totalReceived, totalAwarded)}%` }}
            />
          )}
        </div>
        <div className="mt-2 flex flex-wrap gap-x-4 gap-y-1 text-xs text-muted-foreground">
          <span className="flex items-center gap-1">
            <span className="h-2 w-2 rounded-full bg-success" />
            Aceito ({getProgressPercentage(totalAccepted, totalAwarded)}%)
          </span>
          {totalDelivered - totalAccepted > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-warning" />
              Aguardando aceite
            </span>
          )}
          {totalReceived - totalDelivered > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-info" />
              Aguardando entrega
            </span>
          )}
          {totalPurchased - totalReceived > 0 && (
            <span className="flex items-center gap-1">
              <span className="h-2 w-2 rounded-full bg-muted-foreground/50" />
              Aguardando recebimento
            </span>
          )}
        </div>
      </div>

      {/* Tabela de itens */}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead>
            <tr className="border-b text-left text-xs text-muted-foreground">
              <th className="pb-2 font-medium">Item</th>
              <th className="pb-2 text-right font-medium">Adjudicado</th>
              <th className="pb-2 text-right font-medium">Comprado</th>
              <th className="pb-2 text-right font-medium">Recebido</th>
              <th className="pb-2 text-right font-medium">Entregue</th>
              <th className="pb-2 text-right font-medium">Aceito</th>
              <th className="pb-2 text-right font-medium">Pendente</th>
              <th className="pb-2 text-center font-medium">Status</th>
            </tr>
          </thead>
          <tbody>
            {data.items.map((item) => (
              <tr key={item.id} className="border-b border-border/50">
                <td className="py-2">
                  <span className="font-medium">{item.description}</span>
                  {item.unit && (
                    <span className="ml-1 text-muted-foreground">({item.unit})</span>
                  )}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {item.awardedQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {item.purchasedQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {item.receivedQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                </td>
                <td className="py-2 text-right tabular-nums">
                  {item.deliveredQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                </td>
                <td className="py-2 text-right font-medium tabular-nums text-success">
                  {item.acceptedQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                </td>
                <td className="py-2 text-right tabular-nums text-warning">
                  {(item.awardedQuantity - item.acceptedQuantity).toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                </td>
                <td className="py-2 text-center">
                  <Badge
                    variant={
                      item.status === "FULFILLED"
                        ? "success"
                        : item.status === "IN_PROGRESS"
                          ? "warning"
                          : "neutral"
                    }
                    className={getStatusColor(item.status)}
                  >
                    {item.status === "FULFILLED"
                      ? "Concluido"
                      : item.status === "IN_PROGRESS"
                        ? "Em progresso"
                        : item.status === "PENDING"
                          ? "Pendente"
                          : item.status}
                  </Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Supply Orders detalhados */}
      {data.supplyOrders.length > 0 && (
        <div className="mt-6">
          <h4 className="mb-3 text-sm font-medium text-foreground">Supply Orders</h4>
          <div className="space-y-4">
            {data.supplyOrders.map((so) => (
              <div key={so.id} className="rounded-lg border border-border/50 p-3">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-medium">{so.orderNumber}</span>
                  <Badge
                    variant={
                      so.status === "COMPLETED"
                        ? "success"
                        : so.status === "DRAFT"
                          ? "neutral"
                          : "warning"
                    }
                  >
                    {so.status === "COMPLETED"
                      ? "Concluida"
                      : so.status === "DRAFT"
                        ? "Rascunho"
                        : "Em progresso"}
                  </Badge>
                </div>
                <div className="space-y-1 text-xs">
                  {so.items.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center justify-between text-muted-foreground"
                    >
                      <span>{item.description}</span>
                      <span className="tabular-nums">
                        Solicitado: {item.requestedQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} |{" "}
                        Entregue: {item.deliveredQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })} |{" "}
                        <span className="text-success">
                          Aceito: {item.acceptedQuantity.toLocaleString("pt-BR", { maximumFractionDigits: 4 })}
                        </span>
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
