import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const pptxgen = require("/tmp/licitacheck-deck/node_modules/pptxgenjs/dist/pptxgen.cjs.js");

const pptx = new pptxgen();
pptx.layout = "LAYOUT_WIDE";
pptx.author = "LicitaCheck";
pptx.company = "LicitaCheck";
pptx.subject = "Carrossel para investidor";
pptx.title = "LicitaCheck - Carrossel para investidor";
pptx.lang = "pt-BR";
pptx.theme = {
  headFontFace: "Aptos Display",
  bodyFontFace: "Aptos",
  lang: "pt-BR"
};
pptx.defineLayout({ name: "WIDE", width: 13.333, height: 7.5 });
pptx.layout = "WIDE";

const C = {
  ink: "172033",
  muted: "667085",
  soft: "F4F7FB",
  line: "D8DEE9",
  navy: "0B1220",
  blue: "2563EB",
  cyan: "0EA5E9",
  green: "16A34A",
  amber: "F59E0B",
  rose: "E11D48",
  white: "FFFFFF",
  slate: "E8EEF7"
};

const deckW = 13.333;
const deckH = 7.5;
const margin = 0.58;

function addFooter(slide, n) {
  slide.addText("LicitaCheck | Carrossel para investidor", {
    x: margin,
    y: 7.13,
    w: 5.4,
    h: 0.18,
    fontFace: "Aptos",
    fontSize: 6.5,
    color: "8A95A8",
    margin: 0
  });
  slide.addText(String(n).padStart(2, "0"), {
    x: 12.25,
    y: 7.07,
    w: 0.5,
    h: 0.22,
    fontFace: "Aptos",
    fontSize: 8,
    bold: true,
    color: "8A95A8",
    align: "right",
    margin: 0
  });
}

function addKicker(slide, text, x = margin, y = 0.44, color = C.blue) {
  slide.addText(text.toUpperCase(), {
    x,
    y,
    w: 5.8,
    h: 0.22,
    fontFace: "Aptos",
    fontSize: 7.5,
    bold: true,
    color,
    charSpace: 1.2,
    margin: 0
  });
}

function addTitle(slide, title, opts = {}) {
  slide.addText(title, {
    x: opts.x ?? margin,
    y: opts.y ?? 0.78,
    w: opts.w ?? 8.1,
    h: opts.h ?? 1.0,
    fontFace: "Aptos Display",
    fontSize: opts.size ?? 28,
    bold: true,
    color: opts.color ?? C.ink,
    breakLine: false,
    fit: "shrink",
    margin: 0
  });
}

function addBody(slide, text, opts = {}) {
  slide.addText(text, {
    x: opts.x ?? margin,
    y: opts.y ?? 1.9,
    w: opts.w ?? 5.7,
    h: opts.h ?? 1.1,
    fontFace: "Aptos",
    fontSize: opts.size ?? 13,
    color: opts.color ?? C.muted,
    valign: "top",
    fit: "shrink",
    breakLine: false,
    margin: 0
  });
}

function addChip(slide, text, x, y, w, color = C.blue) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h: 0.34,
    rectRadius: 0.06,
    fill: { color },
    line: { color, transparency: 100 }
  });
  slide.addText(text, {
    x: x + 0.12,
    y: y + 0.075,
    w: w - 0.24,
    h: 0.16,
    fontSize: 7.3,
    bold: true,
    color: C.white,
    align: "center",
    margin: 0
  });
}

function addPanel(slide, x, y, w, h, fill = C.white, line = C.line) {
  slide.addShape(pptx.ShapeType.roundRect, {
    x,
    y,
    w,
    h,
    rectRadius: 0.08,
    fill: { color: fill },
    line: { color: line, width: 0.7 }
  });
}

function addBulletList(slide, items, x, y, w, h, opts = {}) {
  const runs = [];
  for (const item of items) {
    runs.push({
      text: item,
      options: {
        bullet: { type: "ul" },
        hanging: 3,
        breakLine: true
      }
    });
  }
  slide.addText(runs, {
    x,
    y,
    w,
    h,
    fontFace: "Aptos",
    fontSize: opts.size ?? 11.2,
    color: opts.color ?? C.ink,
    fit: "shrink",
    breakLine: false,
    paraSpaceAfterPt: 5,
    margin: 0.03
  });
}

