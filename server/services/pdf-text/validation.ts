import { execFile } from "child_process";
import { promisify } from "util";

import { logger } from "@/server/infra/logging/logger";

import { withTempPdfFile } from "./temp-file";
import type { PdfValidationResult } from "./types";

const execFileAsync = promisify(execFile);
const validationLogger = logger.child({ scope: "pdf-text-validation" });

export class PdfTextExtractionError extends Error {
  constructor(
    message: string,
    public readonly code: "DOCUMENT_INVALID" | "TEXT_EXTRACTION_FAILED"
  ) {
    super(message);
    this.name = "PdfTextExtractionError";
  }
}

function startsWithAscii(buffer: Buffer, pattern: string) {
  return buffer.subarray(0, pattern.length).toString("ascii") === pattern;
}

function looksLikeRejectedTextPayload(buffer: Buffer) {
  const prefix = buffer.subarray(0, Math.min(buffer.byteLength, 256)).toString("utf8").trimStart();
  return (
    /^<!doctype\s+html\b/i.test(prefix) ||
    /^<html[\s>]/i.test(prefix) ||
    /^<\?xml\b/i.test(prefix) ||
    /^[{[]/.test(prefix)
  );
}

function detectRestriction(pdfInfoOutput: string, key: "print" | "copy") {
  const match = pdfInfoOutput.match(new RegExp(`${key}\\s*:\\s*(yes|no)`, "i"));

  if (!match?.[1]) {
    return null;
  }

  return match[1].toLowerCase() === "yes";
}

async function readPdfInfo(buffer: Buffer) {
  try {
    return await withTempPdfFile(buffer, async (filePath) => {
      const result = await execFileAsync("pdfinfo", [filePath], {
        windowsHide: true,
        timeout: 15000,
        maxBuffer: 1024 * 1024
      });

      return `${result.stdout}\n${result.stderr}`;
    });
  } catch (error) {
    validationLogger.warn("pdfinfo metadata read failed; continuing with buffer heuristics.", {
      error
    });
    return "";
  }
}

export async function validatePdfBuffer(buffer: Buffer): Promise<PdfValidationResult> {
  if (buffer.byteLength <= 0 || looksLikeRejectedTextPayload(buffer) || !startsWithAscii(buffer, "%PDF")) {
    throw new PdfTextExtractionError("Documento inválido: o buffer não contém um PDF válido.", "DOCUMENT_INVALID");
  }

  const asciiSample = buffer.subarray(0, Math.min(buffer.byteLength, 1024 * 1024)).toString("latin1");
  const pdfInfo = await readPdfInfo(buffer);
  const encryptedFromInfo = /Encrypted:\s+yes/i.test(pdfInfo);
  const encryptedFromBuffer = /\/Encrypt\b/.test(asciiSample);
  const print = detectRestriction(pdfInfo, "print");
  const copy = detectRestriction(pdfInfo, "copy");
  const isEncrypted = encryptedFromInfo || encryptedFromBuffer;
  const isRestricted = Boolean(isEncrypted && (print === false || copy === false));

  validationLogger.info("PDF validation completed.", {
    pdfValid: true,
    isEncrypted,
    isRestricted,
    restrictions: {
      print,
      copy
    }
  });

  return {
    pdfValid: true,
    isEncrypted,
    isRestricted,
    restrictions: {
      print,
      copy
    }
  };
}
