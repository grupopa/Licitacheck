"use client";

import { useEffect, useState } from "react";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { formatCurrencyBRL } from "@/lib/format";

type PostSaleBiData = {
  totalContracts: number;
  totalValueCents: number;
  totalPaidCents: number;
  averageMarginPercent: number;
  byAgency: Array<{
    agency: string;
    contracts: number;
    totalValueCents: number;
    averageMarginPercent: number;
  }>;
  byMonth: Array<{
    month: string;
    contracts: number;
    totalValueCents: number;
  }>;
};

export function PostSaleBiPanel() {
  const [data, setData] = useState<PostSaleBiData | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch("/api/post-sale-bi")
      .then((r) => {
        if (!r.ok) throw new Error("Failed to fetch");
        return r.json();
      })
      .then(setData)
      .catch(() => {})
      .finally(() => setLoading(false));
  }, []);

  if (loading) return <p className="text-muted-foreground text-sm">Carregando...</p>;
  if (!data) return <p className="text-muted-foreground text-sm">Sem dados de BI.</p>;

  return (
    <div className="space-y-4">
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Resumo Pós-Venda</CardTitle>
        </CardHeader>
        <CardContent className="grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted-foreground">Contratos</p>
            <p className="text-lg font-semibold">{data.totalContracts}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Valor Total</p>
            <p className="text-lg font-semibold">{formatCurrencyBRL(data.totalValueCents)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Pago</p>
            <p className="text-lg font-semibold text-emerald-600">{formatCurrencyBRL(data.totalPaidCents)}</p>
          </div>
          <div>
            <p className="text-xs text-muted-foreground">Margem Média</p>
            <p className="text-lg font-semibold">
              {data.averageMarginPercent >= 0 ? "+" : ""}
              {data.averageMarginPercent.toFixed(1)}%
            </p>
          </div>
        </CardContent>
      </Card>

      {data.byAgency.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Por Órgão</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.byAgency.map((a) => (
                <div key={a.agency} className="flex items-center justify-between text-sm">
                  <span className="truncate">{a.agency}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">{a.contracts} contratos</span>
                    <Badge variant={a.averageMarginPercent >= 0 ? "default" : "destructive"}>
                      {a.averageMarginPercent >= 0 ? "+" : ""}
                      {a.averageMarginPercent.toFixed(1)}%
                    </Badge>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      {data.byMonth.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="text-sm">Por Mês</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-2">
              {data.byMonth.map((m) => (
                <div key={m.month} className="flex items-center justify-between text-sm">
                  <span>{m.month}</span>
                  <div className="flex items-center gap-2">
                    <span className="text-muted-foreground">{m.contracts} contratos</span>
                    <span className="font-medium tabular-nums">{formatCurrencyBRL(m.totalValueCents)}</span>
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
