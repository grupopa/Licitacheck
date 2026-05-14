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

// ---------------------------------------------------------------------------
// Section header accent colors
// ---------------------------------------------------------------------------

function getSectionAccent(title: string): { header: string } {
  const lower = title
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase();

  if (
    lower.includes("risco") ||
    lower.includes("inconsist") ||
    lower.includes("sanc") ||
    lower.includes("penalidade")
  ) {
    return { header: "bg-[#7f1d1d]" };
  }

  if (
    lower.includes("habilita") ||
    lower.includes("documento") ||
    lower.includes("requisi") ||
    lower.includes("atesta") ||
    lower.includes("crea") ||
    lower.includes("anm")
  ) {
    return { header: "bg-[#1e3a5f]" };
  }

  if (
    lower.includes("estrategi") ||
    lower.includes("conclus") ||
    lower.includes("parecer final") ||
    lower.includes("checklist") ||
    lower.includes("recomenda")
  ) {
    return { header: "bg-[#14532d]" };
  }

  return { header: "bg-[#0f172a]" };
}

// ---------------------------------------------------------------------------
// Content block renderers
// ---------------------------------------------------------------------------

const KV_PATTERN = /^([^:\n]{2,50}):\s+(\S.*)$/;
const BULLET_PATTERN = /^[-•]\s/;

function KvContent({ lines }: { lines: string[] }) {
  return (
    <div className="divide-y divide-[#F1F5F9] text-sm dark:divide-border/50">
      {lines.map((line, i) => {
        const match = line.match(KV_PATTERN);

        if (match) {
          return (
            <div key={i} className="grid grid-cols-[160px_1fr] gap-4 py-2.5">
              <span className="text-[11px] font-semibold uppercase tracking-[0.05em] text-[#64748B] pt-0.5 dark:text-muted-foreground">
                {match[1].trim()}
              </span>
              <span className="leading-6 text-[#0B0F1A] dark:text-foreground">{match[2].trim()}</span>
            </div>
          );
        }

        return (
          <p key={i} className="py-2.5 leading-6 text-[#334155] dark:text-foreground/80">
            {line}
          </p>
        );
      })}
    </div>
  );
}

type BulletItem = { main: string; subs: string[] };

