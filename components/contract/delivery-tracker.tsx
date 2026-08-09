"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { formatCurrencyBRL, formatDate } from "@/lib/format";

type Delivery = {
  id: string;
  deliveryDate: string | null;
  description: string | null;
  deliveredQuantity: number | null;
  totalQuantity: number | null;
  unit: string | null;
  valueCents: number | null;
  status: string;
  notes: string | null;
  createdAt: string;
};

type DeliveryTrackerProps = {
  opportunityId: string;
  contractProgress?: number;
  className?: string;
};

function formatCents(cents: number | null): string {
  if (cents === null) return "—";
  return formatCurrencyBRL(cents);
}

const STATUS_LABELS: Record<string, { label: string; variant: "neutral" | "info" | "success" | "warning" | "destructive" | "outline" }> = {
  PENDENTE: { label: "Pendente", variant: "warning" },
  ENTREGUE: { label: "Entregue", variant: "info" },
  APROVADO: { label: "Aprovado", variant: "success" },
  REJEITADO: { label: "Rejeitado", variant: "destructive" },
  PARCIAL: { label: "Parcial", variant: "neutral" },
};

export function DeliveryTracker({ opportunityId, contractProgress, className }: DeliveryTrackerProps) {
  const [deliveries, setDeliveries] = useState<Delivery[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/contracts/${opportunityId}/deliveries`)
      .then((r) => r.json())
      .then((data) => setDeliveries(data.deliveries ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [opportunityId]);

  if (loading) {
    return (
      <Card className={className}>
        <CardContent className="py-6">
          <p className="text-muted-foreground text-sm">Carregando entregas...</p>
        </CardContent>
      </Card>
    );
  }

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-sm flex items-center justify-between">
          <span>Entregas</span>
          {contractProgress !== undefined && (
            <span className="text-muted-foreground font-normal">{contractProgress}%</span>
          )}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {contractProgress !== undefined && (
          <div className="mb-4">
            <div className="h-2 rounded-full bg-muted overflow-hidden">
              <div
                className="h-full rounded-full bg-emerald-500 transition-all"
                style={{ width: `${Math.min(contractProgress, 100)}%` }}
              />
            </div>
          </div>
        )}

        {deliveries.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhuma entrega registrada.</p>
        ) : (
          <div className="space-y-3">
            {deliveries.map((d) => (
              <div key={d.id} className="flex items-center justify-between text-sm border-b pb-2 last:border-0 last:pb-0">
                <div>
                  <p className="font-medium">{d.description ?? `Entrega ${d.deliveryDate ? formatDate(d.deliveryDate) : ""}`}</p>
                  <p className="text-muted-foreground text-xs">
                    {d.deliveryDate ? formatDate(d.deliveryDate) : "—"}
                    {d.deliveredQuantity !== null && d.totalQuantity !== null && (
                      <> — {d.deliveredQuantity}/{d.totalQuantity}{d.unit ? ` ${d.unit}` : ""}</>
                    )}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className="font-medium tabular-nums">{formatCents(d.valueCents)}</span>
                  <Badge variant={STATUS_LABELS[d.status]?.variant ?? "secondary"}>
                    {STATUS_LABELS[d.status]?.label ?? d.status}
                  </Badge>
                </div>
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