function addNumberedPill(slide, n, label, x, y, color) {
  slide.addShape(pptx.ShapeType.ellipse, {
    x,
    y,
    w: 0.48,
    h: 0.48,
    fill: { color },
    line: { color, transparency: 100 }
  });
  slide.addText(n, {
    x,
    y: y + 0.13,
    w: 0.48,
    h: 0.16,
    fontSize: 8,
    bold: true,
    color: C.white,
    align: "center",
    margin: 0
  });
  slide.addText(label, {
    x: x + 0.62,
    y: y + 0.08,
    w: 2.3,
    h: 0.32,
    fontSize: 10.2,
    bold: true,
    color: C.ink,
    fit: "shrink",
    margin: 0
  });
}

function slide1() {
  const slide = pptx.addSlide();
  slide.background = { color: C.navy };
  slide.addShape(pptx.ShapeType.rect, { x: 0, y: 0, w: deckW, h: deckH, fill: { color: C.navy }, line: { transparency: 100 } });
  slide.addShape(pptx.ShapeType.rect, { x: 8.25, y: 0, w: 5.1, h: deckH, fill: { color: "12233F" }, line: { transparency: 100 } });
  addKicker(slide, "Investor snapshot", margin, 0.58, "7DD3FC");
  addTitle(slide, "LicitaCheck transforma licitações em uma operação gerenciável", {
    y: 1.04,
    w: 7.2,
    h: 1.55,
    size: 30,
    color: C.white
  });
  addBody(
    slide,
    "Uma plataforma vertical para empresas que vendem ao governo: encontra oportunidades, entende editais, organiza decisões, estrutura propostas e acompanha a execução.",
    { y: 3.0, w: 6.7, h: 0.8, size: 13.8, color: "CBD5E1" }
  );
  addChip(slide, "Radar", 0.6, 4.22, 1.02, C.blue);
  addChip(slide, "Análise", 1.76, 4.22, 1.12, C.cyan);
  addChip(slide, "Proposta", 3.02, 4.22, 1.25, C.green);
  addChip(slide, "Monitoramento", 4.42, 4.22, 1.78, C.amber);
  addChip(slide, "Relatórios", 6.35, 4.22, 1.32, C.rose);

  const steps = [
    ["01", "Buscar"],
    ["02", "Entender"],
    ["03", "Decidir"],
    ["04", "Executar"],
    ["05", "Acompanhar"]
  ];
  steps.forEach(([n, t], i) => {
    const x = 8.78 + (i % 2) * 1.95;
    const y = 1.15 + Math.floor(i / 2) * 1.28;
    slide.addShape(pptx.ShapeType.roundRect, {
      x,
      y,
      w: 1.46,
      h: 0.8,
      rectRadius: 0.07,
      fill: { color: i === 4 ? "1D4ED8" : "F8FAFC" },
      line: { color: i === 4 ? "1D4ED8" : "334155", transparency: i === 4 ? 100 : 0 }
    });
    slide.addText(n, { x: x + 0.13, y: y + 0.12, w: 0.5, h: 0.14, fontSize: 7, bold: true, color: i === 4 ? C.white : C.blue, margin: 0 });
    slide.addText(t, { x: x + 0.13, y: y + 0.38, w: 1.2, h: 0.17, fontSize: 9.2, bold: true, color: i === 4 ? C.white : C.ink, margin: 0 });
  });
  slide.addText("Tese", { x: 8.78, y: 5.32, w: 1.0, h: 0.18, fontSize: 7.5, bold: true, color: "7DD3FC", charSpace: 1, margin: 0 });
  slide.addText("O valor está em conectar a jornada inteira, não em ser apenas mais um buscador de edital.", {
    x: 8.78,
    y: 5.62,
    w: 3.6,
    h: 0.72,
    fontSize: 15,
    bold: true,
    color: C.white,
    fit: "shrink",
    margin: 0
  });
  addFooter(slide, 1);
}

