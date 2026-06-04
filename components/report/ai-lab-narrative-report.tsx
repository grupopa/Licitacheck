import type { ReactNode } from "react";

import type { AiReportInsight } from "@/lib/report-snapshot";

const EMPTY_SECTION_PATTERNS = [
  /^sem itens nesta se[cç][aã]o\.?$/i,
  /^n[aã]o informado\.?$/i,
  /^n[aã]o localizado\.?$/i,
  /^não identificado\.?$/i,
  /^sem dados suficientes\.?$/i
];

const NOISE_LINE_PATTERNS = [
  /^https?:\/\//i,
  /^pncp\.gov\.br/i,
  /^leitura assistiva gerada pelo ai lab/i
];

function isString(value: string | null | undefined): value is string {
  return Boolean(value);
}

function cleanTextItem(item: string | null | undefined) {
  const clean = item?.replace(/\s+/g, " ").trim();

  if (!clean) {
    return null;
  }

  if (EMPTY_SECTION_PATTERNS.some((pattern) => pattern.test(clean))) {
    return null;
  }

  return clean;
}

function cleanReportLine(line: string | null | undefined) {
  const clean = line?.trim();

  if (!clean) {
    return null;
  }

  if (NOISE_LINE_PATTERNS.some((pattern) => pattern.test(clean))) {
    return null;
  }

  if (EMPTY_SECTION_PATTERNS.some((pattern) => pattern.test(clean))) {
    return null;
  }

  return clean;
}

