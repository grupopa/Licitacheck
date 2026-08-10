"use client";

import { useEffect, useState } from "react";
import { DollarSign, TrendingUp, TrendingDown, AlertCircle, Clock, CheckCircle2 } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { SectionCard } from "@/components/workspace/ops-components";

interface FinancialSummary {
  postWinCaseId: string;
  awardedRevenueCents: number;
  invoicedRevenueCents: number;
  receivedRevenueCents: number;
  pendingPaymentCents: number;
  overdueCents: number;
  actualProfitCents: number;
  estimatedMarginPercent: number;
  actualMarginPercent: number;
  marginDiffPercent: number;
  invoices: Array<{
    id: string;
    invoiceNumber: string;
    totalCents: number;
    status: string;
    issuedAt: string;
    dueDate: string | null;
  }>;
  receivables: Array<{
    id: string;
    receivableNumber: string;
    totalCents: number;
    paidCents: number;
    outstandingCents: number;
    dueDate: string;
    status: string;
    isOverdue: boolean;
  }>;
}

interface FinancialSummaryPanelProps {
  postWinCaseId: string;
}

export function FinancialSummaryPanel({ postWinCaseId }: FinancialSummaryPanelProps) {
  const [data, setData] = useState<FinancialSummary | null>(null);
  const [loading, setLoading] = useState(true);

  async function fetchFinancialSummary() {
    setLoading(true);
    try {
      const res = await fetch(`/api/postwin/financial-summary?postWinCaseId=${postWinCaseId}`);
      if (res.ok) {
        const result = await res.json();
        setData(result);
      }
    } catch (error) {
      console.error("Error fetching financial summary:", error);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    fetchFinancialSummary();
  }, [postWinCaseId]);

  function formatCurrency(cents: number): string {
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
    }).format(cents / 100);
  }

  function formatPercent(value: number): string {
    return `${value >= 0 ? "+" : ""}${value.toFixed(1)}%`;
  }

  if (loading) {
    return (
      <SectionCard title="Resumo Financeiro" subtitle="Margem e recebimentos">
        <div className="space-y-4">
          <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
            {[1, 2, 3, 4].map((i) => (
              <Skeleton key={i} className="h-16 w-full" />
            ))}
          </div>
        </div>
      </SectionCard>
    );
  }

  if (!data) {
    return (
      <SectionCard title="Resumo Financeiro" subtitle="Margem e recebimentos">
        <div className="py-6 text-center text-sm text-muted-foreground">
          Nenhum dado financeiro disponível
        </div>
      </SectionCard>
    );
  }

  const marginColor = data.actualMarginPercent >= data.estimatedMarginPercent
    ? "text-success"
    : "text-destructive";

  return (
    <SectionCard title="Resumo Financeiro" subtitle="Margem e recebimentos">
      {/* Revenue & Collection */}
      <div className="mb-6 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <TrendingUp className="h-3 w-3" />
            Faturado
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {formatCurrency(data.invoicedRevenueCents)}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <CheckCircle2 className="h-3 w-3" />
            Recebido
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-success">
            {formatCurrency(data.receivedRevenueCents)}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <Clock className="h-3 w-3" />
            A receber
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums">
            {formatCurrency(data.pendingPaymentCents)}
          </div>
        </div>
        <div className="text-center">
          <div className="flex items-center justify-center gap-1 text-xs text-muted-foreground">
            <AlertCircle className="h-3 w-3" />
            Vencido
          </div>
          <div className="mt-1 text-lg font-semibold tabular-nums text-destructive">
            {formatCurrency(data.overdueCents)}
          </div>
        </div>
      </div>

      {/* Margin Comparison */}
      <div className="mb-6 rounded-lg border border-border/50 bg-muted/30 p-4">
        <div className="mb-2 text-xs text-muted-foreground">Margem</div>
        <div className="flex items-end justify-between">
          <div>
            <div className="text-xs text-muted-foreground">Prevista</div>
            <div className="text-xl font-semibold tabular-nums">{data.estimatedMarginPercent.toFixed(1)}%</div>
          </div>
          <div className="text-center">
            <div className="text-xs text-muted-foreground">Real</div>
            <div className={`text-2xl font-bold tabular-nums ${marginColor}`}>
              {data.actualMarginPercent.toFixed(1)}%
            </div>
          </div>
          <div className="text-right">
            <div className="text-xs text-muted-foreground">Diferença</div>
            <div className={`text-xl font-semibold tabular-nums ${data.marginDiffPercent >= 0 ? "text-success" : "text-destructive"}`}>
              {formatPercent(data.marginDiffPercent)}
            </div>
          </div>
        </div>
      </div>

      {/* Receivables List */}
      {data.receivables.length > 0 && (
        <div>
          <div className="mb-2 text-sm font-medium text-foreground">Títulos a receber</div>
          <div className="space-y-2">
            {data.receivables.map((rec) => (
              <div
                key={rec.id}
                className="flex items-center justify-between rounded-lg border border-border/50 bg-muted/30 p-3"
              >
                <div className="flex items-center gap-3">
                  <div>
                    <div className="font-medium">{rec.receivableNumber}</div>
                    <div className="text-xs text-muted-foreground">
                      Vencimento: {new Date(rec.dueDate).toLocaleDateString("pt-BR")}
                    </div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="font-medium tabular-nums">{formatCurrency(rec.totalCents)}</div>
                  <div className="flex items-center gap-2">
                    <span className="text-xs text-muted-foreground tabular-nums">
                      Recebido: {formatCurrency(rec.paidCents)}
                    </span>
                    {rec.isOverdue && (
                      <Badge variant="destructive" className="text-xs">Vencido</Badge>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}
    </SectionCard>
  );
}
