"use client";

import { useCallback, useEffect, useState } from "react";
import { Loader2, ScrollText, Save } from "lucide-react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ContractProgressBar } from "@/components/contract/contract-progress-bar";
import { Badge } from "@/components/ui/badge";
import { formatCurrencyBRL } from "@/lib/format";
import { cn } from "@/lib/utils";

type Contract = {
  id: string;
  contractNumber: string | null;
  signingDate: string | null;
  startDate: string | null;
  endDate: string | null;
  contractValueCents: number | null;
  paymentMethod: string | null;
  paymentTerms: string | null;
  installments: number | null;
  hasRetention: boolean;
  retentionPercent: number | null;
  status: string;
  currentDeliveryProgress: number;
  notes: string | null;
};

type ContractPanelProps = {
  opportunityId: string;
  stage: string;
  className?: string;
};

const STATUS_LABELS: Record<string, { label: string; variant: "neutral" | "info" | "success" | "warning" | "destructive" }> = {
  DRAFT: { label: "Rascunho", variant: "neutral" },
  SIGNED: { label: "Assinado", variant: "info" },
  ACTIVE: { label: "Ativo", variant: "success" },
  SUSPENDED: { label: "Suspenso", variant: "warning" },
  CONCLUDED: { label: "Concluído", variant: "success" },
  CANCELLED: { label: "Cancelado", variant: "destructive" },
};

function formatCents(cents: number | null): string {
  if (cents === null) return "—";
  return formatCurrencyBRL(cents);
}

function formatDateValue(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR");
}

function formatDate(iso: string | null): string {
  if (!iso) return "—";
  return new Date(iso).toLocaleDateString("pt-BR");
}

export function ContractPanel({ opportunityId, stage, className }: ContractPanelProps) {
  const [contract, setContract] = useState<Contract | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const isPostDecision = [
    "PROPOSTA_ENVIADA",
    "RESULTADO_LICITACAO",
    "EM_ENTREGA",
    "CONTRATADA",
    "HOMOLOGADA",
    "FINALIZADA",
    "GANHA",
  ].includes(stage);

  const fetchContract = useCallback(async () => {
    if (!isPostDecision) return;
    setLoading(true);
    try {
      const res = await fetch(`/api/contracts/${opportunityId}`);
      if (!res.ok) throw new Error("Falha ao carregar contrato");
      const data = await res.json();
      setContract(data.contract);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro desconhecido");
    } finally {
      setLoading(false);
    }
  }, [opportunityId, isPostDecision]);

  useEffect(() => {
    void fetchContract();
  }, [fetchContract]);

  if (!isPostDecision) {
    return null;
  }

  const handleSave = async (field: string, value: unknown) => {
    if (!contract) return;
    setSaving(true);
    try {
      const res = await fetch(`/api/contracts/${opportunityId}`, {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ [field]: value }),
      });
      if (!res.ok) throw new Error("Falha ao salvar");
      const data = await res.json();
      setContract(data.contract);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Erro ao salvar");
    } finally {
      setSaving(false);
    }
  };

  if (loading) {
    return (
      <div className={cn("flex items-center justify-center p-8", className)}>
        <Loader2 className="h-5 w-5 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (!contract) return null;

  const statusConfig = STATUS_LABELS[contract.status] ?? STATUS_LABELS.DRAFT;

  return (
    <div className={cn("rounded-xl border border-border bg-background p-4", className)}>
      <div className="flex items-center gap-3">
        <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-success/10">
          <ScrollText className="h-5 w-5 text-success" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-semibold text-foreground">Contrato</p>
          <Badge variant={statusConfig.variant} className="mt-0.5">{statusConfig.label}</Badge>
        </div>
      </div>

      {/* Contract lifecycle progress */}
      <div className="mt-4">
        <ContractProgressBar currentStage={stage} />
      </div>

      {/* Delivery progress */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Entrega</span>
          <span>{contract.currentDeliveryProgress}%</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-success transition-all"
            style={{ width: `${contract.currentDeliveryProgress}%` }}
          />
        </div>
      </div>

      {/* Key fields */}
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <span className="text-muted-foreground">Valor</span>
          <p className="font-medium">{formatCents(contract.contractValueCents)}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Vigência</span>
          <p className="font-medium">
            {formatDateValue(contract.startDate)} → {formatDateValue(contract.endDate)}
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">Nº Contrato</span>
          <p className="font-medium">{contract.contractNumber ?? "—"}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Pagamento</span>
          <p className="font-medium">{contract.paymentMethod ?? "—"}</p>
        </div>
      </div>

      {error && (
        <p className="mt-2 text-xs text-destructive">{error}</p>
      )}
    </div>
  );
}
