"use client";

import { Building2, Calendar, DollarSign, Package, ArrowRight } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { cn } from "@/lib/utils";

interface PostWinCase {
  id: string;
  caseName: string;
  status: string;
  agencyName: string | null;
  wonValueCents: number | null;
  wonAt: string | null;
  _count?: {
    instruments: number;
    executionItems: number;
    supplyOrders: number;
  };
}

interface PostWinCaseCardProps {
  postWinCase: PostWinCase;
  isSelected: boolean;
  onClick: () => void;
}

function resolveNextAction(postWinCase: PostWinCase): string | null {
  const hasInstrument = (postWinCase._count?.instruments || 0) > 0;
  const hasItems = (postWinCase._count?.executionItems || 0) > 0;
  const hasOrders = (postWinCase._count?.supplyOrders || 0) > 0;

  if (!hasInstrument) return "Cadastrar instrumento";
  if (!hasItems) return "Registrar itens de execução";
  if (!hasOrders) return "Emitir supply order";
  if (postWinCase.status === "DRAFT") return "Ativar caso";
  return null;
}

function resolveProgressStage(postWinCase: PostWinCase): {
  index: number;
  total: number;
  label: string;
} {
  const hasInstrument = (postWinCase._count?.instruments || 0) > 0;
  const hasItems = (postWinCase._count?.executionItems || 0) > 0;
  const hasOrders = (postWinCase._count?.supplyOrders || 0) > 0;

  const stages = [
    { label: "Ganho", done: true },
    { label: "Instrumento", done: hasInstrument },
    { label: "Itens", done: hasItems },
    { label: "Ordem", done: hasOrders }
  ];
  const next = stages.findIndex((stage) => !stage.done);
  const index = next === -1 ? stages.length - 1 : next;
  const label = stages[index]?.label ?? "Concluído";
  return { index, total: stages.length - 1, label };
}

export function PostWinCaseCard({
  postWinCase,
  isSelected,
  onClick,
}: PostWinCaseCardProps) {
  function formatCurrency(cents: number | null | undefined): string {
    if (!cents) return "R$ 0";
    return new Intl.NumberFormat("pt-BR", {
      style: "currency",
      currency: "BRL",
      maximumFractionDigits: 0,
    }).format(cents / 100);
  }

  function formatDate(dateStr: string | null | undefined): string {
    if (!dateStr) return "-";
    return new Date(dateStr).toLocaleDateString("pt-BR", {
      day: "2-digit",
      month: "short",
    });
  }

  return (
    <button
      onClick={onClick}
      className={cn(
        "w-full rounded-xl border bg-background p-4 text-left transition-all duration-200",
        isSelected
          ? "border-primary bg-primary/5 ring-2 ring-primary/20"
          : "border-border hover:border-primary/30 hover:bg-muted/50"
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 flex-1">
          <div className="flex items-center gap-2">
            <p className="truncate font-medium text-foreground">
              {postWinCase.caseName}
            </p>
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-muted-foreground">
            {postWinCase.agencyName && (
              <span className="flex items-center gap-1">
                <Building2 className="h-3 w-3" />
                <span className="truncate max-w-[120px]">
                  {postWinCase.agencyName}
                </span>
              </span>
            )}
            {postWinCase.wonAt && (
              <span className="flex items-center gap-1">
                <Calendar className="h-3 w-3" />
                {formatDate(postWinCase.wonAt)}
              </span>
            )}
          </div>
        </div>

        <div className="flex flex-col items-end gap-1">
          {postWinCase.wonValueCents && (
            <span className="text-sm font-semibold text-success">
              {formatCurrency(postWinCase.wonValueCents)}
            </span>
          )}
          <Badge
            variant={
              postWinCase.status === "ACTIVE"
                ? "success"
                : postWinCase.status === "DRAFT"
                  ? "warning"
                  : "neutral"
            }
            className="text-[10px]"
          >
            {postWinCase.status === "ACTIVE"
              ? "Ativo"
              : postWinCase.status === "DRAFT"
                ? "Rascunho"
                : postWinCase.status}
          </Badge>
        </div>
      </div>

      {/* Quick stats */}
      <div className="mt-3 flex items-center gap-3 border-t border-border/50 pt-3 text-xs">
        <span className="flex items-center gap-1 text-muted-foreground">
          <Package className="h-3 w-3" />
          {postWinCase._count?.executionItems || 0} itens
        </span>
        <span className="text-muted-foreground">
          {postWinCase._count?.instruments || 0} docs
        </span>
        <span className="text-muted-foreground">
          {postWinCase._count?.supplyOrders || 0} OS
        </span>
      </div>

      {/* Próxima ação — workflow-aware */}
      {resolveNextAction(postWinCase) ? (
        <div className="mt-3 flex items-center justify-between rounded-lg border border-primary/20 bg-primary/5 px-3 py-2">
          <span className="text-xs font-medium text-primary">
            {resolveNextAction(postWinCase)}
          </span>
          <ArrowRight className="h-3.5 w-3.5 text-primary" />
        </div>
      ) : null}

      {/* Progress stepper discreto: Ganho → Instrumento → Itens → Ordem */}
      {(() => {
        const stage = resolveProgressStage(postWinCase);
        return (
          <div className="mt-3 flex items-center gap-1.5">
            {[0, 1, 2, 3].map((i) => {
              const done = i <= stage.index;
              const current = i === stage.index && stage.index < stage.total;
              return (
                <div
                  key={i}
                  className={`h-1 flex-1 rounded-full transition-colors ${
                    done
                      ? current
                        ? "bg-primary"
                        : "bg-success/70"
                      : "bg-border"
                  }`}
                  aria-label={`Etapa ${i + 1}: ${["Ganho", "Instrumento", "Itens", "Ordem"][i]}`}
                />
              );
            })}
          </div>
        );
      })()}
    </button>
  );
}
