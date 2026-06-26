"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Payment = {
  id: string;
  installmentNumber: number;
  dueDate: string;
  valueCents: number;
  status: string;
  paidAt: string | null;
  paidValueCents: number | null;
  notes: string | null;
};

type PaymentScheduleCardProps = {
  opportunityId: string;
  className?: string;
};

function formatCents(cents: number): string {
  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL",
  }).format(cents / 100);
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR");
}

function daysUntil(isoDate: string): number {
  const target = new Date(isoDate);
  const now = new Date();
  return Math.ceil((target.getTime() - now.getTime()) / (1000 * 60 * 60 * 24));
}

const STATUS_LABELS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  PENDENTE: { label: "Pendente", variant: "secondary" },
  PAGO: { label: "Pago", variant: "default" },
  ATRASADO: { label: "Atrasado", variant: "destructive" },
  CANCELADO: { label: "Cancelado", variant: "destructive" },
};

export function PaymentScheduleCard({ opportunityId, className }: PaymentScheduleCardProps) {
  const [payments, setPayments] = useState<Payment[]>([]);
  const [loading, setLoading] = useState(true);
  const [markingId, setMarkingId] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/contracts/${opportunityId}/payments`)
      .then((r) => r.json())
      .then((data) => setPayments(data.payments ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [opportunityId]);

  const markPaid = async (paymentId: string) => {
    setMarkingId(paymentId);
    try {
      const res = await fetch(`/api/contracts/${opportunityId}/payments`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ paymentId }),
      });
      const data = await res.json();
      if (data.ok) {
        setPayments((prev) =>
          prev.map((p) =>
            p.id === paymentId
              ? { ...p, status: "PAGO", paidAt: new Date().toISOString() }
              : p
          )
        );
      }
    } catch {
      // ignore
    } finally {
      setMarkingId(null);
    }
  };

  if (loading) {
    return (
      <Card className={className}>
        <CardContent className="py-6">
          <p className="text-muted-foreground text-sm">Carregando pagamentos...</p>
        </CardContent>
      </Card>
    );
  }

  const totalValue = payments.reduce((sum, p) => sum + p.valueCents, 0);
  const totalPaid = payments.filter((p) => p.status === "PAGO").reduce((sum, p) => sum + (p.paidValueCents ?? p.valueCents), 0);

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-sm flex items-center justify-between">
          <span>Cronograma de Pagamentos</span>
          <span className="text-muted-foreground font-normal">
            {formatCents(totalPaid)} / {formatCents(totalValue)}
          </span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        {payments.length === 0 ? (
          <p className="text-muted-foreground text-sm">Nenhum pagamento agendado.</p>
        ) : (
          <div className="space-y-3">
            {payments.map((p) => {
              const days = p.status === "PENDENTE" ? daysUntil(p.dueDate) : null;
              return (
                <div key={p.id} className="flex items-center justify-between text-sm border-b pb-2 last:border-0 last:pb-0">
                  <div>
                    <p className="font-medium">
                      Parcela {p.installmentNumber}
                    </p>
                    <p className="text-muted-foreground text-xs">
                      Vencimento: {formatDate(p.dueDate)}
                      {days !== null && days <= 7 && days >= 0 && (
                        <span className="text-amber-600 ml-1">({days}d)</span>
                      )}
                      {days !== null && days < 0 && (
                        <span className="text-red-600 ml-1">(atrasado)</span>
                      )}
                    </p>
                    {p.paidAt && (
                      <p className="text-emerald-600 text-xs">Pago em {formatDate(p.paidAt)}</p>
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <span className="font-medium">{formatCents(p.valueCents)}</span>
                    <Badge variant={STATUS_LABELS[p.status]?.variant ?? "secondary"}>
                      {STATUS_LABELS[p.status]?.label ?? p.status}
                    </Badge>
                    {p.status === "PENDENTE" && (
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={markingId === p.id}
                        onClick={() => markPaid(p.id)}
                      >
                        {markingId === p.id ? "..." : "Pago"}
                      </Button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
