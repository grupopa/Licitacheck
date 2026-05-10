import type { ReactNode } from "react";

import type { AiReportInsight } from "@/lib/report-snapshot";

function renderList(items: string[] | undefined) {
  if (!items || items.length === 0) {
    return <p className="text-sm text-muted-foreground">Sem itens nesta secao.</p>;
  }

  return (
    <ul className="space-y-2 text-sm leading-6 text-[#0B0F1A]">
      {items.map((item) => (
        <li key={item} className="flex gap-2">
          <span className="mt-2 h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[#2563EB]" />
          <span>{item}</span>
        </li>
      ))}
    </ul>
  );
}

function compactReportItems(items: Array<string | null | undefined>, limit = 8) {
  const seen = new Set<string>();

  return items
    .map((item) => item?.trim())
    .filter((item): item is string => Boolean(item))
    .filter((item) => {
      const key = item.toLowerCase();

      if (seen.has(key)) {
        return false;
      }

      seen.add(key);
      return true;
    })
    .slice(0, limit);
}

export function hasAiLabNarrativeReport(aiInsight: AiReportInsight | null, fullReport: string) {
  return Boolean(
    aiInsight?.model === "ai-lab" &&
      (fullReport ||
        aiInsight.technicalAnalysis ||
        aiInsight.commercialViability ||
        aiInsight.strategy ||
        aiInsight.finalConclusion)
  );
}

function NarrativeText({ text }: { text: string }) {
  const blocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((block) => block.trim())
    .filter(Boolean);

  if (blocks.length === 0) {
    return null;
  }

  return (
    <div className="space-y-4 text-sm leading-7 text-[#1E293B]">
      {blocks.map((block, index) => {
        const lines = block
          .split("\n")
          .map((line) => line.trim())
          .filter(Boolean);
        const [firstLine, ...restLines] = lines;
        const firstLineLooksLikeHeading =
          restLines.length > 0 &&
          /^(?:\d{1,2}[.)]\s*)?[A-ZÁÉÍÓÚÂÊÔÃÕÇ0-9][^.!?]{4,90}$/.test(firstLine);

        if (firstLineLooksLikeHeading) {
          return (
            <section key={`${firstLine}-${index}`} className="break-inside-avoid">
              <h3 className="text-base font-semibold text-[#0B0F1A]">{firstLine}</h3>
              <div className="mt-2 space-y-2">
                {restLines.map((line) => (
                  <p key={line}>{line}</p>
                ))}
              </div>
            </section>
          );
        }

        return <p key={`${block.slice(0, 40)}-${index}`}>{block}</p>;
      })}
    </div>
  );
}

function NarrativePanel({
  title,
  children
}: {
  title: string;
  children: ReactNode;
}) {
  return (
    <section className="break-inside-avoid rounded-2xl border border-[#E2E8F0] bg-white p-4">
      <h3 className="text-sm font-semibold text-[#0B0F1A]">{title}</h3>
      <div className="mt-2 text-sm leading-7 text-[#334155]">{children}</div>
    </section>
  );
}

export function AiLabNarrativeReport({
  aiInsight,
  fullReport
}: {
  aiInsight: AiReportInsight;
  fullReport: string;
}) {
  const strengths = compactReportItems([
    ...(aiInsight.finalDecision?.favorPoints ?? []),
    ...(aiInsight.evidenceHighlights ?? [])
  ]);
  const risks = compactReportItems([
    aiInsight.riskOutlook,
    ...(aiInsight.finalDecision?.attentionPoints ?? []),
    ...(aiInsight.criticalFindings ?? []),
    ...(aiInsight.criticalAlerts ?? [])
  ]);
  const nextSteps = compactReportItems([
    ...(aiInsight.nextSteps ?? []),
    aiInsight.strategy,
    aiInsight.finalConclusion
  ]);

  return (
    <section className="space-y-4 rounded-[24px] border border-[#BFDBFE] bg-[#F8FBFF] p-5 print:border-0 print:bg-white print:p-0">
      <div className="break-inside-avoid border-b border-[#DBEAFE] pb-4 print:border-[#CBD5E1]">
        <p className="panel-label">Parecer AI Lab</p>
        <h2 className="mt-1 text-2xl font-semibold text-[#0B0F1A]">
          Relatório consultivo para decisão
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[#334155]">
          Leitura orientada a decisão empresarial: entrar, cotar melhor, pedir esclarecimento ou não priorizar.
        </p>
      </div>

      {fullReport ? (
        <div className="rounded-2xl border border-[#DBEAFE] bg-white p-5 print:border-0 print:p-0">
          <NarrativeText text={fullReport} />
        </div>
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {aiInsight.technicalAnalysis ? (
            <NarrativePanel title="Escopo real do edital">
              {aiInsight.technicalAnalysis}
            </NarrativePanel>
          ) : null}
          {aiInsight.commercialViability ? (
            <NarrativePanel title="Viabilidade comercial">
              {aiInsight.commercialViability}
            </NarrativePanel>
          ) : null}
          {risks.length > 0 ? (
            <NarrativePanel title="Risco central">
              {renderList(risks)}
            </NarrativePanel>
          ) : null}
          {aiInsight.strategy ? (
            <NarrativePanel title="Estratégia sugerida">
              {aiInsight.strategy}
            </NarrativePanel>
          ) : null}
        </div>
      )}

      <div className="grid gap-3 print:grid-cols-1 lg:grid-cols-3">
        <NarrativePanel title="Pontos que favorecem">
          {renderList(strengths)}
        </NarrativePanel>
        <NarrativePanel title="Cuidados antes de avançar">
          {renderList(risks)}
        </NarrativePanel>
        <NarrativePanel title="Próxima ação recomendada">
          {renderList(nextSteps)}
        </NarrativePanel>
      </div>

      {aiInsight.cautionNote ? (
        <p className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs leading-5 text-[#64748B] print:border-t print:border-x-0 print:border-b-0 print:px-0">
          {aiInsight.cautionNote}
        </p>
      ) : null}
    </section>
  );
}
