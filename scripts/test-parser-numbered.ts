import { adaptAiLabProfessionalReportToReportInsight } from "../server/services/ai/ai-lab-client";

const text = `1. Conclusão Executiva
Muito bom
Recomendação: Participar

2. Dados do Certame
Orgao: Prefeitura
Valor: 10.000

3. Habilitação Exigida
- Atestado
- Balanço`;

const NUMBERED_SECTION_RE = /^\d{1,2}[.)]\s+[A-ZÁÉÍÓÚÂÊÔÃÕÇ]/;

function parseReportSections(text: string) {
  const rawBlocks = text.replace(/\r\n/g, "\n").split(/\n{2,}/).map((b) => b.trim()).filter(Boolean);
  const sections = [];
  let floatingLines = [];

  for (const block of rawBlocks) {
    const lines = block.split("\n").map((l) => l.trim()).filter(Boolean);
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
  if (floatingLines.length > 0) sections.push({ kind: "intro", lines: floatingLines });
  return sections;
}

console.log(JSON.stringify(parseReportSections(text), null, 2));
