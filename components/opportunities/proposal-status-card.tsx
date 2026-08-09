"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ArrowRight,
  CheckCircle2,
  FileText,
  Loader2,
  Send,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";

type Proposal = {
  id: string;
  proposalNumber: string;
  status: string;
  totalValue: number;
  proposalDeadline: string | null;
  items: Array<{ id: string }>;
  createdAt: string;
};

type ProposalStatusCardProps = {
  opportunityId: string;
  proposal: Proposal | null;
  className?: string;
};

const STATUS_CONFIG: Record<
  string,
  {
    label: string;
    description: string;
    icon: React.ComponentType<{ className?: string }>;
    color: string;
    bgColor: string;
    borderColor: string;
    progressPercent: number;
  }
> = {
  DRAFT: {
    label: "Rascunho",
    description: "Proposta em preparação. Complete os itens e revise antes de enviar.",
    icon: FileText,
    color: "text-amber-600",
    bgColor: "bg-amber-50",
    borderColor: "border-amber-500/20",
    progressPercent: 30,
  },
  GENERATED: {
    label: "Gerada",
    description: "Proposta pronta. Revise os valores e envie na sessão pública.",
    icon: CheckCircle2,
    color: "text-primary",
    bgColor: "bg-primary/10",
    borderColor: "border-blue-500/20",
    progressPercent: 70,
  },
  SENT: {
    label: "Enviada",
    description: "Proposta enviada. Aguarde resultado da sessão pública.",
    icon: Send,
    color: "text-emerald-600",
    bgColor: "bg-emerald-50",
    borderColor: "border-emerald-500/20",
    progressPercent: 100,
  },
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

export function ProposalStatusCard({
  opportunityId,
  proposal,
  className,
}: ProposalStatusCardProps) {
  const router = useRouter();
  const [loading, setLoading] = useState(false);
  const [sendError, setSendError] = useState(false);

  if (!proposal) {
    return (
      <div
        className={cn(
          "rounded-xl border border-dashed border-border bg-muted/20 p-4",
          className
        )}
      >
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-muted">
            <FileText className="h-5 w-5 text-muted-foreground" />
          </div>
          <div>
            <p className="text-sm font-semibold text-foreground">Proposta</p>
            <p className="text-xs text-muted-foreground">
              Nenhum rascunho criado. A proposta será gerada ao decidir PARTICIPAR.
            </p>
          </div>
        </div>
      </div>
    );
  }

  const config = STATUS_CONFIG[proposal.status] ?? STATUS_CONFIG.DRAFT;
  const Icon = config.icon;
  const isDraft = proposal.status === "DRAFT";
  const itemCount = proposal.items.length;

  const handleSendProposal = async () => {
    setLoading(true);
    setSendError(false);
    try {
      const res = await fetch(
        `/api/opportunities/${opportunityId}/pipeline-stage`,
        {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ stage: "PROPOSTA_ENVIADA" }),
        }
      );
      if (res.ok) {
        router.refresh();
      } else {
        setSendError(true);
      }
    } catch {
      setSendError(true);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div
      className={cn(
        "rounded-xl border p-4",
        config.borderColor,
        config.bgColor,
        className
      )}
    >
      <div className="flex items-center gap-3">
        <div
          className={cn(
            "flex h-9 w-9 items-center justify-center rounded-lg",
            config.bgColor
          )}
        >
          <Icon className={cn("h-5 w-5", config.color)} />
        </div>
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className={cn("text-sm font-semibold", config.color)}>
              {config.label}
            </p>
            <span className="rounded-full bg-black/5 px-1.5 py-0.5 text-xs font-medium text-muted-foreground">
              {proposal.proposalNumber}
            </span>
          </div>
          <p className="mt-0.5 text-xs text-muted-foreground">
            {config.description}
          </p>
        </div>
      </div>

      {/* Progress bar */}
      <div className="mt-3">
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>Preparação</span>
          <span>{config.progressPercent}%</span>
        </div>
        <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-black/15">
          <div
            className={cn(
              "h-full rounded-full transition-all",
              config.color.replace("text-", "bg-")
            )}
            style={{ width: `${config.progressPercent}%` }}
          />
        </div>
      </div>

      {/* Key fields */}
      <div className="mt-3 grid grid-cols-2 gap-2 text-xs">
        <div>
          <span className="text-muted-foreground">Itens</span>
          <p className="font-medium">{itemCount}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Valor total</span>
          <p className="font-medium tabular-nums">{formatCents(proposal.totalValue)}</p>
        </div>
        <div>
          <span className="text-muted-foreground">Prazo envio</span>
          <p className="font-medium">
            {formatDate(proposal.proposalDeadline)}
          </p>
        </div>
        <div>
          <span className="text-muted-foreground">Criada em</span>
          <p className="font-medium">{formatDate(proposal.createdAt)}</p>
        </div>
      </div>

      {/* Action */}
      {isDraft && itemCount > 0 && (
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            variant="outline"
            className="h-7 gap-1 text-xs"
            onClick={() =>
              router.push(`/opportunities/${opportunityId}/proposal`)
            }
          >
            <FileText className="h-3 w-3" />
            Editar proposta
          </Button>
        </div>
      )}

      {proposal.status === "GENERATED" && (
        <div className="mt-3 flex justify-end">
          <Button
            size="sm"
            className="h-7 gap-1 text-xs"
            onClick={handleSendProposal}
            disabled={loading}
          >
            {loading ? (
              <Loader2 className="h-3 w-3 animate-spin" />
            ) : (
              <Send className="h-3 w-3" />
            )}
            Marcar como enviada
          </Button>
        </div>
      )}

      {sendError && (
        <p className="mt-2 text-right text-xs text-rose-600">Falha ao enviar. Tente novamente.</p>
      )}
    </div>
  );
}
