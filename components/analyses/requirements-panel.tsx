"use client";

import { FileText } from "lucide-react";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";

import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { REQUIREMENT_CATEGORY_LABELS } from "@/lib/constants";
import type { AnalysisDetailView, ExtractedRequirementView } from "@/types/view-models";

const requirementCategories = Object.entries(REQUIREMENT_CATEGORY_LABELS) as Array<
  [keyof typeof REQUIREMENT_CATEGORY_LABELS, string]
>;

export function RequirementsPanel({ analysis }: { analysis: AnalysisDetailView }) {
  const sourceDocuments = analysis.uploadedDocuments.filter(
    (document) =>
      document.bucket === "EDITAL" || document.bucket === "TERMO_REFERENCIA"
  );
  const hasSourceDocuments = sourceDocuments.length > 0;
  const hasUnreadableSourceDocuments = sourceDocuments.some(
    (document) => document.extractionStatus !== "EXTRACTED" || document.unreadable
  );

  if (analysis.extractedRequirements.length === 0) {
    return (
      <EmptyState
        icon={FileText}
        title={hasSourceDocuments ? "Nenhum requisito extraído ainda" : "Nenhum requisito extraído"}
        description={
          hasSourceDocuments
            ? hasUnreadableSourceDocuments
              ? "O edital ou o termo já foi enviado, mas o texto ainda não pôde ser estruturado. Reprocesse a análise para tentar nova extração; se o PDF for imagem, pode ser necessária revisão manual."
              : "O edital ou o termo já foi enviado. Reprocesse a análise para regenerar o checklist estruturado."
            : "Envie o edital ou o termo de referência para que o checklist estruturado seja gerado."
        }
      />
    );
  }

  return (
    <div className="space-y-4">
      {analysis.extractedRequirements.map((requirement) => (
        <RequirementCard
          key={requirement.id}
          analysisId={analysis.id}
          requirement={requirement}
        />
      ))}
    </div>
  );
}

function RequirementCard({
  analysisId,
  requirement
}: {
  analysisId: string;
  requirement: ExtractedRequirementView;
}) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);

  return (
    <Card>
      <CardContent className="grid gap-5 p-6 lg:grid-cols-[1.1fr_0.9fr]">
        <div className="space-y-4">
          <div className="flex flex-wrap items-center gap-3">
            <StatusBadge status={requirement.requirementMatch?.status ?? "MANUAL_REVIEW"} />
            <span className="rounded-full bg-secondary px-3 py-1 text-xs font-semibold text-slate-700">
              {REQUIREMENT_CATEGORY_LABELS[requirement.category]}
            </span>
            {requirement.manualEdited ? (
              <span className="rounded-full bg-primary/10 px-3 py-1 text-xs font-semibold text-primary">
                Editado manualmente
              </span>
            ) : null}
          </div>
          <div>
            <h3 className="text-lg font-semibold">{requirement.title}</h3>
            <p className="mt-2 text-sm text-muted-foreground">
              {requirement.description}
            </p>
          </div>
          {requirement.sourceExcerpt ? (
            <div className="rounded-2xl border border-border bg-secondary/40 p-4 text-sm text-slate-700">
              <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted-foreground">
                Trecho identificado
              </p>
              <p className="mt-2">{requirement.sourceExcerpt}</p>
            </div>
          ) : null}
          <ConfidenceIndicator value={requirement.confidence} />
        </div>

        <form
          className="space-y-4 rounded-3xl border border-border bg-white/70 p-5"
          onSubmit={(event) => {
            event.preventDefault();
            const formData = new FormData(event.currentTarget);

            startTransition(async () => {
              setError(null);

              try {
                const response = await fetch(
                  `/api/analyses/${analysisId}/requirements/${requirement.id}`,
                  {
                    method: "PATCH",
                    headers: {
                      "Content-Type": "application/json"
                    },
                    body: JSON.stringify({
                      title: formData.get("title"),
                      description: formData.get("description"),
                      category: formData.get("category"),
                      isRequired: formData.get("isRequired") === "true"
                    })
                  }
                );

                if (!response.ok) {
                  const payload = (await response.json().catch(() => null)) as
                    | { error?: string }
                    | null;
                  setError(payload?.error ?? "Falha ao salvar o requisito.");
                  return;
                }

                router.refresh();
              } catch {
                setError("Falha de comunicação ao salvar o requisito.");
              }
            });
          }}
        >
          <div className="space-y-2">
            <Label htmlFor={`${requirement.id}-title`}>Título</Label>
            <Input
              id={`${requirement.id}-title`}
              name="title"
              defaultValue={requirement.title}
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${requirement.id}-description`}>Descrição</Label>
            <Textarea
              id={`${requirement.id}-description`}
              name="description"
              defaultValue={requirement.description}
              className="min-h-[110px]"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${requirement.id}-category`}>Categoria</Label>
            <select
              id={`${requirement.id}-category`}
              name="category"
              defaultValue={requirement.category}
              className="flex h-11 w-full rounded-2xl border border-input bg-white/80 px-4 text-sm outline-none focus:ring-2 focus:ring-ring"
            >
              {requirementCategories.map(([value, label]) => (
                <option key={value} value={value}>
                  {label}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-2">
            <Label htmlFor={`${requirement.id}-required`}>Obrigatoriedade</Label>
            <select
              id={`${requirement.id}-required`}
              name="isRequired"
              defaultValue={requirement.isRequired ? "true" : "false"}
              className="flex h-11 w-full rounded-2xl border border-input bg-white/80 px-4 text-sm outline-none focus:ring-2 focus:ring-ring"
            >
              <option value="true">Obrigatório</option>
              <option value="false">Opcional</option>
            </select>
          </div>
          <Button type="submit" disabled={isPending}>
            {isPending ? "Salvando..." : "Salvar ajuste"}
          </Button>
          {error ? <p className="text-sm text-destructive">{error}</p> : null}
        </form>
      </CardContent>
    </Card>
  );
}
