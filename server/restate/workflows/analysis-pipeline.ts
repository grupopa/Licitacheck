import * as restate from "@restatedev/restate-sdk";
import { mkdir, writeFile, readFile, rm } from "node:fs/promises";
import path from "node:path";
import os from "node:os";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { serverEnv } from "@/server/config/env";

const pipelineLogger = logger.child({ scope: "restate-analysis-pipeline" });

const PNCP_ATTACHMENTS_URL = "https://pncp.gov.br/api/consulta/v1/orgaos";
const ATTACHMENT_TIMEOUT_MS = 20_000;
const AI_ANALYSIS_TIMEOUT_MS = 120_000;

interface AnalysisPipelineInput {
  analysisId: string;
  numeroControlePncp: string;
  userId: string;
}

interface PncpAttachment {
  sequencial: number;
  nome: string;
  url: string;
  tipoDocumento?: string;
  tamanho?: number;
}

interface DownloadedFileRef {
  nome: string;
  sequencial: number;
  filePath: string;
  fileSize: number;
  tipoDocumento?: string;
}

async function fetchPncpAttachmentList(
  cnpj: string,
  ano: number,
  sequencial: number
): Promise<PncpAttachment[]> {
  const url = `${PNCP_ATTACHMENTS_URL}/${cnpj}/compras/${ano}/${sequencial}/arquivos`;

  const response = await fetch(url, {
    headers: { Accept: "application/json" },
    signal: AbortSignal.timeout(ATTACHMENT_TIMEOUT_MS),
  });

  if (!response.ok) {
    throw new Error(`PNCP attachments HTTP ${response.status}: ${response.statusText}`);
  }

  return response.json() as Promise<PncpAttachment[]>;
}

async function downloadAttachment(url: string): Promise<Buffer> {
  const response = await fetch(url, {
    signal: AbortSignal.timeout(30_000),
  });

  if (!response.ok) {
    throw new Error(`Attachment download HTTP ${response.status}`);
  }

  const arrayBuffer = await response.arrayBuffer();
  return Buffer.from(arrayBuffer);
}

