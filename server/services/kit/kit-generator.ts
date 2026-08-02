/**
 * Kit Generator - Core
 * Gera kit de participação com validação de documentos
 */

import crypto from "crypto";
import AdmZip from "adm-zip";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  KitGenerationRequest,
  KitGenerationResult,
  ChecklistItem,
  KitManifest,
  DOCUMENTOS_POR_MODALIDADE,
} from "./kit-types";
import { trackKitGenerated } from "@/lib/analytics";

/**
 * Gera ID único para o kit
 */
function generateKitId(): string {
  return `kit_${crypto.randomUUID().replace(/-/g, "").slice(0, 16)}`;
}

/**
 * Gera nome do arquivo para download
 */
function generateFileName(numeroOportunidade: string): string {
  const data = new Date().toISOString().split("T")[0];
  const sanitized = numeroOportunidade.replace(/[^a-zA-Z0-9]/g, "_");
  return `Participacao_${sanitized}_${data}.zip`;
}

/**
 * Calcula checksum SHA256
 */
function calculateChecksum(data: Buffer): string {
  return crypto.createHash("sha256").update(data).digest("hex");
}

/**
 * Gera assinatura HMAC do manifesto
 */
function signManifest(manifest: KitManifest, secret: string): string {
  const payload = JSON.stringify(manifest, null, 2);
  return crypto.createHmac("sha256", secret).update(payload).digest("hex");
}

/**
 * Monta checklist de documentos obrigatórios
 */
async function buildChecklist(
  empresaId: string,
  modalidade: string
): Promise<ChecklistItem[]> {
  // Buscar documentos obrigatórios da modalidade
  const docsObrigatorios = DOCUMENTOS_POR_MODALIDADE[modalidade] ||
    DOCUMENTOS_POR_MODALIDADE.pregao;

  // Buscar acervo de documentos da empresa
  const acervo = await prisma.companyQualificationDocument.findMany({
    where: {
      user: { businessProfile: { cnpj: empresaId } },
      validationStatus: "APROVADO",
    },
    include: {
      user: {
        include: { businessProfile: true },
      },
    },
  });

  const agora = new Date();

  return docsObrigatorios.map((tipo) => {
    // Procurar documento do tipo no acervo
    const encontrado = acervo.find((doc) => doc.category === tipo);

    const diasParaVencer = encontrado?.expiryDate
      ? Math.ceil(
          (encontrado.expiryDate.getTime() - agora.getTime()) /
            (24 * 60 * 60 * 1000)
        )
      : null;

    const avisos: string[] = [];
    let status: ChecklistItem["status"];

    if (!encontrado) {
      status = "pendente";
      avisos.push(`Documento ${tipo} não encontrado no acervo`);
    } else if (diasParaVencer !== null && diasParaVencer < 0) {
      status = "vencido";
      avisos.push(
        `⚠️ Documento vencido em ${encontrado.expiryDate?.toLocaleDateString()}`
      );
    } else if (diasParaVencer !== null && diasParaVencer < 30) {
      status = "pronto";
      avisos.push(`⚠️ Vencimento em ${diasParaVencer} dias`);
    } else {
      status = "pronto";
    }

    return {
      tipo,
      status,
      documento: encontrado
        ? {
            id: encontrado.id,
            nome: encontrado.originalName,
            vencidoEm: encontrado.expiryDate || new Date(),
            diasParaVencer: diasParaVencer || 0,
          }
        : undefined,
      avisos,
    };
  });
}

/**
 * Gera kit de participação
 */
