/**
 * Parser de Markdown → DocumentBlock
 *
 * Baseado no App-Licitações (nevessimon56-glitch/App-Licita-es)
 *
 * Converte markdown estruturado (relatórios de análise) em blocos tipados
 * para exportação profissional em PDF, Word e HTML.
 */

// ─── Tipos de Bloco ───────────────────────────────────────────────────────────

export type DocumentBlock =
  | { type: 'title'; text: string }
  | { type: 'subtitle'; text: string }
  | { type: 'section'; text: string }
  | { type: 'subsection'; text: string }
  | { type: 'paragraph'; text: string; variant: 'normal' | 'attention' }
  | { type: 'list'; items: string[] }
  | { type: 'checkbox'; items: string[] }
  | { type: 'table'; headers: string[]; rows: string[][] }
  | { type: 'keyvalue'; rows: { label: string; value: string }[] }
  | { type: 'divider' }
  | { type: 'alert'; text: string; severity: 'info' | 'warning' | 'critical' };

export interface DocumentMeta {
  title: string;
  subtitle: string;
}

// ─── Parser Principal ─────────────────────────────────────────────────────────

export function parseDocumentMarkdown(markdown: string): DocumentBlock[] {
  const lines = markdown.split('\n');
  const blocks: DocumentBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i].trim();

    // Linha vazia
    if (!line) {
      i++;
      continue;
    }

    // Título principal (# )
    if (line.startsWith('# ') && !line.startsWith('## ')) {
      blocks.push({ type: 'title', text: cleanSectionTitle(line.replace(/^# /, '')) });
      i++;
      continue;
    }

    // Seção (## )
    if (line.startsWith('## ')) {
      blocks.push({ type: 'section', text: cleanSectionTitle(line.replace(/^## /, '')) });
      i++;
      continue;
    }

    // Subseção (### )
    if (line.startsWith('### ')) {
      blocks.push({ type: 'subsection', text: cleanSectionTitle(line.replace(/^### /, '')) });
      i++;
      continue;
    }

    // Divisor (--- ou ***)
    if (line.match(/^(-{3,}|\*{3,})$/)) {
      blocks.push({ type: 'divider' });
      i++;
      continue;
    }

    // Tabela (começa com |)
    if (line.startsWith('|')) {
      const tableBlock = parseTable(lines, i);
      if (tableBlock && 'headers' in tableBlock && 'rows' in tableBlock) {
        const headers = tableBlock.headers;
        const rows = tableBlock.rows;
        blocks.push({ type: 'table', headers, rows });
        i = tableBlock.endLine;
        continue;
      }
    }

    // Lista com checkbox (- [ ] ou - [x])
    if (line.match(/^[-*]\s*\[[ x]\]/)) {
      const checkboxBlock = parseCheckboxList(lines, i);
      if ('items' in checkboxBlock) {
        const items = checkboxBlock.items;
        blocks.push({ type: 'checkbox', items });
        i = checkboxBlock.endLine;
        continue;
      }
    }

    // Lista normal (- ou *)
    if (line.match(/^[-*]\s/)) {
      const listBlock = parseList(lines, i);
      if ('items' in listBlock) {
        const items = listBlock.items;
        blocks.push({ type: 'list', items });
        i = listBlock.endLine;
        continue;
      }
    }

    // Key-value (:** ou  | )
    if (line.includes(':**') || line.match(/^\|.*\|.*\|/)) {
      const kvBlock = parseKeyValue(lines, i);
      if (kvBlock && 'rows' in kvBlock) {
        const rows = kvBlock.rows;
        blocks.push({ type: 'keyvalue', rows });
        i = kvBlock.endLine;
        continue;
      }
    }

    // Alerta (**Atenção:** ou ⚠️)
    if (line.match(/^\*\*Atenção:\*\*/) || line.includes('⚠️') || line.includes('🚨')) {
      blocks.push({
        type: 'alert',
        text: stripMarkdown(line),
        severity: line.includes('🚨') ? 'critical' : 'warning',
      });
      i++;
      continue;
    }

    // Parágrafo normal
    blocks.push({
      type: 'paragraph',
      text: stripMarkdown(line),
      variant: 'normal',
    });
    i++;
  }

  return blocks;
}

// ─── Parsers Específicos ──────────────────────────────────────────────────────

interface ParsedBlock {
  type: string;
  endLine: number;
}

function parseTable(lines: string[], startIndex: number): (ParsedBlock & { type: 'table'; headers: string[]; rows: string[][] }) | null {
  const rows: string[][] = [];
  let i = startIndex;

  // Coletar linhas da tabela
  while (i < lines.length && lines[i].trim().startsWith('|')) {
    const cells = lines[i]
      .split('|')
      .map(c => c.trim())
      .filter(c => c.length > 0 && !c.match(/^[-:]+$/)); // Ignorar separadores

    if (cells.length > 0) {
      rows.push(cells);
    }
    i++;
  }

  if (rows.length < 2) return null;

  const headers = rows[0];
  const data = rows.slice(1);

  const table: ParsedBlock & { type: 'table'; headers: string[]; rows: string[][] } = {
    type: 'table',
    headers,
    rows: data,
    endLine: i,
  };
  return table;
}

function parseCheckboxList(lines: string[], startIndex: number): ParsedBlock & { type: 'checkbox'; items: string[] } {
  const items: string[] = [];
  let i = startIndex;

  while (i < lines.length && lines[i].trim().match(/^[-*]\s*\[[ x]\]/)) {
    const checked = lines[i].includes('[x]');
    const text = lines[i].replace(/^[-*]\s*\[[ x]\]\s*/, '');
    items.push(`${checked ? '☑' : '☐'} ${stripMarkdown(text)}`);
    i++;
  }

  const checkbox: ParsedBlock & { type: 'checkbox'; items: string[] } = {
    type: 'checkbox',
    items,
    endLine: i,
  };
  return checkbox;
}

function parseList(lines: string[], startIndex: number): ParsedBlock & { type: 'list'; items: string[] } {
  const items: string[] = [];
  let i = startIndex;

  while (i < lines.length && lines[i].trim().match(/^[-*]\s/)) {
    items.push(stripMarkdown(lines[i].replace(/^[-*]\s+/, '')));
    i++;
  }

  const list: ParsedBlock & { type: 'list'; items: string[] } = {
    type: 'list',
    items,
    endLine: i,
  };
  return list;
}

function parseKeyValue(lines: string[], startIndex: number): (ParsedBlock & { type: 'keyvalue'; rows: Array<{ label: string; value: string }> }) | null {
  const rows: { label: string; value: string }[] = [];
  let i = startIndex;

  while (i < lines.length) {
    const line = lines[i].trim();

    // Formato: **Label:** value
    const boldMatch = line.match(/^\*\*(.+?)\*\*:\s*(.+)/);
    if (boldMatch) {
      rows.push({ label: boldMatch[1], value: stripMarkdown(boldMatch[2]) });
      i++;
      continue;
    }

    // Formato: | Label | Value |
    const tableMatch = line.match(/^\|\s*(.+?)\s*\|\s*(.+?)\s*\|$/);
    if (tableMatch && !tableMatch[1].match(/^[-:]+$/)) {
      rows.push({ label: tableMatch[1], value: stripMarkdown(tableMatch[2]) });
      i++;
      continue;
    }

    break;
  }

  if (rows.length === 0) return null;

  const keyvalue: ParsedBlock & { type: 'keyvalue'; rows: Array<{ label: string; value: string }> } = {
    type: 'keyvalue',
    rows,
    endLine: i,
  };
  return keyvalue;
}

// ─── Utilitários ─────────────────────────────────────────────────────────────

export function extractDocumentMeta(blocks: DocumentBlock[]): DocumentMeta {
  const title = blocks.find(b => b.type === 'title')?.text;
  const subtitle = blocks.find(b => b.type === 'subtitle')?.text;

  return {
    title: title ?? 'Relatório de Análise',
    subtitle: subtitle ?? '',
  };
}

function cleanSectionTitle(text: string): string {
  return text.replace(/^\d+\.\s*/, '').trim();
}

function stripMarkdown(text: string): string {
  return text
    .replace(/\*\*(.+?)\*\*/g, '$1')
    .replace(/\*(.+?)\*/g, '$1')
    .replace(/`(.+?)`/g, '$1')
    .replace(/\[(.+?)\]\(.+?\)/g, '$1')
    .trim();
}

export function buildExportFilename(prefix = 'analise-edital'): string {
  const date = new Date().toISOString().slice(0, 10);
  return `${prefix}-${date}`;
}

export function normalizeText(text: string): string {
  return text.toLowerCase().replace(/\s+/g, ' ').trim();
}

// ─── Exportação para formatos ─────────────────────────────────────────────────

export function blocksToPlainText(blocks: DocumentBlock[]): string {
  const lines: string[] = [];

  for (const block of blocks) {
    switch (block.type) {
      case 'title':
        lines.push(block.text.toUpperCase());
        lines.push('');
        break;
      case 'section':
        lines.push(`\n${block.text}`);
        lines.push('─'.repeat(block.text.length));
        break;
      case 'subsection':
        lines.push(`\n${block.text}`);
        break;
      case 'paragraph':
        lines.push(block.text);
        break;
      case 'list':
        for (const item of block.items) {
          lines.push(`  • ${item}`);
        }
        break;
      case 'checkbox':
        for (const item of block.items) {
          lines.push(`  ${item}`);
        }
        break;
      case 'table':
        lines.push(block.headers.join(' | '));
        lines.push(block.headers.map(() => '---').join(' | '));
        for (const row of block.rows) {
          lines.push(row.join(' | '));
        }
        break;
      case 'keyvalue':
        for (const row of block.rows) {
          lines.push(`${row.label}: ${row.value}`);
        }
        break;
      case 'alert':
        lines.push(`[${block.severity.toUpperCase()}] ${block.text}`);
        break;
      case 'divider':
        lines.push('─'.repeat(60));
        break;
    }
    lines.push('');
  }

  return lines.join('\n');
}

export function blocksToSimpleHtml(blocks: DocumentBlock[]): string {
  const parts: string[] = ['<div class="doc-report-page">'];

  for (const block of blocks) {
    switch (block.type) {
      case 'title':
        parts.push(`<h1 class="doc-report-title">${block.text}</h1>`);
        break;
      case 'subtitle':
        parts.push(`<p class="doc-report-subtitle">${block.text}</p>`);
        break;
      case 'section':
        parts.push(`<h2 class="doc-section-title">${block.text}</h2>`);
        break;
      case 'subsection':
        parts.push(`<h3 class="doc-subsection-title">${block.text}</h3>`);
        break;
      case 'paragraph':
        parts.push(`<p>${block.text}</p>`);
        break;
      case 'list':
        parts.push('<ul>');
        for (const item of block.items) parts.push(`<li>${item}</li>`);
        parts.push('</ul>');
        break;
      case 'checkbox':
        parts.push('<ul class="doc-checklist">');
        for (const item of block.items) parts.push(`<li>${item}</li>`);
        parts.push('</ul>');
        break;
      case 'table':
        parts.push('<table><thead><tr>');
        for (const h of block.headers) parts.push(`<th>${h}</th>`);
        parts.push('</tr></thead><tbody>');
        for (const row of block.rows) {
          parts.push('<tr>');
          for (const cell of row) parts.push(`<td>${cell}</td>`);
          parts.push('</tr>');
        }
        parts.push('</tbody></table>');
        break;
      case 'keyvalue':
        parts.push('<dl>');
        for (const row of block.rows) {
          parts.push(`<dt>${row.label}</dt><dd>${row.value}</dd>`);
        }
        parts.push('</dl>');
        break;
      case 'alert':
        parts.push(`<div class="alert alert-${block.severity}">${block.text}</div>`);
        break;
      case 'divider':
        parts.push('<hr/>');
        break;
    }
  }

  parts.push('</div>');
  return parts.join('\n');
}
