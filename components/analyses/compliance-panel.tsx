"use client";

import { AlertTriangle } from "lucide-react";

import { RerunAnalysisButton } from "@/components/analyses/rerun-analysis-button";
import { ConfidenceIndicator } from "@/components/shared/confidence-indicator";
import { EmptyState } from "@/components/shared/empty-state";
import { StatusBadge } from "@/components/shared/status-badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow
} from "@/components/ui/table";
import type { AnalysisDetailView } from "@/types/view-models";

export function CompliancePanel({ analysis }: { analysis: AnalysisDetailView }) {
  const documentMap = new Map(
    analysis.uploadedDocuments.map((document) => [document.id, document.originalName])
  );

  return (
    <Card className="surface-strong">
      <CardHeader className="flex flex-col gap-4 md:flex-row md:items-start md:justify-between">
        <div>
          <p className="panel-label">Comparação determinística</p>
          <CardTitle className="mt-2">Matriz de conformidade</CardTitle>
          <p className="mt-2 text-sm leading-6 text-muted-foreground">
            Regras explícitas com linguagem de cautela para apoiar revisão técnica e
            estratégica.
          </p>
        </div>
        <RerunAnalysisButton
          analysisId={analysis.id}
          variant="outline"
          idleLabel="Reprocessar"
          className="w-full md:w-auto"
        />
      </CardHeader>
      <CardContent>
        {analysis.extractedRequirements.length === 0 ? (
          <EmptyState
            icon={AlertTriangle}
            title="Sem matriz para comparar"
            description="A matriz de conformidade será gerada depois que o edital for lido e os requisitos forem identificados."
          />
        ) : (
          <div className="overflow-hidden rounded-[28px] border border-border/70 bg-white/90">
            <Table>
              <TableHeader className="bg-slate-50/90">
                <TableRow className="hover:bg-slate-50/90">
                  <TableHead>Requisito</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Documentos</TableHead>
                  <TableHead>Explicação</TableHead>
                  <TableHead>Confiança</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {analysis.extractedRequirements.map((requirement) => (
                  <TableRow key={requirement.id}>
                    <TableCell>
                      <div>
                        <p className="font-semibold text-card-foreground">{requirement.title}</p>
                        <p className="mt-1 text-xs text-muted-foreground">
                          {requirement.category}
                        </p>
                      </div>
                    </TableCell>
                    <TableCell>
                      <StatusBadge
                        status={requirement.requirementMatch?.status ?? "MANUAL_REVIEW"}
                      />
                    </TableCell>
                    <TableCell>
                      <div className="space-y-1">
                        {(requirement.requirementMatch?.matchedDocumentIds ?? []).map(
                          (documentId) => (
                            <p key={documentId} className="text-sm text-muted-foreground">
                              {documentMap.get(documentId) ?? "Documento não localizado"}
                            </p>
                          )
                        )}
                        {(requirement.requirementMatch?.matchedDocumentIds ?? []).length ===
                        0 ? (
                          <p className="text-sm text-muted-foreground">
                            Nenhum documento associado.
                          </p>
                        ) : null}
                      </div>
                    </TableCell>
                    <TableCell>
                      <p className="text-sm leading-6 text-muted-foreground">
                        {requirement.requirementMatch?.explanation ??
                          "Requisito aguardando processamento."}
                      </p>
                      {(requirement.requirementMatch?.warnings ?? []).length > 0 ? (
                        <div className="mt-2 space-y-1">
                          {requirement.requirementMatch?.warnings.map((warning) => (
                            <p key={warning} className="text-xs text-muted-foreground">
                              {warning}
                            </p>
                          ))}
                        </div>
                      ) : null}
                    </TableCell>
                    <TableCell className="min-w-[180px]">
                      <ConfidenceIndicator
                        value={requirement.requirementMatch?.confidenceScore ?? 0.35}
                      />
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </CardContent>
    </Card>
  );
}
