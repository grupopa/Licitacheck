import { NextResponse } from "next/server";
import { prisma } from "@/server/db";

export const dynamic = "force-dynamic";

/**
 * GET /api/radar/agency-score?cnpj=XXXXXXXXXXXXXX
 *
 * Retorna o score do órgão público baseado em:
 * - Saúde financeira (pontualidade de pagamentos, volume contratado, empenhos)
 * - Transparência (portal próprio, dados abertos, editais disponíveis)
 * - Segurança jurídica (impugnações, certidões, histórico de análises)
 * - Reputação (fornecedores, win rate, histórico de preços homologados)
 * - Volume de licitações (total e valor em 12 meses)
 *
 * Também aceita POST para refresh em massa (admin).
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const cnpj = searchParams.get("cnpj");
  const nome = searchParams.get("nome");

  if (!cnpj && !nome) {
    return NextResponse.json(
      { error: "CNPJ ou nome do órgão é obrigatório (query param: ?cnpj=... ou ?nome=...)" },
      { status: 400 },
    );
  }

  try {
    let profile;

    if (cnpj) {
      const normalizedCnpj = cnpj.replace(/\D/g, "");

      if (normalizedCnpj.length !== 14) {
        return NextResponse.json(
          { error: "CNPJ inválido — deve conter 14 dígitos" },
          { status: 400 },
        );
      }

      profile = await prisma.agencyProfile.findUnique({
        where: { cnpj: normalizedCnpj },
      });

      const deveAtualizar =
        !profile ||
        (profile.ultimaAtualizacao.getTime() < Date.now() - 24 * 60 * 60 * 1000);

      if (deveAtualizar) {
        profile = await computeAgencyScore(normalizedCnpj);
      }
    } else if (nome) {
      const nomeNormalizado = decodeURIComponent(nome)
        .normalize("NFD")
        .replace(/[\u0300-\u036f]/g, "")
        .toLowerCase();

      profile = await prisma.agencyProfile.findFirst({
        where: { nomeNormalizado: { contains: nomeNormalizado } },
        orderBy: { scoreGeral: "desc" },
      });

      if (!profile) {
        const oportunidade = await prisma.radarOpportunityIndex.findFirst({
          where: {
            agencyNormalized: { contains: nomeNormalizado },
            cnpj: { not: null },
          },
          select: { cnpj: true },
          orderBy: { dataPublicacaoPncp: "desc" },
        });

        if (oportunidade?.cnpj && oportunidade.cnpj.length === 14) {
          profile = await computeAgencyScore(oportunidade.cnpj);
        }
      }
    }

    if (!profile) {
      return NextResponse.json(
        { error: "Órgão não encontrado" },
        { status: 404 },
      );
    }

    return NextResponse.json(formatProfileResponse(profile));
  } catch (error) {
    console.error("[agency-score] Erro ao buscar score do órgão:", error);
    return NextResponse.json(
      { error: "Erro interno ao buscar score do órgão" },
      { status: 500 },
    );
  }
}

/**
 * POST /api/radar/agency-score
 * Atualiza scores de múltiplos órgãos (uso admin ou cron).
 * Body: { cnpjs?: string[], todos?: boolean, limite?: number }
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));
    const { cnpjs, todos, limite = 50 } = body as {
      cnpjs?: string[];
      todos?: boolean;
      limite?: number;
    };

    let cnpjsParaAtualizar: string[] = [];

    if (cnpjs && cnpjs.length > 0) {
      cnpjsParaAtualizar = cnpjs.map((c) => c.replace(/\D/g, "")).filter((c) => c.length === 14);
    } else if (todos) {
      // Pega CNPJs distintos dos últimos 6 meses
      const seisMesesAtras = new Date();
      seisMesesAtras.setMonth(seisMesesAtras.getMonth() - 6);

      const orgaos = await prisma.radarOpportunityIndex.findMany({
        where: {
          cnpj: { not: null },
          dataPublicacaoPncp: { gte: seisMesesAtras },
        },
        select: { cnpj: true },
        distinct: ["cnpj"],
        take: limite,
      });

      cnpjsParaAtualizar = orgaos
        .map((o) => o.cnpj!)
        .filter((c) => c.length === 14);
    } else {
      // Pega perfis desatualizados (mais de 7 dias)
      const seteDiasAtras = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const desatualizados = await prisma.agencyProfile.findMany({
        where: {
          ultimaAtualizacao: { lt: seteDiasAtras },
        },
        select: { cnpj: true },
        take: limite,
      });

      cnpjsParaAtualizar = desatualizados.map((p) => p.cnpj);
    }

    const resultados: Array<{ cnpj: string; scoreGeral: number | null; erro?: string }> = [];

    for (const cnpj of cnpjsParaAtualizar) {
      try {
        const profile = await computeAgencyScore(cnpj);
        resultados.push({ cnpj, scoreGeral: profile.scoreGeral });
      } catch (err) {
        resultados.push({
          cnpj,
          scoreGeral: null,
          erro: err instanceof Error ? err.message : "Erro desconhecido",
        });
      }
    }

    return NextResponse.json({
      atualizados: resultados.filter((r) => r.scoreGeral !== null).length,
      falhas: resultados.filter((r) => r.erro).length,
      resultados,
    });
  } catch (error) {
    console.error("[agency-score] Erro ao atualizar scores em massa:", error);
    return NextResponse.json(
      { error: "Erro interno ao atualizar scores" },
      { status: 500 },
    );
  }
}

function formatProfileResponse(profile: {
  cnpj: string;
  nome: string;
  uf: string | null;
  municipio: string | null;
  scoreGeral: number | null;
  saudeFinanceiraScore: number | null;
  indicePontualidade: number | null;
  volumeContratos12m: number | null;
  valorTotalContratos12m: number | null;
  transparenciaScore: number | null;
  portalProprio: boolean;
  dadosAbertos: boolean;
  atualizacaoPortal: string | null;
  segurancaJuridicaScore: number | null;
  litigiosidadeIndice: number | null;
  tcuAcordaos12m: number | null;
  impugnacoesFrequentes: boolean;
  reputacaoScore: number | null;
  reclamacoesFornecedor: number | null;
  winRateMedio: number | null;
  volumeLicitacoes12m: number | null;
  valorLicitado12m: number | null;
  modalidadePrincipal: string | null;
  ultimaAtualizacao: Date;
}) {
  return {
    cnpj: profile.cnpj,
    nome: profile.nome,
    uf: profile.uf,
    municipio: profile.municipio,
    scoreGeral: profile.scoreGeral,
    dimensoes: {
      saudeFinanceira: {
        score: profile.saudeFinanceiraScore,
        pontualidade: profile.indicePontualidade,
        volumeContratos: profile.volumeContratos12m,
        valorTotalContratos: profile.valorTotalContratos12m,
      },
      transparencia: {
        score: profile.transparenciaScore,
        portalProprio: profile.portalProprio,
        dadosAbertos: profile.dadosAbertos,
        atualizacaoPortal: profile.atualizacaoPortal,
      },
      segurancaJuridica: {
        score: profile.segurancaJuridicaScore,
        litigiosidade: profile.litigiosidadeIndice,
        tcuAcordaos: profile.tcuAcordaos12m,
        impugnacoesFrequentes: profile.impugnacoesFrequentes,
      },
      reputacao: {
        score: profile.reputacaoScore,
        reclamacoes: profile.reclamacoesFornecedor,
        winRate: profile.winRateMedio,
      },
      volumeLicitacoes: {
        total12m: profile.volumeLicitacoes12m,
        valor12m: profile.valorLicitado12m,
        modalidadePrincipal: profile.modalidadePrincipal,
      },
    },
    ultimaAtualizacao: profile.ultimaAtualizacao,
  };
}

/**
 * Calcula o score completo do órgão usando TODAS as fontes internas disponíveis.
 */