function slide2() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addKicker(slide, "Problema");
  addTitle(slide, "Vender para o governo ainda depende de esforço artesanal", { w: 8.4 });
  addBody(slide, "Empresas acompanham portais, leem documentos longos, checam exigências e controlam prazos em ferramentas separadas.", { y: 1.86, w: 6.1 });
  const pains = [
    ["Editais longos", "Horas de leitura antes de saber se vale participar.", C.blue],
    ["Exigências escondidas", "Certidões, atestados e comprovações aparecem tarde.", C.rose],
    ["Prazos apertados", "Decisão comercial precisa sair antes que a janela feche.", C.amber],
    ["Operação espalhada", "Planilhas, e-mails e portais quebram a visão do processo.", C.green]
  ];
  pains.forEach(([title, body, color], i) => {
    const x = 0.7 + (i % 2) * 3.55;
    const y = 3.28 + Math.floor(i / 2) * 1.32;
    slide.addShape(pptx.ShapeType.line, { x, y, w: 2.9, h: 0, line: { color, width: 2.3 } });
    slide.addText(title, { x, y: y + 0.22, w: 2.95, h: 0.24, fontSize: 12.2, bold: true, color: C.ink, margin: 0 });
    slide.addText(body, { x, y: y + 0.58, w: 2.95, h: 0.34, fontSize: 9.2, color: C.muted, fit: "shrink", margin: 0 });
  });
  addPanel(slide, 8.6, 1.02, 3.72, 5.36, "F8FAFC", "E2E8F0");
  slide.addText("Consequência", { x: 9.0, y: 1.46, w: 2.2, h: 0.18, fontSize: 8, bold: true, color: C.blue, charSpace: 1, margin: 0 });
  slide.addText("A empresa perde edital bom, entra em edital ruim ou chega despreparada na disputa.", {
    x: 9.0,
    y: 1.86,
    w: 2.75,
    h: 1.2,
    fontSize: 21,
    bold: true,
    color: C.ink,
    fit: "shrink",
    margin: 0
  });
  addBulletList(slide, ["Mais retrabalho", "Mais risco documental", "Menos previsibilidade comercial"], 9.05, 4.05, 2.62, 1.25, { size: 10.3 });
  addFooter(slide, 2);
}

function slide3() {
  const slide = pptx.addSlide();
  slide.background = { color: C.soft };
  addKicker(slide, "Solução");
  addTitle(slide, "Uma esteira operacional para licitações", { w: 7.2 });
  addBody(slide, "O LicitaCheck organiza a oportunidade desde a busca até o acompanhamento pós-participação.", { y: 1.82, w: 5.3 });
  const flow = [
    ["Radar", "PNCP, filtros e importação"],
    ["Análise", "edital, documentos, riscos"],
    ["Decisão", "participar, analisar ou descartar"],
    ["Proposta", "itens e condições comerciais"],
    ["Agenda", "prazos, sessões e ações"],
    ["Monitor", "eventos, mensagens e alertas"]
  ];
  flow.forEach(([title, body], i) => {
    const x = 0.78 + i * 2.03;
    const y = 3.35 + (i % 2) * 0.42;
    slide.addShape(pptx.ShapeType.roundRect, { x, y, w: 1.64, h: 1.05, rectRadius: 0.07, fill: { color: C.white }, line: { color: "D6DCE8" } });
    slide.addText(title, { x: x + 0.15, y: y + 0.18, w: 1.32, h: 0.2, fontSize: 11, bold: true, color: C.ink, align: "center", margin: 0 });
    slide.addText(body, { x: x + 0.13, y: y + 0.5, w: 1.38, h: 0.34, fontSize: 7.4, color: C.muted, align: "center", fit: "shrink", margin: 0 });
    if (i < flow.length - 1) {
      slide.addShape(pptx.ShapeType.chevron, { x: x + 1.71, y: y + 0.35, w: 0.23, h: 0.28, fill: { color: C.blue }, line: { transparency: 100 } });
    }
  });
  addPanel(slide, 8.8, 0.82, 3.7, 1.92, C.navy, C.navy);
  slide.addText("Resumo para investidor", { x: 9.15, y: 1.14, w: 2.6, h: 0.18, fontSize: 8, bold: true, color: "7DD3FC", charSpace: 1, margin: 0 });
  slide.addText("Produto vertical com workflow recorrente, dados proprietários de uso e módulos premium acopláveis.", {
    x: 9.15,
    y: 1.52,
    w: 2.85,
    h: 0.72,
    fontSize: 14.8,
    bold: true,
    color: C.white,
    fit: "shrink",
    margin: 0
  });
  addFooter(slide, 3);
}

