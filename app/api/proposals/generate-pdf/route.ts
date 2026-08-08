import { NextResponse } from "next/server";
import { PDFDocument, PDFPage, StandardFonts, rgb, type PDFFont } from "pdf-lib";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { formatCurrencyBRL, formatDate } from "@/lib/format";
import { normalizeSafeExternalUrl } from "@/lib/security/url";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";

type ProposalData = {
  proposalNumber: string;
  companyName: string;
  companyCnpj: string;
  companyAddress: string;
  contactName: string;
  contactRole: string;
  contactEmail: string;
  contactPhone: string;
  recipient: string;
  editalNumber: string;
  processNumber: string;
  modality: string;
  object: string;
  validityDays: string;
  deliveryTerm: string;
  paymentTerms: string;
  warranty: string;
  freightTerms: string;
  globalDiscountPercent: string;
  declarations: string;
  notes: string;
  items: Array<{
    id: string;
    label: string;
    description: string;
    quantity: string;
    unit: string;
    unitPrice: string;
    brandModel: string;
    notes: string;
  }>;
  logoUrl?: string;
};

export async function POST(request: Request) {
  try {
    const user = await requireCurrentUserForApi(request);
    const data = await request.json() as ProposalData;

    // Validar dados obrigatórios
    if (!data.companyName || !data.companyCnpj || data.items.length === 0) {
      throw new AppError({
        message: "Dados incompletos para gerar PDF.",
        code: "PROPOSAL_VALIDATION_FAILED",
        statusCode: 400
      });
    }

    // Criar PDF
    const pdf = await PDFDocument.create();
    pdf.setTitle(`Proposta ${data.proposalNumber}`);
    pdf.setSubject(`LicitaCheck - proposta comercial`);
    pdf.setProducer("LicitaCheck");

    const regular = await pdf.embedFont(StandardFonts.Helvetica);
    const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
    const safeLogoUrl = normalizeSafeExternalUrl(data.logoUrl);
    const logo = safeLogoUrl ? await loadLogo(pdf, safeLogoUrl) : null;

    // Adicionar página
    const page = pdf.addPage([595.28, 841.89]);
    const margin = 38;
    const width = page.getWidth();
    let y = 792;

    // Funções auxiliares
    const drawText = (text: string, x: number, currentY: number, size = 9, font = regular, color = rgb(0.08, 0.11, 0.18)) => {
      page.drawText(safePdfText(text), { x, y: currentY, size, font, color });
    };

    const drawWrapped = (text: string, x: number, currentY: number, maxWidth: number, size = 9, font = regular) => {
      for (const line of wrapText(safePdfText(text || "-"), maxWidth, size, font)) {
        drawText(line, x, currentY, size, font);
        currentY -= size + 4;
      }
      return currentY;
    };

    // Cabeçalho com logo
    page.drawRectangle({ x: 0, y: 754, width, height: 88, color: rgb(0.04, 0.07, 0.12) });
    const companyX = logo ? margin + 128 : margin;

    if (logo) {
      const dimensions = fitImage(logo, 108, 76);
      page.drawImage(logo, {
        x: margin,
        y: 760,
        width: dimensions.width,
        height: dimensions.height
      });
    }

    drawText(data.companyName, companyX, 812, 12, bold, rgb(1, 1, 1));
    drawText(`${data.companyCnpj} | ${data.contactPhone}`, companyX, 794, 8.5, regular, rgb(0.82, 0.88, 0.96));
    drawText(data.contactEmail, companyX, 778, 8.5, regular, rgb(0.82, 0.88, 0.96));
    drawText("PROPOSTA COMERCIAL", margin, 724, 18, bold, rgb(0.04, 0.07, 0.12));
    drawText(`Nº ${data.proposalNumber}`, margin, 704, 9.5, regular, rgb(0.16, 0.22, 0.32));
    drawText(`Data: ${formatDate(new Date())}`, margin, 690, 9.5, regular, rgb(0.16, 0.22, 0.32));

    // Seção 1: Dados da licitação
    y = 654;
    drawText("DADOS DA LICITAÇÃO", margin, y, 10, bold, rgb(0.04, 0.07, 0.12));
    y -= 20;

    y = drawWrapped(`Licitação: ${data.recipient}`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Edital/Pregão: ${data.editalNumber}`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Processo: ${data.processNumber}`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Modalidade: ${data.modality}`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Objeto: ${data.object}`, margin, y, width - margin * 2, 9, regular);
    y -= 12;

    // Seção 2: Itens
    drawText("ITENS DA PROPOSTA", margin, y, 10, bold, rgb(0.04, 0.07, 0.12));
    y -= 20;

    // Tabela de itens
    const columns = [margin, 64, 248, 310, 366, 402, 442, 498];
    drawTableHeader(page, columns, y, bold);
    y -= 24;

    for (const item of data.items) {
      const description = [item.description, item.brandModel].filter(Boolean).join(" ");
      const descLines = wrapText(description, 178, 7.2, regular).slice(0, 3);
      const rowHeight = Math.max(38, descLines.length * 9 + 14);

      if (y - rowHeight <= 86) {
        // Nova página
        page.drawRectangle({ x: 0, y: 754, width, height: 88, color: rgb(0.04, 0.07, 0.12) });
        drawText(data.companyName, companyX, 812, 12, bold, rgb(1, 1, 1));
        drawText("PROPOSTA COMERCIAL (continuação)", margin, 724, 14, bold, rgb(0.04, 0.07, 0.12));
        y = 700;
        drawTableHeader(page, columns, y, bold);
        y -= 24;
      }

      page.drawRectangle({ x: margin, y: y - rowHeight + 10, width: width - margin * 2, height: rowHeight, borderColor: rgb(0.82, 0.86, 0.92), borderWidth: 0.5 });
      drawText(item.label || `Item ${data.items.indexOf(item) + 1}`, columns[0] + 3, y, 7.2);

      let descY = y;
      descLines.forEach((descLine) => {
        drawText(descLine, columns[1] + 3, descY, 7.2);
        descY -= 9;
      });

      drawText(item.unit || "-", columns[4] + 3, y, 7.2);
      drawText(item.quantity, columns[5] + 3, y, 7.2);
      drawText(formatCurrencyBRL(parseFloat(item.unitPrice) || 0), columns[6] + 3, y, 7.2);
      drawText(formatCurrencyBRL((parseFloat(item.quantity) || 0) * (parseFloat(item.unitPrice) || 0)), columns[7] + 3, y, 7.2);

      y -= rowHeight + 7;
    }

    // Total
    const total = data.items.reduce((sum, item) => sum + ((parseFloat(item.quantity) || 0) * (parseFloat(item.unitPrice) || 0)), 0);
    page.drawRectangle({ x: width - 238, y: y - 28, width: 200, height: 30, color: rgb(0.04, 0.07, 0.12) });
    drawText(`VALOR GLOBAL: ${formatCurrencyBRL(total)}`, width - 228, y - 17, 10, bold, rgb(1, 1, 1));
    y -= 56;

    // Seção 3: Condições comerciais
    drawText("CONDIÇÕES COMERCIAIS", margin, y, 10, bold, rgb(0.04, 0.07, 0.12));
    y -= 20;

    y = drawWrapped(`Validade: ${data.validityDays} dias`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Prazo de entrega: ${data.deliveryTerm}`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Pagamento: ${data.paymentTerms}`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Garantia: ${data.warranty}`, margin, y, width - margin * 2, 9, regular);
    y -= 4;
    y = drawWrapped(`Frete: ${data.freightTerms}`, margin, y, width - margin * 2, 9, regular);
    y -= 20;

    // Seção 4: Declarações
    drawText("DECLARAÇÕES", margin, y, 10, bold, rgb(0.04, 0.07, 0.12));
    y -= 20;

    const declarationLines = data.declarations.split('\n');
    for (const line of declarationLines) {
      if (line.trim()) {
        y = drawWrapped(line, margin, y, width - margin * 2, 8.5, regular);
        y -= 8;
      }
    }
    y -= 20;

    // Seção 5: Dados do licitante
    drawText("DADOS DO LICITANTE", margin, y, 10, bold, rgb(0.04, 0.07, 0.12));
    y -= 20;

    drawText(`Razão social: ${data.companyName}`, margin, y, 9, regular);
    y -= 12;
    drawText(`CNPJ: ${data.companyCnpj}`, margin, y, 9, regular);
    y -= 12;
    drawText(`Endereço: ${data.companyAddress}`, margin, y, 9, regular);
    y -= 12;
    drawText(`E-mail: ${data.contactEmail}`, margin, y, 9, regular);
    y -= 12;
    drawText(`Telefone: ${data.contactPhone}`, margin, y, 9, regular);
    y -= 12;
    drawText(`Representante: ${data.contactName}`, margin, y, 9, regular);
    y -= 12;
    drawText(`Cargo: ${data.contactRole}`, margin, y, 9, regular);
    y -= 30;

    // Assinatura
    page.drawLine({ start: { x: margin, y }, end: { x: margin + 240, y }, thickness: 0.8, color: rgb(0.25, 0.31, 0.39) });
    drawText(data.contactName, margin, y - 16, 10, bold);
    drawText(data.contactRole, margin, y - 30, 9, regular);
    drawText(data.companyName, margin, y - 44, 9, regular);

    // Rodapé
    const pageCount = pdf.getPageCount();
    for (let i = 0; i < pageCount; i++) {
      const currentPage = pdf.getPage(i);
      drawFooter(currentPage, regular, data.companyName, i + 1, margin);
    }

    // Retornar PDF
    const pdfBytes = await pdf.save();
    const base64 = Buffer.from(pdfBytes).toString("base64");
    const dataUrl = `data:application/pdf;base64,${base64}`;

    return NextResponse.json({
      pdfUrl: dataUrl,
      proposalNumber: data.proposalNumber,
      total: formatCurrencyBRL(total)
    });

  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/proposals/generate-pdf",
      fallbackMessage: "Falha ao gerar PDF da proposta."
    });
  }
}

async function loadLogo(pdf: PDFDocument, logoUrl: string) {
  try {
    const response = await fetch(logoUrl);
    if (!response.ok) return null;

    const arrayBuffer = await response.arrayBuffer();
    const contentType = response.headers.get('content-type') || '';

    if (contentType.includes('png')) {
      return pdf.embedPng(arrayBuffer);
    } else if (contentType.includes('jpeg') || contentType.includes('jpg')) {
      return pdf.embedJpg(arrayBuffer);
    }

    return null;
  } catch {
    return null;
  }
}

function drawTableHeader(page: PDFPage, columns: number[], y: number, font: PDFFont) {
  page.drawRectangle({ x: 38, y: y - 8, width: 519.28, height: 22, color: rgb(0.04, 0.07, 0.12) });
  ["Item", "Descrição", "Un.", "Qtd.", "Unit.", "Total"].forEach((label, index) => {
    page.drawText(label, { x: columns[index] + 3, y: y - 1, size: 6.8, font, color: rgb(1, 1, 1) });
  });
}

function drawFooter(page: PDFPage, font: PDFFont, companyName: string, pageNumber: number, margin: number) {
  const width = page.getWidth();
  page.drawLine({ start: { x: margin, y: 44 }, end: { x: width - margin, y: 44 }, thickness: 0.5, color: rgb(0.84, 0.88, 0.94) });
  page.drawText(`${companyName} | Página ${pageNumber}`, { x: margin, y: 26, size: 8, font, color: rgb(0.39, 0.45, 0.55) });
}

function safePdfText(text: string) {
  return String(text ?? "").replace(/[^ -ÿ]/g, "");
}

function wrapText(text: string, maxWidth: number, size: number, font: any) {
  const words = String(text || "-").replace(/\s+/g, " ").trim().split(" ");
  const lines: string[] = [];
  let line = "";

  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (font.widthOfTextAtSize(candidate, size) <= maxWidth) {
      line = candidate;
    } else {
      if (line) lines.push(line);
      line = word;
    }
  }

  if (line) lines.push(line);
  return lines.length > 0 ? lines : ["-"];
}

function fitImage(image: any, maxWidth: number, maxHeight: number) {
  const scale = Math.min(maxWidth / image.width, maxHeight / image.height);
  return {
    width: image.width * scale,
    height: image.height * scale
  };
}