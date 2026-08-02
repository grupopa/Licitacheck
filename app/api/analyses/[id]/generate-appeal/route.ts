/**
 * POST /api/analyses/[id]/generate-appeal
 *
 * Gera análise de recurso administrativo para uma análise de concorrente (COMPETITOR_REVIEW).
 *
 * Fluxo:
 * 1. Valida que é COMPETITOR_REVIEW e que o usuário tem plano adequado
 * 2. Busca documentos do bucket EDITAL e QUALIFICACAO no storage
 * 3. Envia para o serviço de análise
 * 4. Salva resultado em OpportunityAssessment.impugnationPoints
 * 5. Notifica o usuário
 */

import { revalidatePath } from "next/cache";
import { NextResponse } from "next/server";

import { requireCurrentUserForApi } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { handleApiRouteError } from "@/server/http/api-response";
import { AppError } from "@/server/errors/app-error";
import { fileStorage } from "@/server/services/storage/file-storage";
import { createUserNotification } from "@/server/services/notifications/user-notification-service";
import {
  assertAiCapabilityEnabled,
  recordAiAccessAudit,
  resolveAiAuditErrorCode,
  resolveAiAuditStatusFromError,
} from "@/server/services/ai/ai-access-governance-service";
import { assertAiWriteAllowed, resolveRequestIpAddress } from "@/server/infra/security/ai-throttle";
import { analyzeRecurso, isEnabled as aiLabEnabled, resolveAiLabApiKey } from "@/server/infra/clients/ai-lab";
import { aiLabConfig } from "@/server/infra/clients/ai-lab/config";
import { logger } from "@/server/infra/logging/logger";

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
    // serviço de análise precisa receber edital/TR separado dos documentos do concorrente.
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

    // Lê os buffers dos arquivos do storage em paralelo para evitar I/O serial.
    const editalDocuments = (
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
    );

    // O serviço de análise exige que os documentos do concorrente cheguem como ZIP.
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

    if (!aiLabEnabled() || !aiLabConfig.recursoEnabled()) {
      throw new AppError({
        message: "Análise de recurso não disponível. Verifique se o serviço está habilitado.",
        code: "NOT_IMPLEMENTED",
        statusCode: 501,
        exposeMessage: true,
      });
    }

    const apiKey = await resolveAiLabApiKey({ serverApiKey: aiLabConfig.apiKey() });
    if (!apiKey) {
      throw new AppError({
        message: "Chave de API do AI Lab não configurada.",
        code: "CONFIGURATION_ERROR",
        statusCode: 500,
        exposeMessage: false,
      });
    }

    const recursoLogger = logger.child({ route: routeId, analysisId: id });
    recursoLogger.info("Iniciando análise de recurso via AI Lab.", {
      editalDocCount: editalDocuments.length,
      concorrenteDocCount: concorrenteDocs.length,
    });

    const result = await analyzeRecurso(
      {
        editalDocuments,
        concorrenteZipBuffer: concorrenteBuffer,
        concorrenteZipFilename: concorrenteFilename,
        analysisId: id,
        dadosEmpresa: {
          razaoSocial: businessProfile?.companyName ?? undefined,
          cnpj: businessProfile?.cnpj ?? undefined,
        },
      },
      apiKey,
    );

    if (!result) {
      throw new AppError({
        message: "Falha ao processar análise de recurso no AI Lab.",
        code: "AI_LAB_FAILED",
        statusCode: 502,
        exposeMessage: true,
      });
    }

    // Persiste o resultado no impugnationPoints da OpportunityAssessment
    const impugnationData = {
      decision: result.decision,
      confidence: result.confidence,
      resumo: result.resumo,
      irregularidades: result.irregularidades,
      fundamentosJuridicos: result.fundamentosJuridicos,
      recomendacoes: result.recomendacoes,
      minutaRecurso: result.minutaRecurso,
      prazoRecurso: result.prazoRecurso,
      checklistHabilitacao: result.checklistHabilitacao,
      validadeCertidoes: result.validadeCertidoes,
      conformidadeProposta: result.conformidadeProposta,
      generatedAt: new Date().toISOString(),
    };

    await prisma.opportunityAssessment.updateMany({
      where: { analysisId: id },
      data: {
        impugnationPoints: impugnationData,
        executiveStatus: mapAppealExecutiveStatus(result.decision),
      },
    });

    revalidatePath(`/analyses/${id}`);

    await createUserNotification({
      userId: user.id,
      type: "SYSTEM",
      title: "Análise de recurso concluída",
      message: `Resultado: ${buildAppealDecisionLabel(result.decision)} — ${result.resumo || "Análise processada."}`,
      metadata: { analysisId: id },
    }).catch(() => undefined);

    recursoLogger.info("Análise de recurso concluída com sucesso.", {
      decision: result.decision,
      confidence: result.confidence,
    });

    return NextResponse.json({
      success: true,
      analysisId: id,
      recurso: {
        decision: result.decision,
        decisionLabel: buildAppealDecisionLabel(result.decision),
        confidence: result.confidence,
        resumo: result.resumo,
        irregularidades: result.irregularidades,
        fundamentosJuridicos: result.fundamentosJuridicos,
        recomendacoes: result.recomendacoes,
        minutaRecurso: result.minutaRecurso,
        prazoRecurso: result.prazoRecurso,
        checklistHabilitacao: result.checklistHabilitacao,
      },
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