function slide4() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addKicker(slide, "Produto hoje");
  addTitle(slide, "O LicitaCheck já cobre a rotina essencial do comprador público privado", { w: 9.4 });
  const items = [
    "Radar com PNCP e importação em um clique",
    "Análise de edital: objeto, prazos, valor, exigências e riscos",
    "Consulta e verificação por CNPJ",
    "Extração, OCR e classificação de documentos",
    "Motor de conformidade determinístico",
    "Relatórios executivos e impressão",
    "Propostas estruturadas com dados do edital",
    "Agenda de prazos e sessões",
    "Monitoramento com in-app, e-mail e WhatsApp",
    "Admin para usuários, planos, assinaturas e operação"
  ];
  addBulletList(slide, items.slice(0, 5), 0.75, 2.0, 5.35, 3.35, { size: 11.1 });
  addBulletList(slide, items.slice(5), 6.55, 2.0, 5.45, 3.35, { size: 11.1 });
  slide.addShape(pptx.ShapeType.rect, { x: 0.75, y: 5.9, w: 11.2, h: 0.05, fill: { color: C.blue }, line: { transparency: 100 } });
  slide.addText("Mensagem-chave: o MVP não é só uma tela bonita; há backend, integrações, pipeline documental, monitoramento e camada comercial.", {
    x: 0.78,
    y: 6.16,
    w: 10.9,
    h: 0.28,
    fontSize: 12.2,
    bold: true,
    color: C.ink,
    margin: 0
  });
  addFooter(slide, 4);
}

function slide5() {
  const slide = pptx.addSlide();
  slide.background = { color: C.navy };
  addKicker(slide, "Workflow", margin, 0.48, "7DD3FC");
  addTitle(slide, "Cada módulo alimenta o próximo", { color: C.white, w: 7.6 });
  addBody(slide, "Isso reduz retrabalho e cria retenção: quanto mais processos o cliente gerencia na plataforma, mais contexto o LicitaCheck acumula.", { y: 1.75, w: 6.3, color: "CBD5E1" });
  const lanes = [
    ["1", "Radar", "descobre"],
    ["2", "Análise", "interpreta"],
    ["3", "Decisão", "prioriza"],
    ["4", "Proposta", "estrutura"],
    ["5", "Agenda", "coordena"],
    ["6", "Monitoramento", "acompanha"],
    ["7", "Relatórios", "documenta"]
  ];
  lanes.forEach(([n, title, verb], i) => {
    const y = 3.0 + i * 0.46;
    slide.addShape(pptx.ShapeType.line, { x: 1.1, y: y + 0.2, w: 9.5, h: 0, line: { color: "334155", width: 1 } });
    slide.addText(n, { x: 0.75, y: y + 0.08, w: 0.22, h: 0.16, fontSize: 7.2, bold: true, color: "7DD3FC", margin: 0 });
    slide.addText(title, { x: 1.25, y: y + 0.05, w: 2.1, h: 0.18, fontSize: 10.8, bold: true, color: C.white, margin: 0 });
    slide.addText(verb, { x: 3.65, y: y + 0.06, w: 1.15, h: 0.16, fontSize: 8.8, color: "94A3B8", margin: 0 });
    slide.addShape(pptx.ShapeType.ellipse, { x: 10.85, y: y + 0.07, w: 0.18, h: 0.18, fill: { color: [C.blue, C.cyan, C.green, C.amber, C.rose, "A855F7", "F97316"][i] }, line: { transparency: 100 } });
  });
  addPanel(slide, 8.8, 1.0, 3.68, 1.38, "15294B", "244263");
  slide.addText("Moat operacional", { x: 9.12, y: 1.26, w: 2.2, h: 0.18, fontSize: 8, bold: true, color: "7DD3FC", charSpace: 1, margin: 0 });
  slide.addText("A plataforma vira o sistema de registro da rotina de licitações.", { x: 9.12, y: 1.62, w: 2.78, h: 0.34, fontSize: 12.4, bold: true, color: C.white, margin: 0 });
  addFooter(slide, 5);
}

