import type { TextDocumentStructure } from "@/server/services/parser/types";

export type OcrProviderName = "mistral-ocr";

export type OcrProviderInput = {
  documentId: string;
  fileName: string;
  mimeType: string;
  buffer: Buffer;
};

export type OcrProvider = {
  name: OcrProviderName;
  extract(input: OcrProviderInput): Promise<TextDocumentStructure>;
};

export function createOcrProvider(_providerName: OcrProviderName): OcrProvider {
  throw new Error("OCR provider is not configured. Mistral OCR adapter can be added here later.");
}
