"use client";

import { useCallback, useRef } from "react";
import { Download, Printer } from "lucide-react";
import { cn } from "@/lib/utils";
import { formatCurrency, buildRadarOpportunityCardPresentation } from "./radar-utils";
import type { RadarOpportunity } from "./radar-types";
import type { OpportunityScoreUserProfile } from "@/src/lib/opportunities/scoring";

type RadarPdfExportProps = {
  items: RadarOpportunity[];
  userProfile?: OpportunityScoreUserProfile | null;
  searchQuery?: string;
  className?: string;
};

export function RadarPdfExport({ items, userProfile, searchQuery, className }: RadarPdfExportProps) {
  const printRef = useRef<HTMLDivElement>(null);

  const handlePrint = useCallback(() => {
    window.print();
  }, []);

  const stats = {
    total: items.length,
    totalValue: items.reduce((sum, i) => sum + (i.estimatedValue ?? 0), 0),
    withValue: items.filter((i) => i.estimatedValue != null && i.estimatedValue > 0).length,
    prioritize: items.filter((i) => i.decisionAction === "PRIORIZAR").length,
    analyze: items.filter((i) => i.decisionAction === "ANALISAR").length,
    monitor: items.filter((i) => i.decisionAction === "MONITORAR").length,
  };

  return (
    <>
      <button
        type="button"
        onClick={handlePrint}
        className={cn(
          "inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/[0.05] px-3 py-2 text-xs font-medium text-muted-foreground transition hover:bg-white/10 hover:text-foreground",
          className
        )}
        title="Gerar relatório para impressão/PDF"
      >
        <Printer className="h-3.5 w-3.5" />
        Exportar PDF
      </button>

      {/* Printable content - hidden on screen, visible on print */}
      <div ref={printRef} className="hidden print:block">
        <style>{`
          @media print {
            body * { visibility: hidden; }
            .print-report, .print-report * { visibility: visible; }
            .print-report { position: absolute; left: 0; top: 0; width: 100%; }
          }
        `}</style>
        <div className="print-report p-8 text-black bg-white">
          {/* Header */}
          <div className="flex items-center justify-between border-b-2 border-gray-900 pb-4 mb-6">
            <div>
              <h1 className="text-2xl font-bold">LicitaCheck — Radar de Oportunidades</h1>
              <p className="text-sm text-gray-600 mt-1">
                Relatório gerado em {new Date().toLocaleDateString("pt-BR", { day: "2-digit", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit" })}
              </p>
              {searchQuery && <p className="text-sm text-gray-500 mt-0.5">Busca: &quot;{searchQuery}&quot;</p>}
            </div>
            <div className="text-right text-sm text-gray-600">
              <p className="font-semibold">{stats.total} oportunidades</p>
              <p>Valor total: {formatCurrency(stats.totalValue)}</p>
            </div>
          </div>

          {/* Summary */}
          <div className="grid grid-cols-4 gap-4 mb-6 text-center">
            <div className="rounded border border-gray-200 p-3">
              <p className="text-2xl font-bold">{stats.total}</p>
              <p className="text-xs text-gray-500">Total</p>
            </div>
            <div className="rounded border border-emerald-200 bg-emerald-50 p-3">
              <p className="text-2xl font-bold text-emerald-700">{stats.prioritize}</p>
              <p className="text-xs text-gray-500">Alta prioridade</p>
            </div>
            <div className="rounded border border-amber-200 bg-amber-50 p-3">
              <p className="text-2xl font-bold text-amber-700">{stats.analyze}</p>
              <p className="text-xs text-gray-500">Avaliar</p>
            </div>
            <div className="rounded border border-blue-200 bg-blue-50 p-3">
              <p className="text-2xl font-bold text-blue-700">{formatCurrency(stats.totalValue)}</p>
              <p className="text-xs text-gray-500">Valor total</p>
            </div>
          </div>

          {/* Table */}
          <table className="w-full text-xs border-collapse">
            <thead>
              <tr className="bg-gray-100">
                <th className="border border-gray-300 px-2 py-1.5 text-left font-semibold">#</th>
                <th className="border border-gray-300 px-2 py-1.5 text-left font-semibold">Objeto</th>
                <th className="border border-gray-300 px-2 py-1.5 text-left font-semibold">Órgão</th>
                <th className="border border-gray-300 px-2 py-1.5 text-left font-semibold">UF</th>
                <th className="border border-gray-300 px-2 py-1.5 text-left font-semibold">Modalidade</th>
                <th className="border border-gray-300 px-2 py-1.5 text-right font-semibold">Valor</th>
                <th className="border border-gray-300 px-2 py-1.5 text-left font-semibold">Prazo</th>
                <th className="border border-gray-300 px-2 py-1.5 text-center font-semibold">Score</th>
                <th className="border border-gray-300 px-2 py-1.5 text-left font-semibold">Decisão</th>
              </tr>
            </thead>
            <tbody>
              {items.map((item, index) => {
                const card = buildRadarOpportunityCardPresentation(item, userProfile);
                const decisionColor =
                  card.decisionLabel === "Alta prioridade" ? "text-emerald-700 bg-emerald-50"
                    : card.decisionLabel === "Fora do perfil" ? "text-gray-500 bg-gray-50"
                    : card.decisionLabel === "Monitorar" ? "text-blue-700 bg-blue-50"
                    : "text-amber-700 bg-amber-50";
                return (
                  <tr key={item.numeroControlePncp} className={index % 2 === 0 ? "" : "bg-gray-50/50"}>
                    <td className="border border-gray-300 px-2 py-1.5 text-gray-400">{index + 1}</td>
                    <td className="border border-gray-300 px-2 py-1.5 font-medium max-w-[300px] truncate">{card.displayTitle}</td>
                    <td className="border border-gray-300 px-2 py-1.5 max-w-[200px] truncate">{item.agency}</td>
                    <td className="border border-gray-300 px-2 py-1.5">{item.uf || "-"}</td>
                    <td className="border border-gray-300 px-2 py-1.5">{item.modality || "-"}</td>
                    <td className="border border-gray-300 px-2 py-1.5 text-right font-medium">{item.estimatedValue != null ? formatCurrency(item.estimatedValue) : "-"}</td>
                    <td className="border border-gray-300 px-2 py-1.5">{card.deadlineLabel}</td>
                    <td className="border border-gray-300 px-2 py-1.5 text-center font-bold">{card.licitaScore}</td>
                    <td className={cn("border border-gray-300 px-2 py-1.5 font-semibold", decisionColor)}>{card.decisionLabel}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          {/* Footer */}
          <div className="mt-6 pt-4 border-t border-gray-200 text-[10px] text-gray-400 flex justify-between">
            <span>LicitaCheck — www.licitacheck.com.br</span>
            <span>Documento gerado automaticamente. Valide informações no edital original.</span>
          </div>
        </div>
      </div>
    </>
  );
}