function slide6() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addKicker(slide, "Diferenciais");
  addTitle(slide, "Pontos fortes que um investidor deve enxergar", { w: 8.4 });
  const strengths = [
    ["Integrações oficiais", "PNCP, TCU e suporte a CEIS/CNEP com token oficial.", C.blue],
    ["IA assistiva com controle", "Apoia sínteses e respostas sem substituir regras determinísticas.", C.cyan],
    ["Documentos difíceis", "OCR, classificação e extração para PDFs e anexos.", C.green],
    ["Monitoramento real", "Eventos por API, sessão ou e-mail; alertas in-app, e-mail e WhatsApp.", C.amber],
    ["SaaS completo", "Login, planos, checkout, assinaturas, permissões e admin.", C.rose],
    ["Expansão modular", "Arquitetura por portais, estratégias, jobs e módulos premium.", "7C3AED"]
  ];
  strengths.forEach(([title, body, color], i) => {
    const x = 0.72 + (i % 3) * 4.08;
    const y = 2.05 + Math.floor(i / 3) * 1.72;
    slide.addShape(pptx.ShapeType.rect, { x, y, w: 0.08, h: 1.02, fill: { color }, line: { transparency: 100 } });
    slide.addText(title, { x: x + 0.25, y, w: 3.1, h: 0.22, fontSize: 12, bold: true, color: C.ink, margin: 0 });
    slide.addText(body, { x: x + 0.25, y: y + 0.37, w: 3.15, h: 0.48, fontSize: 9.2, color: C.muted, fit: "shrink", margin: 0 });
  });
  addFooter(slide, 6);
}

function slide7() {
  const slide = pptx.addSlide();
  slide.background = { color: C.soft };
  addKicker(slide, "Arquitetura");
  addTitle(slide, "Base técnica preparada para operar e escalar", { w: 8.0 });
  const layers = [
    ["Experiência", "Next.js, dashboards, Radar, análises, propostas, agenda e monitoramento"],
    ["Dados e regras", "Prisma, PostgreSQL, scoring, conformidade, deduplicação e matching"],
    ["Documentos", "Upload, OCR, parsing, extração, classificação e relatórios"],
    ["Integrações", "PNCP, TCU, portais, e-mail, sessão, webhook, WhatsApp e billing"],
    ["Operação", "Admin, health checks, jobs, worker, cron, LGPD e permissões"]
  ];
  layers.forEach(([title, body], i) => {
    const y = 1.65 + i * 0.82;
    addPanel(slide, 0.78, y, 11.7, 0.56, i % 2 === 0 ? C.white : "F9FBFF", "D8DEE9");
    slide.addText(title, { x: 1.1, y: y + 0.16, w: 1.6, h: 0.17, fontSize: 9.5, bold: true, color: C.blue, margin: 0 });
    slide.addText(body, { x: 2.9, y: y + 0.16, w: 8.7, h: 0.17, fontSize: 9.4, color: C.ink, fit: "shrink", margin: 0 });
  });
  slide.addText("Leitura para investimento", { x: 0.82, y: 6.25, w: 2.4, h: 0.18, fontSize: 8, bold: true, color: C.blue, charSpace: 1, margin: 0 });
  slide.addText("O sistema já tem separação entre produto, automação, integrações e operação administrativa.", { x: 3.1, y: 6.22, w: 7.9, h: 0.24, fontSize: 11.2, bold: true, color: C.ink, margin: 0 });
  addFooter(slide, 7);
}

function slide8() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addKicker(slide, "Valor");
  addTitle(slide, "Onde o LicitaCheck captura valor", { w: 7.2 });
  addBody(slide, "O produto combina ganho de eficiência para o cliente com módulos premium que aumentam expansão de conta.", { y: 1.72, w: 5.8 });
  addPanel(slide, 0.78, 3.0, 5.55, 2.65, "F8FAFC", "E2E8F0");
  slide.addText("Para o cliente", { x: 1.12, y: 3.32, w: 2.2, h: 0.2, fontSize: 13, bold: true, color: C.ink, margin: 0 });
  addBulletList(slide, ["Mais oportunidades qualificadas", "Menos leitura manual", "Menos risco documental", "Mais controle de prazo", "Propostas com menos retrabalho"], 1.15, 3.78, 4.45, 1.35, { size: 9.5 });
  addPanel(slide, 7.0, 3.0, 5.2, 2.65, C.navy, C.navy);
  slide.addText("Para o negócio", { x: 7.36, y: 3.32, w: 2.4, h: 0.2, fontSize: 13, bold: true, color: C.white, margin: 0 });
  addBulletList(slide, ["SaaS com planos e upgrades", "Módulos premium por complexidade", "Expansão por portais e setores", "Uso recorrente por calendário de licitações"], 7.38, 3.8, 4.15, 1.28, { size: 9.5, color: "E2E8F0" });
  addFooter(slide, 8);
}