function renderList(items: string[] | undefined) {
  const cleanedItems = compactReportItems(items ?? []);

  if (cleanedItems.length === 0) {
    return null;
  }

  return (
    <ul className="space-y-2 text-sm leading-6 text-[#1F2937] dark:text-muted-foreground print:text-[#1F2937]">
      {cleanedItems.map((item) => (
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
    .map(cleanTextItem)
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
    <div className="divide-y divide-[#E5E7EB] text-sm dark:divide-slate-700/80 print:divide-[#E5E7EB]">
      {lines.map((line, i) => {
        const match = line.match(KV_PATTERN);

        if (match) {
          return (
            <div key={i} className="grid gap-1 py-2.5 sm:grid-cols-[160px_1fr] sm:gap-4">
              <span className="pt-0.5 text-[11px] font-semibold uppercase tracking-[0.05em] text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
                {match[1].trim()}
              </span>
              <span className="leading-6 text-foreground dark:text-muted-foreground print:text-foreground">{match[2].trim()}</span>
            </div>
          );
        }

        return (
          <p key={i} className="py-2.5 leading-6 text-[#334155] dark:text-muted-foreground print:text-[#334155]">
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
          <span className="mt-[7px] h-1.5 w-1.5 flex-shrink-0 rounded-full bg-[#2563EB]" />
          <div>
            <p className="leading-6 text-foreground dark:text-muted-foreground print:text-foreground">{item.main}</p>
            {item.subs.map((sub, j) => {
              const match = sub.match(KV_PATTERN);

              if (match) {
                return (
                  <p key={j} className="mt-1 text-xs text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
                    <span className="font-semibold">{match[1].trim()}:</span>{" "}
                    {match[2].trim()}
                  </p>
                );
              }

              return (
                <p key={j} className="mt-1 text-xs leading-5 text-muted-foreground dark:text-muted-foreground print:text-muted-foreground">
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
    <div className="space-y-2 text-sm leading-7 text-[#1E293B] dark:text-muted-foreground print:text-[#1E293B]">
      {lines.map((line, i) => (
        <p key={i}>{line}</p>
      ))}
    </div>
  );
}

function ReportSection({ title, lines }: { title: string; lines: string[] }) {
  if (lines.length === 0) {
    return null;
  }

  const accent = getSectionAccent(title);
  const bulletCount = lines.filter((l) => BULLET_PATTERN.test(l)).length;
  const kvCount = lines.filter((l) => KV_PATTERN.test(l) && !BULLET_PATTERN.test(l)).length;
  const isKvDominant = kvCount >= 2 && kvCount >= bulletCount;

  return (
    <div className="break-inside-avoid overflow-hidden rounded-xl border border-[#D8E0EA] bg-white dark:border-slate-700 dark:bg-slate-950/70 print:border-[#D8E0EA] print:bg-white">
      <div className={`px-4 py-3 ${accent.header} print:bg-blue-50 dark:bg-blue-950/30`}>
        <h3 className="text-sm font-semibold text-foreground print:text-[#0B2545]">{title}</h3>
      </div>
      <div className="bg-white p-4 dark:bg-slate-950/70 print:bg-white">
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
      .map(cleanReportLine)
      .filter(isString);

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
      <div className="space-y-4 text-sm leading-7 text-[#1E293B] dark:text-muted-foreground print:text-[#1E293B]">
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
            <div key={idx} className="space-y-2 text-sm leading-7 text-[#1E293B] dark:text-muted-foreground print:text-[#1E293B]">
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
  if (!children) {
    return null;
  }

  return (
    <section className="break-inside-avoid rounded-xl border border-[#D8E0EA] bg-white p-4 dark:border-slate-700 dark:bg-slate-950/70 print:border-[#D8E0EA] print:bg-white">
      <h3 className="text-sm font-semibold text-foreground dark:text-muted-foreground print:text-foreground">{title}</h3>
      <div className="mt-2 text-sm leading-7 text-[#334155] dark:text-muted-foreground print:text-[#334155]">{children}</div>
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
  const cautionNote = cleanTextItem(aiInsight.cautionNote);

  return (
    <section
      id="relatorio-ai-lab"
      className="space-y-4 rounded-2xl border border-[#C8D6E6] bg-[#F8FBFF] p-5 dark:border-slate-700 dark:bg-slate-950/60 print:border-0 print:bg-white print:p-0"
    >
      <div className="break-inside-avoid border-b border-[#D8E0EA] pb-4 dark:border-slate-700 print:border-[#CBD5E1]">
        <p className="panel-label">Parecer AI Lab</p>
        <h2 className="mt-1 text-2xl font-semibold text-foreground dark:text-muted-foreground print:text-foreground">
          Relatório consultivo para decisão
        </h2>
        <p className="mt-2 max-w-3xl text-sm leading-7 text-[#334155] dark:text-muted-foreground print:text-[#334155]">
          Leitura orientada a decisão empresarial: entrar, cotar melhor, pedir esclarecimento ou não priorizar.
        </p>
      </div>

      {fullReport ? (
        <div className="rounded-xl border border-[#D8E0EA] bg-white p-5 dark:border-slate-700 dark:bg-slate-950/50 print:border-0 print:bg-white print:p-0">
          <NarrativeText text={fullReport} />
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 lg:grid-cols-2">
            {aiInsight.datasImportantes && aiInsight.datasImportantes.length > 0 ? (
              <NarrativePanel title="📅 Datas Importantes">
                {renderList(aiInsight.datasImportantes)}
              </NarrativePanel>
            ) : null}
            {aiInsight.valoresEConceitosFinanceiros && aiInsight.valoresEConceitosFinanceiros.length > 0 ? (
              <NarrativePanel title="💰 Valores e Dinheiro">
                {renderList(aiInsight.valoresEConceitosFinanceiros)}
              </NarrativePanel>
            ) : null}
            {aiInsight.documentosHabilitacao && aiInsight.documentosHabilitacao.length > 0 ? (
              <NarrativePanel title="📄 Documentos (Habilitação)">
                {renderList(aiInsight.documentosHabilitacao)}
              </NarrativePanel>
            ) : null}
            {aiInsight.declaracoesObrigatorias && aiInsight.declaracoesObrigatorias.length > 0 ? (
              <NarrativePanel title="✍️ Declarações Necessárias">
                {renderList(aiInsight.declaracoesObrigatorias)}
              </NarrativePanel>
            ) : null}
            {aiInsight.riscosPrincipais && aiInsight.riscosPrincipais.length > 0 ? (
              <NarrativePanel title="⚠️ Riscos Principais">
                {renderList(aiInsight.riscosPrincipais)}
              </NarrativePanel>
            ) : null}
            {aiInsight.recomendacoes && aiInsight.recomendacoes.length > 0 ? (
              <NarrativePanel title="✅ Próximos Passos (Ação)">
                {renderList(aiInsight.recomendacoes)}
              </NarrativePanel>
            ) : null}

            {/* Fallbacks legados se houver */}
            {!aiInsight.datasImportantes && aiInsight.technicalAnalysis ? (
              <NarrativePanel title="Escopo real do edital">
                {aiInsight.technicalAnalysis}
              </NarrativePanel>
            ) : null}
            {!aiInsight.datasImportantes && aiInsight.commercialViability ? (
              <NarrativePanel title="Viabilidade comercial">
                {aiInsight.commercialViability}
              </NarrativePanel>
            ) : null}
            {!aiInsight.datasImportantes && risks.length > 0 ? (
              <NarrativePanel title="Risco central">
                {renderList(risks)}
              </NarrativePanel>
            ) : null}
            {!aiInsight.datasImportantes && aiInsight.strategy ? (
              <NarrativePanel title="Estratégia sugerida">
                {aiInsight.strategy}
              </NarrativePanel>
            ) : null}
          </div>
        </div>
      )}

      {strengths.length > 0 || risks.length > 0 || nextSteps.length > 0 ? (
        <div className="grid gap-3 print:grid-cols-1 lg:grid-cols-3">
          {strengths.length > 0 ? (
            <NarrativePanel title="Pontos que favorecem">
              {renderList(strengths)}
            </NarrativePanel>
          ) : null}
          {risks.length > 0 ? (
            <NarrativePanel title="Cuidados antes de avançar">
              {renderList(risks)}
            </NarrativePanel>
          ) : null}
          {nextSteps.length > 0 ? (
            <NarrativePanel title="Próxima ação recomendada">
              {renderList(nextSteps)}
            </NarrativePanel>
          ) : null}
        </div>
      ) : null}

      {cautionNote ? (
        <p className="rounded-xl border border-[#D8E0EA] bg-white px-4 py-3 text-xs leading-5 text-muted-foreground dark:border-slate-700 dark:bg-slate-950/70 dark:text-muted-foreground print:border-x-0 print:border-b-0 print:border-t print:bg-white print:px-0 print:text-muted-foreground">
          {cautionNote}
        </p>
      ) : null}
    </section>
  );
}
