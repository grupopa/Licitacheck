import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { scorePncpAttachmentForPrimary } from "@/server/services/radar/pncp-attachments-store";

type Params = {
  params: Promise<{ id: string }>;
};

type PncpFileEntry = {
  url?: string | null;
  titulo?: string | null;
  tipoDocumentoNome?: string | null;
  tipoDocumentoId?: number | null;
  sequencialDocumento?: number | null;
};

function parsePncpControlNumber(value: string | null | undefined) {
  if (!value) return null;
  const match = value.match(/^(\d{14})-\d+-(\d+)\/(\d{4})$/);
  if (!match) return null;
  return { cnpj: match[1], sequencial: Number(match[2]), ano: Number(match[3]) };
}

function extractControlFromUrl(url: string) {
  const match = url.match(/\/orgaos\/(\d{14})\/compras\/(\d{4})\/(\d+)\/arquivos/i);
  if (!match) return null;
  return { cnpj: match[1], ano: Number(match[2]), sequencial: Number(match[3]) };
}

async function fetchPncpAttachmentList(cnpj: string, ano: number, sequencial: number) {
  const listUrl = `https://pncp.gov.br/api/pncp/v1/orgaos/${cnpj}/compras/${ano}/${sequencial}/arquivos`;
  const response = await fetch(listUrl, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(20000)
  });
  if (!response.ok) return null;
  return response.json() as Promise<PncpFileEntry[]>;
}

function pickBestAttachmentUrl(files: PncpFileEntry[]) {
  const scored = files
    .filter((f) => f.url)
    .map((f) => ({
      url: f.url!,
      score: scorePncpAttachmentForPrimary({
        title: f.titulo,
        documentType: f.tipoDocumentoNome,
        tipoDocumentoId: f.tipoDocumentoId ?? undefined
      })
    }))
    .sort((a, b) => b.score - a.score);
  return scored[0]?.url ?? null;
}

export async function GET(request: Request, { params }: Params) {
  try {
    const { id } = await params;
    const user = await requireCurrentUserForApi(request);

    const analysis = await prisma.analysis.findFirst({
      where: { id, userId: user.id },
      select: {
        pncpControlNumber: true,
        sourceReferences: true
      }
    });

    if (!analysis) {
      return NextResponse.json({ error: "Análise não encontrada." }, { status: 404 });
    }

    // 1. Try control number from analysis record directly.
    let parsed = parsePncpControlNumber(analysis.pncpControlNumber);

    // 2. Fall back: extract from first documentUrl in sourceReferences.
    if (!parsed && Array.isArray(analysis.sourceReferences)) {
      for (const ref of analysis.sourceReferences as Record<string, unknown>[]) {
        const url = (ref.documentUrl ?? ref.url) as string | undefined;
        if (url) {
          parsed = extractControlFromUrl(url);
          if (parsed) break;
        }
      }
    }

    if (!parsed) {
      return NextResponse.json(
        { error: "Número de controle PNCP não encontrado para esta análise." },
        { status: 422 }
      );
    }

    const files = await fetchPncpAttachmentList(parsed.cnpj, parsed.ano, parsed.sequencial);

    if (!files || files.length === 0) {
      return NextResponse.json(
        { error: "Nenhum arquivo encontrado no PNCP para esta licitação." },
        { status: 404 }
      );
    }

    const bestUrl = pickBestAttachmentUrl(files);

    if (!bestUrl) {
      return NextResponse.json(
        { error: "Nenhum arquivo válido encontrado no PNCP." },
        { status: 404 }
      );
    }

    return NextResponse.redirect(bestUrl);
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "GET /api/analyses/[id]/edital-download",
      fallbackMessage: "Falha ao localizar o edital no PNCP."
    });
  }
}