function slide9() {
  const slide = pptx.addSlide();
  slide.background = { color: C.navy };
  addKicker(slide, "Timing", margin, 0.5, "7DD3FC");
  addTitle(slide, "Por que agora", { color: C.white, w: 6.6 });
  addBody(slide, "O PNCP e a digitalização aumentaram o volume de dados disponíveis. O gargalo mudou: o cliente precisa filtrar, decidir e acompanhar.", { y: 1.78, w: 6.1, color: "CBD5E1" });
  const points = [
    ["Digitalização", "Mais processos online e mais dados públicos."],
    ["Fragmentação", "Múltiplos portais e formatos de documento."],
    ["Competição", "PMEs precisam operar com disciplina sem montar times grandes."]
  ];
  points.forEach(([title, body], i) => {
    const x = 0.84 + i * 4.0;
    const y = 3.72;
    slide.addShape(pptx.ShapeType.roundRect, { x, y, w: 3.1, h: 1.34, rectRadius: 0.06, fill: { color: "15294B" }, line: { color: "244263" } });
    slide.addText(title, { x: x + 0.22, y: y + 0.26, w: 2.5, h: 0.2, fontSize: 12.5, bold: true, color: C.white, margin: 0 });
    slide.addText(body, { x: x + 0.22, y: y + 0.68, w: 2.5, h: 0.34, fontSize: 9.3, color: "CBD5E1", fit: "shrink", margin: 0 });
  });
  slide.addShape(pptx.ShapeType.line, { x: 0.85, y: 5.92, w: 11.4, h: 0, line: { color: "38BDF8", width: 1.2 } });
  slide.addText("A oportunidade: ser a camada de inteligência operacional entre dados públicos, portais e decisão comercial.", { x: 0.86, y: 6.2, w: 10.4, h: 0.28, fontSize: 13, bold: true, color: C.white, margin: 0 });
  addFooter(slide, 9);
}

function slide10() {
  const slide = pptx.addSlide();
  slide.background = { color: C.white };
  addKicker(slide, "Próximo estágio");
  addTitle(slide, "Investimento acelera robustez, distribuição e módulos premium", { w: 9.0 });
  const roadmap = [
    ["1", "Produção", "hardening, segurança e métricas"],
    ["2", "Tração", "casos reais por segmento e funil comercial"],
    ["3", "Portais", "novos conectores e monitoramento com SLA"],
    ["4", "Automação", "lances com mais simulação e operação assistida"],
    ["5", "Expansão", "módulos premium e playbooks por vertical"]
  ];
  roadmap.forEach(([n, title, body], i) => {
    const x = 0.92 + i * 2.38;
    addNumberedPill(slide, n, title, x, 2.6, [C.blue, C.cyan, C.green, C.amber, C.rose][i]);
    slide.addText(body, { x: x + 0.62, y: 3.16, w: 1.58, h: 0.5, fontSize: 8.2, color: C.muted, fit: "shrink", margin: 0 });
    if (i < roadmap.length - 1) {
      slide.addShape(pptx.ShapeType.line, { x: x + 2.02, y: 2.84, w: 0.58, h: 0, line: { color: "CAD3E2", width: 1.2, beginArrowType: "none", endArrowType: "triangle" } });
    }
  });
  addPanel(slide, 1.08, 4.92, 11.15, 1.08, C.navy, C.navy);
  slide.addText("Fechamento", { x: 1.46, y: 5.22, w: 1.2, h: 0.18, fontSize: 8, bold: true, color: "7DD3FC", charSpace: 1, margin: 0 });
  slide.addText("LicitaCheck já nasce como plataforma vertical. O capital entra para transformar produto funcional em operação escalável.", {
    x: 2.72,
    y: 5.15,
    w: 8.6,
    h: 0.32,
    fontSize: 14.2,
    bold: true,
    color: C.white,
    fit: "shrink",
    margin: 0
  });
  addFooter(slide, 10);
}

[slide1, slide2, slide3, slide4, slide5, slide6, slide7, slide8, slide9, slide10].forEach((fn) => fn());

const out = path.resolve("docs/LicitaCheck_carrossel_investidor.pptx");
await pptx.writeFile({ fileName: out });
console.log(out);
