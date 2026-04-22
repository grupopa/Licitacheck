import { readFile } from "node:fs/promises";

import { extractPdfTextPipeline } from "@/server/services/pdf-text/pipeline";

async function main() {
  const pdfPath = process.argv[2];

  if (!pdfPath) {
    throw new Error("Usage: tsx scripts/diagnose-pdf-text.ts <pdf-path>");
  }

  const buffer = await readFile(pdfPath);
  const result = await extractPdfTextPipeline({
    documentId: "local-debug-pdf",
    buffer
  });

  console.log(
    JSON.stringify(
      {
        ok: true,
        method: result.method,
        totalChars: result.totalChars,
        pageCount: result.pages.length,
        usedFallback: result.usedFallback,
        quality: result.quality,
        ocrPages: result.ocrPages.length,
        pageDiagnosticsSample: result.pageDiagnostics.slice(0, 3)
      },
      null,
      2
    )
  );
}

main().catch((error) => {
  console.error(error);

  if (error && typeof error === "object" && "details" in error) {
    console.error(
      "DETAILS",
      JSON.stringify((error as { details?: unknown }).details, null, 2)
    );
  }

  process.exit(1);
});