async function computeAgencyScore(cnpj: string) {
  const twelveMonthsAgo = new Date();
  twelveMonthsAgo.setMonth(twelveMonthsAgo.getMonth() - 12);

  const sixMonthsAgo = new Date();
  sixMonthsAgo.setMonth(sixMonthsAgo.getMonth() - 6);

  // Busca paralela de múltiplas fontes
  const [
    oportunidades,
    historicalPrices,
    certidoes,
    empenhos,
    analyses,
  ] = await Promise.all([
    // 1. Licitações do órgão (PNCP)
    prisma.radarOpportunityIndex.findMany({
      where: {
        cnpj,
        dataPublicacaoPncp: { gte: twelveMonthsAgo },
      },
      select: {
        agency: true,
        uf: true,
        city: true,
        valorTotalEstimado: true,
        modalidadeNome: true,
        editalAvailable: true,
        portalSourceName: true,
        portalSourceUrl: true,
        dataEncerramentoProposta: true,
        processingStage: true,
      },
      take: 500,
    }),
    // 2. Histórico de preços homologados
    prisma.historicalPriceRecord.findMany({
      where: {
        agencyCnpj: cnpj,
        homologationDate: { gte: twelveMonthsAgo },
      },
      select: {
        supplierName: true,
        supplierCnpj: true,
        totalValue: true,
        homologatedUnitValue: true,
        estimatedUnitValue: true,
        homologationDate: true,
      },
      take: 500,
    }),
    // 3. Certidões da empresa (órgão)
    prisma.certidaoEmpresa.findMany({
      where: { cnpj },
      select: { tipo: true, status: true, validade: true },
    }),
    // 4. Empenhos (pagamentos) — via contratos
    prisma.empenho.findMany({
      where: {
        contract: {
          opportunity: {
            pncpControlNumber: {
              in: (
                await prisma.radarOpportunityIndex.findMany({
                  where: { cnpj, dataPublicacaoPncp: { gte: twelveMonthsAgo } },
                  select: { numeroControlePncp: true },
                  take: 500,
                })
              ).map((o) => o.numeroControlePncp),
            },
          },
        },
      },
      select: {
        valueCents: true,
        status: true,
        empenhoDate: true,
      },
      take: 1000,
    }).catch(() => [] as any[]),
    // 5. Análises de editais do órgão
    prisma.analysis.findMany({
      where: {
        agency: {
          in: (
            await prisma.radarOpportunityIndex.findMany({
              where: { cnpj, dataPublicacaoPncp: { gte: twelveMonthsAgo } },
              select: { agency: true },
              take: 100,
            })
          ).map((o) => o.agency!)
            .filter(Boolean)
            .slice(0, 20),
        },
        createdAt: { gte: twelveMonthsAgo },
      },
      select: {
        status: true,
        overallRisk: true,
        opportunityPipelineStage: true,
      },
      take: 500,
    }).catch(() => [] as any[]),
  ]);

  // --- Dados básicos ---
  const nome = oportunidades[0]?.agency ?? "Órgão Desconhecido";
  const uf = oportunidades[0]?.uf ?? null;
  const municipio = oportunidades[0]?.city ?? null;
  const nomeNormalizado = nome
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase();

  // --- Volume de licitações ---
  const volumeLicitacoes12m = oportunidades.length;
  const valorLicitado12m = oportunidades.reduce(
    (sum, o) => sum + (o.valorTotalEstimado ?? 0),
    0,
  );

  // Modalidade mais frequente
  const modalidadeCounts = new Map<string, number>();
  for (const o of oportunidades) {
    if (o.modalidadeNome) {
      modalidadeCounts.set(o.modalidadeNome, (modalidadeCounts.get(o.modalidadeNome) ?? 0) + 1);
    }
  }
  let modalidadePrincipal: string | null = null;
  let maxCount = 0;
  for (const [mod, count] of modalidadeCounts) {
    if (count > maxCount) { maxCount = count; modalidadePrincipal = mod; }
  }

  // --- Transparência (0-100) ---
  const temPortalProprio = oportunidades.some((o) => o.portalSourceName && o.portalSourceName.length > 0);
  const temPortalUrl = oportunidades.some((o) => o.portalSourceUrl && o.portalSourceUrl.length > 0);
  const totalComEdital = oportunidades.filter((o) => o.editalAvailable !== false).length;
  const editalDisponivelPct = oportunidades.length > 0 ? totalComEdital / oportunidades.length : 0;

  const transparenciaScore = Math.round(
    (temPortalProprio ? 35 : 10) +
    (temPortalUrl ? 30 : 10) +
    editalDisponivelPct * 35,
  );

  // --- Saúde Financeira (0-100) ---
  const empenhosEmitidos = (empenhos as any[]).filter((e: any) => e.status === "EMITIDO" || e.status === "PAGO").length;
  const empenhosPagos = (empenhos as any[]).filter((e: any) => e.status === "PAGO").length;
  const indicePontualidade = empenhosEmitidos > 0 ? Math.round((empenhosPagos / empenhosEmitidos) * 100) : null;
  const valorTotalEmpenhos = (empenhos as any[]).reduce((sum: number, e: any) => sum + (e.valueCents ?? 0), 0) / 100;

  const saudeFinanceiraScore = Math.round(
    (indicePontualidade !== null ? indicePontualidade * 0.5 : 25) +
    (empenhosEmitidos > 10 ? 25 : empenhosEmitidos > 0 ? 15 : 10) +
    (valorTotalEmpenhos > 100000 ? 25 : valorTotalEmpenhos > 10000 ? 18 : 10),
  );

  // --- Segurança Jurídica (0-100) ---
  const certidoesValidas = certidoes.filter(
    (c) => c.status === "REGULAR" || (c.validade && new Date(c.validade) > new Date()),
  ).length;
  const totalCertidoes = certidoes.length;
  const certidoesScore = totalCertidoes > 0 ? Math.round((certidoesValidas / totalCertidoes) * 100) : null;

  const analisesConcluidas = analyses.filter((a) => a.status === "COMPLETED").length;
  const analisesAltoRisco = analyses.filter((a) => a.overallRisk === "HIGH").length;
  const analisesScore =
    analyses.length > 0
      ? Math.round(50 + (analisesConcluidas / analyses.length) * 30 - (analisesAltoRisco / Math.max(analyses.length, 1)) * 25)
      : null;

  const segurancaJuridicaScore = Math.round(
    (certidoesScore !== null ? certidoesScore * 0.4 : 25) +
    (analisesScore !== null ? analisesScore * 0.35 : 25) +
    25, // base
  );

  // --- Reputação (0-100) ---
  const temHomologacoes = historicalPrices.length > 0;
  const fornecedoresUnicos = new Set(historicalPrices.map((h) => h.supplierName).filter(Boolean)).size;
  const homologacoesComFornecedor = historicalPrices.filter((h) => h.supplierCnpj).length;
  const winRate = historicalPrices.length > 0
    ? Math.round((homologacoesComFornecedor / historicalPrices.length) * 100)
    : null;

  const reputacaoScore = Math.round(
    (temHomologacoes ? Math.min(100, 40 + fornecedoresUnicos * 2) : 30) +
    (winRate !== null ? winRate * 0.3 : 25) +
    25,
  );

  // --- Volume Score (0-100) ---
  const volumeScore = Math.min(100, Math.round(volumeLicitacoes12m * 1.2 + Math.log10(Math.max(valorLicitado12m, 1)) * 8));

  // --- Score geral composto (média ponderada) ---
  const scoreGeral = Math.round(
    saudeFinanceiraScore * 0.25 +
    transparenciaScore * 0.20 +
    segurancaJuridicaScore * 0.20 +
    reputacaoScore * 0.20 +
    volumeScore * 0.15,
  );

  // Upsert no banco
  const profile = await prisma.agencyProfile.upsert({
    where: { cnpj },
    create: {
      cnpj,
      nome,
      nomeNormalizado,
      uf,
      municipio,
      saudeFinanceiraScore,
      indicePontualidade,
      volumeContratos12m: empenhosEmitidos,
      valorTotalContratos12m: valorTotalEmpenhos,
      transparenciaScore,
      portalProprio: temPortalProprio,
      dadosAbertos: temPortalUrl,
      atualizacaoPortal: editalDisponivelPct > 0.8 ? "diaria" : editalDisponivelPct > 0.4 ? "semanal" : "mensal",
      segurancaJuridicaScore,
      litigiosidadeIndice: null,
      tcuAcordaos12m: null,
      impugnacoesFrequentes: analisesAltoRisco > 3,
      reputacaoScore,
      reclamacoesFornecedor: null,
      winRateMedio: winRate,
      volumeLicitacoes12m,
      valorLicitado12m,
      modalidadePrincipal,
      scoreGeral,
      fontesDados: {
        oportunidades: volumeLicitacoes12m,
        historicalPrices: historicalPrices.length,
        certidoes: totalCertidoes,
        empenhos: empenhosEmitidos,
        analyses: analyses.length,
        fonte: "dados_internos_enriquecidos",
        atualizadoEm: new Date().toISOString(),
      },
    },
    update: {
      nome,
      nomeNormalizado,
      uf,
      municipio,
      saudeFinanceiraScore,
      indicePontualidade,
      volumeContratos12m: empenhosEmitidos,
      valorTotalContratos12m: valorTotalEmpenhos,
      transparenciaScore,
      portalProprio: temPortalProprio,
      dadosAbertos: temPortalUrl,
      atualizacaoPortal: editalDisponivelPct > 0.8 ? "diaria" : editalDisponivelPct > 0.4 ? "semanal" : "mensal",
      segurancaJuridicaScore,
      litigiosidadeIndice: null,
      tcuAcordaos12m: null,
      impugnacoesFrequentes: analisesAltoRisco > 3,
      reputacaoScore,
      reclamacoesFornecedor: null,
      winRateMedio: winRate,
      volumeLicitacoes12m,
      valorLicitado12m,
      modalidadePrincipal,
      scoreGeral,
      fontesDados: {
        oportunidades: volumeLicitacoes12m,
        historicalPrices: historicalPrices.length,
        certidoes: totalCertidoes,
        empenhos: empenhosEmitidos,
        analyses: analyses.length,
        fonte: "dados_internos_enriquecidos",
        atualizadoEm: new Date().toISOString(),
      },
      ultimaAtualizacao: new Date(),
    },
  });

  return profile;
}
