"use client";

import { useEffect, useState } from "react";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";

type Empenho = {
  id: string;
  empenhoNumber: string | null;
  empenhoDate: string | null;
  valueCents: number;
  description: string | null;
  status: string;
  createdAt: string;
};

type EmpenhoCardProps = {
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

const STATUS_LABELS: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  PENDENTE: { label: "Pendente", variant: "secondary" },
  EMITIDO: { label: "Emitido", variant: "default" },
  CANCELADO: { label: "Cancelado", variant: "destructive" },
};

export function EmpenhoCard({ opportunityId, className }: EmpenhoCardProps) {
  const [empenhos, setEmpenhos] = useState<Empenho[]>([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetch(`/api/contracts/${opportunityId}/empenho`)
      .then((r) => r.json())
      .then((data) => setEmpenhos(data.empenhos ?? []))
      .catch(() => {})
      .finally(() => setLoading(false));
  }, [opportunityId]);

  if (loading) {
    return (
      <Card className={className}>
        <CardContent className="py-6">
          <p className="text-muted-foreground text-sm">Carregando empenhos...</p>
        </CardContent>
      </Card>
    );
  }

  if (empenhos.length === 0) {
    return (
      <Card className={className}>
        <CardContent className="py-6">
          <p className="text-muted-foreground text-sm">Nenhum empenho registrado.</p>
        </CardContent>
      </Card>
    );
  }

  const totalEmpenhado = empenhos.reduce((sum, e) => sum + e.valueCents, 0);

  return (
    <Card className={className}>
      <CardHeader>
        <CardTitle className="text-sm flex items-center justify-between">
          <span>Empenhos</span>
          <span className="text-muted-foreground font-normal">{formatCents(totalEmpenhado)}</span>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <div className="space-y-3">
          {empenhos.map((e) => (
            <div key={e.id} className="flex items-center justify-between text-sm border-b pb-2 last:border-0 last:pb-0">
              <div>
                <p className="font-medium">{e.empenhoNumber ?? "S/N"}</p>
                <p className="text-muted-foreground text-xs">{formatDate(e.empenhoDate)}</p>
                {e.description && <p className="text-muted-foreground text-xs">{e.description}</p>}
              </div>
              <div className="flex items-center gap-2">
                <span className="font-medium">{formatCents(e.valueCents)}</span>
                <Badge variant={STATUS_LABELS[e.status]?.variant ?? "secondary"}>
                  {STATUS_LABELS[e.status]?.label ?? e.status}
                </Badge>
              </div>
            </div>
          ))}
        </div>
      </CardContent>
    </Card>
  );
}