export async function generateParticipationKit(
  req: KitGenerationRequest
): Promise<KitGenerationResult> {
  const startTime = Date.now();
  const { oportunidadeId, usuarioId } = req;

  try {
    // 1. Carregar dados básicos
    const [usuario, oportunidade] = await Promise.all([
      prisma.user.findUnique({
        where: { id: usuarioId },
        include: { businessProfile: true },
      }),
      prisma.radarOpportunityIndex.findUnique({
        where: { numeroControlePncp: oportunidadeId },
      }),
    ]);

    if (!usuario) {
      return { sucesso: false, erro: "Usuário não encontrado" };
    }

    if (!oportunidade) {
      return { sucesso: false, erro: "Oportunidade não encontrada" };
    }

    const empresaId = usuario.businessProfile?.cnpj || "";
    const empresaNome = usuario.businessProfile?.companyName || usuario.companyName || "Empresa";
    const modalidade = (oportunidade.modalidadeNormalized || "pregao").toLowerCase();

    // 2. Montar checklist de documentos
    const checklist = await buildChecklist(empresaId, modalidade);

    // 3. Verificar documentos vencidos (bloqueia geração)
    const documentosVencidos = checklist.filter((c) => c.status === "vencido");
    if (documentosVencidos.length > 0) {
      return {
        sucesso: false,
        checklist,
        avisos: [
          "⛔ Documentos vencidos detectados. Não é seguro enviar.",
          `Vencidos: ${documentosVencidos.map((c) => c.tipo).join(", ")}`,
        ],
        erro: "Documentos vencidos",
      };
    }

    // 4. Buscar proposta mais recente
    const proposta = await prisma.proposal.findFirst({
      where: {
        userId: usuarioId,
        opportunityId: oportunidade.id,
        status: { in: ["GENERATED", "SENT"] },
      },
      orderBy: { createdAt: "desc" },
    });

    if (!proposta) {
      return {
        sucesso: false,
        checklist,
        avisos: ["Nenhuma proposta encontrada para esta oportunidade"],
        erro: "Proposta ausente",
      };
    }

    // 5. Construir ZIP
    const zip = new AdmZip();

    // Proposta (assumindo que já tem PDF gerado)
    if (proposta.pdfUrl) {
      // TODO: Baixar PDF do storage e adicionar
      // Por enquanto, adiciona placeholder
      zip.addFile(
        "01_PROPOSTA.pdf",
        Buffer.from("Proposta - ver link: " + proposta.pdfUrl)
      );
    }

    // Documentos prontos
    for (const item of checklist.filter((c) => c.status === "pronto" && c.documento)) {
      // TODO: Baixar documento do storage
      zip.addFile(
        `02_DOCS/${item.tipo}_${item.documento!.nome}`,
        Buffer.from(`Documento: ${item.tipo}`)
      );
    }

    // Manifesto JSON
    const kitId = generateKitId();
    const manifesto: KitManifest = {
      kitId,
      geradoEm: new Date().toISOString(),
      geradoPor: {
        usuarioId: usuario.id,
        nome: usuario.name,
        email: usuario.email,
      },
      empresa: {
        id: empresaId,
        nome: empresaNome,
      },
      oportunidade: {
        id: oportunidade.numeroControlePncp,
        numero: oportunidade.procurementNumber || oportunidade.numeroControlePncp,
        titulo: oportunidade.pncpVisibleTitle || oportunidade.objetoCompra || "",
        orgao: oportunidade.agency || "",
        dataEncerramento: oportunidade.dataEncerramentoProposta?.toISOString() || "",
        linkOficial: `https://licitacheck.com.br/radar/${oportunidade.numeroControlePncp}`,
      },
      proposta: {
        id: proposta.id,
        versao: proposta.variantName ? 2 : 1,
        finalizada: proposta.status === "SENT",
        atualizadaEm: proposta.updatedAt.toISOString(),
      },
      documentos: checklist,
      checksums: {
        proposta: "",
        manifesto: "",
      },
      assinatura: "",
      versaoKit: "1.0.0",
    };

    // Calcular checksums
    const manifestJson = JSON.stringify(manifesto, null, 2);
    manifesto.checksums.manifesto = calculateChecksum(Buffer.from(manifestJson));
    manifesto.assinatura = signManifest(manifesto, empresaId); // TODO: usar segredo da empresa

    // Adicionar manifesto corrigido
    zip.addFile("00_KIT_MANIFEST.json", Buffer.from(JSON.stringify(manifesto, null, 2)));

    // 6. Gerar buffer final
    const kitBuffer = zip.toBuffer();

    // 7. Salvar histórico no banco
    await prisma.kitHistory.create({
      data: {
        kitId,
        oportunidadeId: oportunidade.numeroControlePncp,
        usuarioId: usuario.id,
        empresaId,
        checklist: checklist as any,
        proposta: {
          id: proposta.id,
          versao: manifesto.proposta.versao,
        } as any,
        fileSize: kitBuffer.byteLength,
        fileSHA256: calculateChecksum(kitBuffer),
        manifest: manifesto as any,
      },
    });

    // 8. Log de auditoria (via KitHistory criado acima)
    logger.info("Kit gerado com sucesso", {
      kitId,
      oportunidadeId,
      usuarioId,
      documentos: checklist.length,
    });

    return {
      sucesso: true,
      kitId,
      fileName: generateFileName(oportunidade.numeroControlePncp),
      buffer: kitBuffer,
      checklist,
      avisos: checklist.filter((c) => c.avisos.length > 0).flatMap((c) => c.avisos),
    };
  } catch (error) {
    logger.error("Erro ao gerar kit", { error, oportunidadeId, usuarioId });
    return {
      sucesso: false,
      erro: error instanceof Error ? error.message : "Erro desconhecido",
    };
  }
}

/**
 * Busca histórico de kits gerados
 */
export async function getKitHistory(
  usuarioId: string,
  oportunidadeId?: string
): Promise<any[]> {
  const where: any = { usuarioId };
  if (oportunidadeId) {
    where.oportunidadeId = oportunidadeId;
  }

  return prisma.kitHistory.findMany({
    where,
    orderBy: { geradoEm: "desc" },
    take: 10,
  });
}