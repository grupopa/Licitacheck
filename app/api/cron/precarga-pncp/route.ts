import { NextRequest, NextResponse } from "next/server";
import { spawn } from "node:child_process";
import { readFileSync, existsSync } from "node:fs";

import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/logging/logger";
import { assertCronAuthorized } from "@/server/security/cron-auth";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";
export const maxDuration = 1800;

const routeLogger = logger.child({ scope: "api", route: "POST /api/cron/precarga-pncp" });
const CACHE_PATH = process.env.PRECARGA_CACHE_PATH || "/tmp/pncp-cache.json";
const SCRIPT_PATH = "/opt/licitacheck/scripts/precarga-pncp.js";

export async function POST(request: NextRequest) {
  const startedAt = Date.now();

  try {
    const auth = assertCronAuthorized(request);
    if (!auth.ok) return auth.response;

    routeLogger.info("Iniciando pre-carga PNCP");

    const exitCode: number = await new Promise((resolve) => {
      const child = spawn("node", [SCRIPT_PATH], {
        stdio: ["ignore", "pipe", "pipe"],
        env: {
          ...process.env,
          PRECARGA_CACHE_PATH: CACHE_PATH,
        },
      });
      child.stdout.on("data", (chunk) => {
        routeLogger.info(chunk.toString().trim());
      });
      child.stderr.on("data", (chunk) => {
        routeLogger.warn(chunk.toString().trim());
      });
      child.on("close", (code) => resolve(code ?? 1));
    });

    if (exitCode !== 0) {
      return NextResponse.json(
        { ok: false, error: `precarga-pncp.js saiu com codigo ${exitCode}` },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!existsSync(CACHE_PATH)) {
      return NextResponse.json(
        { ok: false, error: "Cache nao gerado" },
        { status: 500, headers: { "Cache-Control": "no-store" } }
      );
    }

    const raw = readFileSync(CACHE_PATH, "utf8");
    const cache = JSON.parse(raw) as {
      capturedAt: string;
      itens: Array<{
        numeroControlePncp: string;
        dataPublicacaoPncp?: string;
        dataAberturaProposta?: string;
        dataEncerramentoProposta?: string;
        uf?: string;
        city?: string | null;
        modalidadeId?: number;
        modalidadeNome?: string;
        objetoCompra?: string;
        orgaoCnpj?: string;
        orgaoRazaoSocial?: string;
        valorTotalEstimado?: number;
        situacaoCompraId?: number;
        situacaoCompraNome?: string;
        srp?: boolean;
        linkSistemaOrigem?: string;
      }>;
    };

    const capturedAt = new Date(cache.capturedAt);
    const itens = cache.itens || [];
    let inserted = 0;
    let updated = 0;
    const CHUNK_SIZE = 50;

    for (let i = 0; i < itens.length; i += CHUNK_SIZE) {
      const chunk = itens.slice(i, i + CHUNK_SIZE);
      await prisma.$transaction(
        chunk.map((item) => {
          if (!item.numeroControlePncp) return prisma.radarOpportunityIndex.delete({ where: { numeroControlePncp: "" } }).catch(() => null);
          const numeroControlePncp = item.numeroControlePncp.trim();
          const queryTextNormalized = item.objetoCompra
            ? item.objetoCompra.normalize("NFKC").toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim()
            : null;
          return prisma.radarOpportunityIndex.upsert({
            where: { numeroControlePncp },
            create: {
              numeroControlePncp,
              queryTextNormalized,
              uf: item.uf ?? null,
              city: item.city ?? null,
              modalidadeId: item.modalidadeId ?? null,
              dataPublicacaoPncp: item.dataPublicacaoPncp ? new Date(item.dataPublicacaoPncp) : null,
              dataAberturaProposta: item.dataAberturaProposta ? new Date(item.dataAberturaProposta) : null,
              dataEncerramentoProposta: item.dataEncerramentoProposta ? new Date(item.dataEncerramentoProposta) : null,
              sourceKind: "proposta-open",
              sourceCapturedAt: capturedAt,
              objetoCompra: item.objetoCompra ?? null,
              orgaoCnpj: item.orgaoCnpj ?? null,
              orgaoRazaoSocial: item.orgaoRazaoSocial ?? null,
              valorTotalEstimado: item.valorTotalEstimado ?? null,
              situacaoCompraId: item.situacaoCompraId ?? null,
              situacaoCompraNome: item.situacaoCompraNome ?? null,
              modalidadeNome: item.modalidadeNome ?? null,
              srp: item.srp ?? null,
              linkSistemaOrigem: item.linkSistemaOrigem ?? null,
            },
            update: {
              queryTextNormalized,
              uf: item.uf ?? null,
              city: item.city ?? null,
              modalidadeId: item.modalidadeId ?? null,
              dataPublicacaoPncp: item.dataPublicacaoPncp ? new Date(item.dataPublicacaoPncp) : null,
              dataAberturaProposta: item.dataAberturaProposta ? new Date(item.dataAberturaProposta) : null,
              dataEncerramentoProposta: item.dataEncerramentoProposta ? new Date(item.dataEncerramentoProposta) : null,
              sourceCapturedAt: capturedAt,
              objetoCompra: item.objetoCompra ?? null,
              orgaoCnpj: item.orgaoCnpj ?? null,
              orgaoRazaoSocial: item.orgaoRazaoSocial ?? null,
              valorTotalEstimado: item.valorTotalEstimado ?? null,
              situacaoCompraId: item.situacaoCompraId ?? null,
              situacaoCompraNome: item.situacaoCompraNome ?? null,
              modalidadeNome: item.modalidadeNome ?? null,
              srp: item.srp ?? null,
              linkSistemaOrigem: item.linkSistemaOrigem ?? null,
            },
          }).then(() => ({ op: "upsert" as const })).catch(() => ({ op: "skip" as const }));
        })
      );
      inserted += chunk.length;
    }

    await prisma.radarSyncState.upsert({
      where: { key: "pncp-opportunities-open" },
      create: {
        key: "pncp-opportunities-open",
        status: "READY",
        message: `Precarga PNCP concluida. ${itens.length} itens em ${cache.paginasFetched} paginas`,
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastFullSyncAt: new Date(),
      },
      update: {
        status: "READY",
        message: `Precarga PNCP concluida. ${itens.length} itens em ${cache.paginasFetched} paginas`,
        lastSuccessAt: new Date(),
        lastAttemptAt: new Date(),
        lastFullSyncAt: new Date(),
      },
    });

    routeLogger.info("Precarga finalizada", {
      totalItens: itens.length,
      paginasFetched: cache.paginasFetched,
      latencyMs: Date.now() - startedAt,
    });

    return NextResponse.json(
      {
        ok: true,
        totalItens: itens.length,
        paginasFetched: cache.paginasFetched,
        latencyMs: Date.now() - startedAt,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/cron/precarga-pncp",
      fallbackMessage: "Falha na pre-carga PNCP.",
    });
  }
}