function BulletContent({ lines }: { lines: string[] }) {
  const items: BulletItem[] = [];

  for (const line of lines) {
    if (BULLET_PATTERN.test(line)) {
      items.push({ main: line.replace(/^[-•]\s*/, ""), subs: [] });
    } else if (items.length > 0) {
      items[items.length - 1].subs.push(line);
    } else {
      items.push({ main: line, subs: [] });
    }
  }

  return (
    <ul className="space-y-3 text-sm">
      {items.map((item, i) => (
        <li key={i} className="flex gap-3">
          <span className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[#0f172a] dark:bg-foreground/60" />
          <div>
            <p className="leading-6 text-[#0B0F1A] dark:text-foreground">{item.main}</p>
            {item.subs.map((sub, j) => {
              const match = sub.match(KV_PATTERN);

              if (match) {
                return (
                  <p key={j} className="mt-1 text-xs text-[#64748B] dark:text-muted-foreground">
                    <span className="font-semibold">{match[1].trim()}:</span>{" "}
                    {match[2].trim()}
                  </p>
                );
              }

              return (
                <p key={j} className="mt-1 text-xs leading-5 text-[#64748B] dark:text-muted-foreground">
                  {sub}
                </p>
              );
            })}
          </div>
        </li>
      ))}
    </ul>
  );
}

function PlainContent({ lines }: { lines: string[] }) {
  return (
    <div className="space-y-2 text-sm leading-7 text-[#1E293B] dark:text-foreground/90">
      {lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}

function ReportSection({ title, lines }: { title: string; lines: string[] }) {
  const accent = getSectionAccent(title);
  const bulletCount = lines.filter((l) => BULLET_PATTERN.test(l)).length;
  const kvCount = lines.filter((l) => KV_PATTERN.test(l) && !BULLET_PATTERN.test(l)).length;
  const isKvDominant = kvCount >= 2 && kvCount >= bulletCount;

  return (
    <div className="overflow-hidden rounded-xl border border-[#E2E8F0] dark:border-border">
      <div className={`px-4 py-3 ${accent.header}`}>
        <h3 className="text-sm font-semibold text-white">{title}</h3>
      </div>
      <div className="bg-white p-4 dark:bg-card">
        {isKvDominant ? (
          <KvContent lines={lines} />
        ) : bulletCount > 0 ? (
          <BulletContent lines={lines} />
        ) : (
          <PlainContent lines={lines} />
        )}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main parser: splits fullReport text into numbered sections
// ---------------------------------------------------------------------------

const NUMBERED_SECTION_RE = /^\d{1,2}[.)]\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/;

type ParsedSection =
  | { kind: "intro"; lines: string[] }
  | { kind: "numbered"; title: string; lines: string[] };

function parseReportSections(text: string): ParsedSection[] {
  const rawBlocks = text
    .replace(/\r\n/g, "\n")
    .split(/\n{2,}/)
    .map((b) => b.trim())
    .filter(Boolean);

  const sections: ParsedSection[] = [];
  let floatingLines: string[] = [];

  for (const block of rawBlocks) {
    const lines = block
      .split("\n")
      .map((l) => l.trim())
      .filter(Boolean);

    if (lines.length === 0) continue;

    const [firstLine, ...rest] = lines;

    if (NUMBERED_SECTION_RE.test(firstLine)) {
      if (floatingLines.length > 0) {
        sections.push({ kind: "intro", lines: floatingLines });
        floatingLines = [];
      }
      sections.push({ kind: "numbered", title: firstLine, lines: rest });
    } else {
      const lastSection = sections[sections.length - 1];

      if (lastSection?.kind === "numbered") {
        lastSection.lines.push(...lines);
      } else {
        floatingLines.push(...lines);
      }
    }
  }

  if (floatingLines.length > 0) {
    sections.push({ kind: "intro", lines: floatingLines });
  }

  return sections;
}

function NarrativeText({ text }: { text: string }) {
  const sections = parseReportSections(text);

  if (sections.length === 0) {
    return null;
  }

  const hasStructuredSections = sections.some((s) => s.kind === "numbered");

  if (!hasStructuredSections) {
    return (
      <div className="space-y-4 text-sm leading-7 text-[#1E293B] dark:text-foreground/90">
        {sections.map((section, idx) => (
          <div key={idx} className="space-y-2">
            {section.lines.map((line, i) => (
              <p key={i}>{line}</p>
            ))}
          </div>
        ))}
      </div>
    );
  }

  return (
    <div className="space-y-3">
      {sections.map((section, idx) => {
        if (section.kind === "intro") {
          return (
            <div key={idx} className="space-y-2 text-sm leading-7 text-[#1E293B] dark:text-foreground/90">
              {section.lines.map((line, i) => (
                <p key={i}>{line}</p>
              ))}
            </div>
          );
        }

        return (
          <ReportSection key={idx} title={section.title} lines={section.lines} />
        );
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
    <section className="break-inside-avoid rounded-2xl border border-[#E2E8F0] bg-white p-4 dark:border-border dark:bg-card">
      <h3 className="text-sm font-semibold text-[#0B0F1A] dark:text-foreground">{title}</h3>
      <div className="mt-2 text-sm leading-7 text-[#334155] dark:text-foreground/80">{children}</div>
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
    <section className="space-y-4 rounded-[24px] border border-[#BFDBFE] bg-[#F8FBFF] p-5 dark:border-border dark:bg-card/50 print:border-0 print:bg-white print:p-0">
      <div className="break-inside-avoid border-b border-[#DBEAFE] pb-4 dark:border-border print:border-[#CBD5E1]">
        <p className="panel-label">Parecer AI Lab</p>
        <h2 className="mt-1 text-2xl font-semibold text-[#0B0F1A] dark:text-foreground">
          Relatório consultivo para decisão
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[#334155] dark:text-muted-foreground">
          Leitura orientada a decisão empresarial: entrar, cotar melhor, pedir esclarecimento ou não priorizar.
        </p>
      </div>

      {fullReport ? (
        <div className="rounded-2xl border border-[#DBEAFE] bg-[#F8FBFF] p-5 dark:border-border dark:bg-card/30 print:border-0 print:bg-white print:p-0">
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
        <p className="rounded-xl border border-[#E2E8F0] bg-white px-4 py-3 text-xs leading-5 text-[#64748B] dark:border-border dark:bg-card dark:text-muted-foreground print:border-t print:border-x-0 print:border-b-0 print:px-0">
          {aiInsight.cautionNote}
        </p>
      ) : null}
    </section>
  );
}