export const analysisPipelineService = restate.service({
  name: "AnalysisPipelineWorkflow",
  handlers: {
    startAnalysis: async (ctx: restate.Context, input: AnalysisPipelineInput) => {
      const { analysisId, numeroControlePncp, userId } = input;

      pipelineLogger.info("Starting analysis pipeline", {
        analysisId,
        numeroControlePncp,
        userId,
      });

      // Step 1: Download documents to temporary storage (only refs go through journal)
      const downloadResult = await ctx.run("downloadDocuments", async () => {
        // Parse CNPJ, ano, sequencial from numeroControlePncp
        // Format: {cnpj}-{ano}-{sequencial}
        const parts = numeroControlePncp.split("-");
        if (parts.length < 3) {
          throw new restate.TerminalError(
            `Invalid numeroControlePncp format: ${numeroControlePncp}`
          );
        }

        const cnpj = parts[0]!;
        const ano = parseInt(parts[1]!, 10);
        const sequencial = parseInt(parts[2]!, 10);

        if (!cnpj || isNaN(ano) || isNaN(sequencial)) {
          throw new restate.TerminalError(
            `Cannot parse PNCP identifier: ${numeroControlePncp}`
          );
        }

        const attachments = await fetchPncpAttachmentList(cnpj, ano, sequencial);

        if (!attachments.length) {
          return { files: [] as DownloadedFileRef[], tempDir: "" };
        }

        // Create temp directory for this analysis
        const tempDir = path.join(os.tmpdir(), `restate-analysis-${analysisId}`);
        await mkdir(tempDir, { recursive: true });

        const files: DownloadedFileRef[] = [];

        for (const att of attachments) {
          try {
            const buffer = await downloadAttachment(att.url);
            const filePath = path.join(tempDir, `${att.sequencial}-${att.nome}`);
            await writeFile(filePath, buffer);

            files.push({
              nome: att.nome,
              sequencial: att.sequencial,
              filePath,
              fileSize: buffer.length,
              tipoDocumento: att.tipoDocumento,
            });
          } catch (error) {
            pipelineLogger.warn("Failed to download attachment", {
              nome: att.nome,
              error: error instanceof Error ? error.message : "unknown",
            });
          }
        }

        return { files, tempDir };
      }, {
        maxRetryAttempts: 3,
        initialRetryInterval: 2000,
        maxRetryInterval: 15_000,
        retryIntervalFactor: 2,
      });

      if (!downloadResult.files.length) {
        await ctx.run("markNoDocuments", async () => {
          await prisma.analysis.update({
            where: { id: analysisId },
            data: {
              status: "OPEN",
              notes: "Nenhum documento encontrado para análise automática.",
            },
          });
        });

        return { success: false, reason: "no-documents" };
      }

      // Step 2: Extract text from PDFs (reads from disk, not journal)
      const extractedTexts = await ctx.run("extractText", async () => {
        const { getDocument } = await import("pdfjs-dist/legacy/build/pdf.mjs");

        const results: Array<{
          nome: string;
          text: string | null;
          needsOcr: boolean;
          fileSize: number;
        }> = [];

        for (const fileRef of downloadResult.files) {
          try {
            const buffer = await readFile(fileRef.filePath);
            const uint8Array = new Uint8Array(buffer);

            const pdfDoc = await getDocument({ data: uint8Array }).promise;
            const pages: string[] = [];

            for (let i = 1; i <= pdfDoc.numPages; i++) {
              const page = await pdfDoc.getPage(i);
              const textContent = await page.getTextContent();
              const pageText = textContent.items
                .map((item: { str?: string }) => item.str ?? "")
                .join(" ");
              pages.push(pageText);
            }

            const fullText = pages.join("\n").normalize("NFKC").trim();

            if (fullText.length < 50) {
              results.push({
                nome: fileRef.nome,
                text: null,
                needsOcr: true,
                fileSize: fileRef.fileSize,
              });
            } else {
              results.push({
                nome: fileRef.nome,
                text: fullText,
                needsOcr: false,
                fileSize: fileRef.fileSize,
              });
            }
          } catch (error) {
            pipelineLogger.warn("PDF text extraction failed", {
              nome: fileRef.nome,
              error: error instanceof Error ? error.message : "unknown",
            });
            results.push({
              nome: fileRef.nome,
              text: null,
              needsOcr: true,
              fileSize: fileRef.fileSize,
            });
          }
        }

        return results;
      }, {
        maxRetryAttempts: 2,
        initialRetryInterval: 3000,
      });

      // Save extracted documents to DB
      await ctx.run("saveDocuments", async () => {
        for (const doc of extractedTexts) {
          await prisma.uploadedDocument.create({
            data: {
              analysisId,
              originalName: doc.nome,
              storagePath: `restate-pipeline/${analysisId}/${doc.nome}`,
              mimeType: "application/pdf",
              bucket: "EDITAL",
              category: "EDITAL",
              fileSizeBytes: doc.fileSize,
              extractionStatus: doc.needsOcr ? "PENDING" : "EXTRACTED",
              extractedText: doc.text,
            },
          });
        }
      }, { maxRetryAttempts: 3 });

      // Cleanup temp files
      await ctx.run("cleanupTempFiles", async () => {
        if (downloadResult.tempDir) {
          try {
            await rm(downloadResult.tempDir, { recursive: true, force: true });
          } catch (error) {
            pipelineLogger.warn("Failed to cleanup temp files", { error: String(error) });
          }
        }
      });

      // Step 3: Run AI analysis (only if we have valid text)
      const validTexts = extractedTexts.filter((d) => d.text && d.text.length > 50);

      if (!validTexts.length) {
        await ctx.run("markOcrNeeded", async () => {
          await prisma.analysis.update({
            where: { id: analysisId },
            data: {
              status: "OPEN",
              notes: "Documentos requerem OCR para extração de texto.",
            },
          });
        });

        return { success: false, reason: "ocr-needed" };
      }

      const aiResult = await ctx.run("runAiAnalysis", async () => {
        const combinedText = validTexts
          .map((d) => `--- ${d.nome} ---\n${d.text}`)
          .join("\n\n");

        // Truncate to avoid token limits
        const maxChars = 100_000;
        const truncatedText = combinedText.length > maxChars
          ? combinedText.substring(0, maxChars) + "\n[...texto truncado...]"
          : combinedText;

        const response = await fetch(
          `${serverEnv.APP_BASE_URL.replace(/\/+$/, "")}/api/analysis/status/${analysisId}`,
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              analysisId,
              text: truncatedText,
              userId,
            }),
            signal: AbortSignal.timeout(AI_ANALYSIS_TIMEOUT_MS),
          }
        );

        if (!response.ok) {
          throw new Error(`AI analysis HTTP ${response.status}`);
        }

        return response.json();
      }, {
        maxRetryAttempts: 2,
        initialRetryInterval: 10_000,
        maxRetryInterval: 30_000,
        retryIntervalFactor: 2,
      });

      // Step 4: Finalize analysis
      await ctx.run("finalizeAnalysis", async () => {
        await prisma.analysis.update({
          where: { id: analysisId },
          data: {
            status: "COMPLETED",
          },
        });
      }, { maxRetryAttempts: 3 });

      // Notify user
      await ctx.run("notifyUser", async () => {
        try {
          const { createUserNotification } = await import(
            "@/server/services/notifications/user-notification-service"
          );

          await createUserNotification({
            userId,
            type: "ANALYSIS_UPDATED",
            title: "Análise concluída",
            message: `A análise da licitação ${numeroControlePncp} foi concluída.`,
            metadata: { analysisId, numeroControlePncp },
          });
        } catch (error) {
          pipelineLogger.warn("Failed to send notification", {
            userId,
            error: error instanceof Error ? error.message : "unknown",
          });
        }
      });

      pipelineLogger.info("Analysis pipeline completed", {
        analysisId,
        documentsProcessed: extractedTexts.length,
        validTexts: validTexts.length,
      });

      return {
        success: true,
        analysisId,
        documentsProcessed: extractedTexts.length,
        validTexts: validTexts.length,
      };
    },
  },
});
