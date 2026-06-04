/**
 * POST /api/analyses/[id]/generate-appeal
 *
 * Gera análise de recurso administrativo para uma análise de concorrente (COMPETITOR_REVIEW).
 *
 * Fluxo:
 * 1. Valida que é COMPETITOR_REVIEW e que o usuário tem plano adequado
 * 2. Busca documentos do bucket EDITAL e QUALIFICACAO no storage
 * 3. Envia para o AI Lab via ai-lab-client
 * 4. Salva resultado em OpportunityAssessment.impugnationPoints
 * 5. Notifica o usuário
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { AppError } from "@/server/errors/app-error";
import { serverEnv } from "@/server/config/env";
import {
  analyzeRecursoWithAiLab,
  getOrProvisionAiLabKey,
  type AiLabDocumentUpload,
} from "@/server/services/ai/ai-lab-client";
import { fileStorage } from "@/server/services/storage/file-storage";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import {
  assertAiCapabilityEnabled,
  recordAiAccessAudit,
  resolveAiAuditErrorCode,
  resolveAiAuditStatusFromError,
} from "@/server/services/ai/ai-access-governance-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/security/ai-throttle";

type Params = {
  params: Promise<{ id: string }>;
};

function isZipFile(filename: string) {
  return filename.trim().toLowerCase().endsWith(".zip");
}

function buildAppealDecisionLabel(decision: string) {
  if (decision === "RECURSO_VIAVEL") return "Recurso viável";
  if (decision === "RECURSO_IMPROVAVEL") return "Recurso improvável";
  return "Consultar advogado";
}

function mapAppealExecutiveStatus(decision: string) {
  return decision === "RECURSO_VIAVEL" ? "PRIORIZAR" : "ENTRAR_COM_CAUTELA";
}

function mapAppealIrregularitySeverity(decision: string) {
  if (decision === "RECURSO_VIAVEL") return "HIGH";
  if (decision === "CONSULTAR_ADVOGADO") return "MEDIUM";
  return "LOW";
}

export async function POST(request: Request, { params }: Params) {
  const { id } = await params;
  const routeId = "POST /api/analyses/[id]/generate-appeal";
  let auditUserContext: { userId: string; planKey: string } | null = null;

  try {
    const user = await requireCurrentUserForApi(request);
    auditUserContext = { userId: user.id, planKey: user.subscription.plan.key };

    if (!serverEnv.AI_LAB_ENABLED) {
      throw new AppError({
        message: "Análise de recurso via AI Lab não está habilitada.",
        code: "AI_REPORT_UNAVAILABLE",
        statusCode: 503,
        exposeMessage: true,
      });
    }

    await assertAiWriteAllowed({
      userId: user.id,
      ipAddress: resolveRequestIpAddress(request),
    });

    await assertAiCapabilityEnabled({
      user,
      capability: "REPORT",
      route: routeId,
      analysisId: id,
    });

    // Carrega a análise com documentos
    const analysis = await prisma.analysis.findFirst({
      where: { id, userId: user.id },
      select: {
        id: true,
        kind: true,
        caseName: true,
        competitorCnpj: true,
        uploadedDocuments: {
          select: {
            id: true,
            originalName: true,
            storagePath: true,
            mimeType: true,
            bucket: true,
            category: true,
            extractionStatus: true,
            uploadedAt: true,
          },
          orderBy: { uploadedAt: "desc" },
        },
      },
    });

    if (!analysis) {
      throw new AppError({
        message: "Análise não encontrada.",
        code: "NOT_FOUND",
        statusCode: 404,
        exposeMessage: true,
      });
    }

    if (analysis.kind !== "COMPETITOR_REVIEW") {
      throw new AppError({
        message: "Análise de recurso só está disponível para análises de concorrente.",
        code: "INVALID_OPERATION",
        statusCode: 400,
        exposeMessage: true,
      });
    }

    const storedDocuments = analysis.uploadedDocuments.filter((document) => Boolean(document.storagePath));

    // Busca documentos oficiais da licitação. Para recurso administrativo, o
    // AI Lab precisa receber edital/TR separado dos documentos do concorrente.
    const editalDocsByRole = storedDocuments.filter(
      (document) =>
        document.bucket === "EDITAL" ||
        document.bucket === "TERMO_REFERENCIA" ||
        document.category === "EDITAL" ||
        document.category === "TERMO_REFERENCIA"
    );
    const editalSourceDocs = editalDocsByRole.sort(
      (left, right) => left.uploadedAt.getTime() - right.uploadedAt.getTime()
    );

    // Busca documentos do concorrente (bucket QUALIFICACAO ou PROPOSTA_CATALOGO)
    const concorrenteDocs = analysis.uploadedDocuments.filter(
      (d: { bucket: string; storagePath: string | null }) =>
        (d.bucket === "QUALIFICACAO" || d.bucket === "PROPOSTA_CATALOGO") && Boolean(d.storagePath)
    );

    if (editalSourceDocs.length === 0) {
      throw new AppError({
        message: "Nenhum documento oficial encontrado. Faça upload ou reimporte os arquivos da licitação.",
        code: "AI_REPORT_SOURCE_REQUIRED",
        statusCode: 422,
        exposeMessage: true,
      });
    }

    if (concorrenteDocs.length === 0) {
      throw new AppError({
        message: "Nenhum documento do concorrente encontrado. Faça upload dos documentos de habilitação no bucket 'Qualificação'.",
        code: "AI_REPORT_SOURCE_REQUIRED",
        statusCode: 422,
        exposeMessage: true,
      });
    }

    // Busca ou provisiona a API key do AI Lab para este usuário
    const userRecord = await prisma.user.findUnique({
      where: { id: user.id },
      select: { aiLabApiKey: true, name: true, email: true },
    });

    const aiLabKey = await getOrProvisionAiLabKey({
      userId: user.id,
      userName: userRecord?.name ?? user.name,
      userEmail: userRecord?.email ?? user.email,
      plan: user.subscription.plan.key,
      currentKey: userRecord?.aiLabApiKey ?? null,
    });

    if (!aiLabKey) {
      throw new AppError({
        message: "Não foi possível autenticar com o serviço de análise. Tente novamente em instantes.",
        code: "AI_REPORT_UNAVAILABLE",
        statusCode: 503,
        exposeMessage: true,
      });
    }

    // Lê os buffers dos arquivos do storage em paralelo para evitar I/O serial.
    const editalDocuments: AiLabDocumentUpload[] = (
      await Promise.all(
        editalSourceDocs
          .filter((doc) => Boolean(doc.storagePath))
          .map(async (doc) => ({
            buffer: await fileStorage.read(doc.storagePath!),
            filename: doc.originalName,
            mimeType: doc.mimeType,
            documentId: doc.id,
            bucket: doc.bucket,
            category: doc.category,
          }))
      )
    ).map((entry) => ({
      ...entry,
      // Mantém a tipagem estrita exigida pelo AiLabDocumentUpload.
    })) as AiLabDocumentUpload[];

    // O AI Lab exige que os documentos do concorrente cheguem como ZIP.
    // Se o usuário enviou um ZIP único, preservamos; se enviou PDFs/DOCXs
    // separados, compactamos tudo antes de chamar o serviço.
    let concorrenteBuffer: Buffer;
    let concorrenteFilename: string;

    if (concorrenteDocs.length === 1 && isZipFile(concorrenteDocs[0].originalName)) {
      concorrenteBuffer = await fileStorage.read(concorrenteDocs[0].storagePath!);
      concorrenteFilename = concorrenteDocs[0].originalName;
    } else {
      // Múltiplos arquivos — lê em paralelo e cria ZIP em memória.
      const { default: AdmZip } = await import("adm-zip");
      const zip = new AdmZip();
      const concorrenteBuffers = await Promise.all(
        concorrenteDocs.map(async (doc) => ({
          originalName: doc.originalName,
          buffer: await fileStorage.read(doc.storagePath!)
        }))
      );
      for (const entry of concorrenteBuffers) {
        zip.addFile(entry.originalName, entry.buffer);
      }
      concorrenteBuffer = zip.toBuffer();
      concorrenteFilename = `documentos-concorrente-${analysis.competitorCnpj ?? "cnpj"}.zip`;
    }

    // Dados da empresa do usuário para preencher a minuta
    const businessProfile = await prisma.userBusinessProfile.findUnique({
      where: { userId: user.id },
      select: { companyName: true, cnpj: true },
    });

    // Chama o AI Lab
    const resultado = await analyzeRecursoWithAiLab({
      apiKey: aiLabKey,
      editalDocuments,
      concorrenteZipBuffer: concorrenteBuffer,
      concorrenteZipFilename: concorrenteFilename,
      analysisId: id,
      dadosEmpresa: businessProfile
        ? {
            razaoSocial: businessProfile.companyName ?? "",
            cnpj: businessProfile.cnpj ?? "",
          }
        : undefined,
    });

    if (!resultado) {
      throw new AppError({
        message: "O serviço de análise de recurso está temporariamente indisponível. Tente novamente em instantes.",
        code: "AI_REPORT_UNAVAILABLE",
        statusCode: 503,
        exposeMessage: true,
      });
    }

    const irregularidades = Array.isArray(resultado.irregularidades)
      ? resultado.irregularidades.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [];
    const fundamentosJuridicos = Array.isArray(resultado.fundamentosJuridicos)
      ? resultado.fundamentosJuridicos.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [];
    const recomendacoes = Array.isArray(resultado.recomendacoes)
      ? resultado.recomendacoes.filter((item): item is string => typeof item === "string" && item.trim().length > 0)
      : [];

    // Salva resultado no OpportunityAssessment
    const impugnationPoints = irregularidades.map((irregularidade) => ({
      title: "Irregularidade identificada",
      description: irregularidade,
      severity: mapAppealIrregularitySeverity(resultado.decision),
      suggestedAction:
        resultado.decision === "RECURSO_VIAVEL"
          ? "Validar evidências e revisar minuta antes do protocolo."
          : "Revisar com especialista antes de qualquer medida.",
      legalBasis: fundamentosJuridicos[0] ?? null,
      evidence: irregularidade,
      eixo: "AI_LAB_RECURSO",
    }));

    const existingAssessment = await prisma.opportunityAssessment.findUnique({
      where: { analysisId: id },
      select: { id: true },
    });

    if (existingAssessment) {
      await prisma.opportunityAssessment.update({
        where: { analysisId: id },
        data: {
          impugnationPoints: impugnationPoints as never,
          strategyActions: [resultado.minutaRecurso ? "MINUTA_GERADA" : "SEM_MINUTA"] as never,
          executiveStatus: mapAppealExecutiveStatus(resultado.decision),
        },
      });
    } else {
      await prisma.opportunityAssessment.create({
        data: {
          analysisId: id,
          executiveStatus: mapAppealExecutiveStatus(resultado.decision),
          impugnationPoints: impugnationPoints as never,
          strategyActions: [resultado.minutaRecurso ? "MINUTA_GERADA" : "SEM_MINUTA"] as never,
        },
      });
    }

    // Salva a minuta no relatório
    const existingReport = await prisma.generatedReport.findFirst({
      where: { analysisId: id },
      orderBy: { createdAt: "desc" },
      select: { id: true, contentSnapshot: true },
    });

    const appealData = {
      decision: resultado.decision,
      confidence: resultado.confidence,
      resumo: resultado.resumo,
      minutaRecurso: resultado.minutaRecurso,
      prazoRecurso: resultado.prazoRecurso,
      irregularidades,
      fundamentosJuridicos,
      recomendacoes,
      checklistHabilitacao: Array.isArray(resultado.checklistHabilitacao) ? resultado.checklistHabilitacao : [],
      validadeCertidoes: Array.isArray(resultado.validadeCertidoes) ? resultado.validadeCertidoes : [],
      conformidadeProposta: Array.isArray(resultado.conformidadeProposta) ? resultado.conformidadeProposta : [],
      dadosEdital: resultado.dadosEdital,
      generatedAt: new Date().toISOString(),
    };

    if (existingReport) {
      const currentSnapshot = (existingReport.contentSnapshot as Record<string, unknown>) ?? {};
      await prisma.generatedReport.update({
        where: { id: existingReport.id },
        data: {
          contentSnapshot: { ...currentSnapshot, appealAnalysis: appealData } as never,
          status: "READY",
        },
      });
    } else {
      await prisma.generatedReport.create({
        data: {
          analysisId: id,
          title: "Análise de Recurso Administrativo",
          contentSnapshot: { appealAnalysis: appealData } as never,
          status: "READY",
          generatedAt: new Date(),
        },
      });
    }

    await createUserNotification({
      userId: user.id,
      type: "REPORT_READY",
      title: "Análise de recurso gerada",
      message: `${buildAppealDecisionLabel(resultado.decision)} para ${analysis.caseName}. ${irregularidades.length} irregularidade(s) encontrada(s).`,
      linkUrl: `/analyses/${id}`,
    });

    revalidatePath(`/analyses/${id}`);
    revalidatePath(`/analyses/${id}/report`);

    await recordAiAccessAudit({
      userId: user.id,
      planKey: user.subscription.plan.key,
      capability: "REPORT",
      route: routeId,
      status: "success",
      analysisId: id,
      details: {
        irregularidades: irregularidades.length,
        decision: resultado.decision,
      },
    });

    return NextResponse.json({
      ok: true,
      decision: resultado.decision,
      decisionLabel: buildAppealDecisionLabel(resultado.decision),
      irregularidades: irregularidades.length,
      hasMinuta: Boolean(resultado.minutaRecurso),
    });
  } catch (error) {
    if (auditUserContext) {
      await recordAiAccessAudit({
        userId: auditUserContext.userId,
        planKey: auditUserContext.planKey,
        capability: "REPORT",
        route: routeId,
        status: resolveAiAuditStatusFromError(error),
        analysisId: id,
        details: { errorCode: resolveAiAuditErrorCode(error) },
      }).catch(() => undefined);
    }

    return handleApiRouteError({
      error,
      route: routeId,
      fallbackMessage: "Falha ao gerar análise de recurso.",
      context: { analysisId: id },
    });
  }
}
