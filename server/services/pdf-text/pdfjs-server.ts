import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";

type PdfJsServerModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

let pdfJsModulePromise: Promise<PdfJsServerModule> | null = null;
const require = createRequire(import.meta.url);

export async function getServerPdfJs(): Promise<PdfJsServerModule> {
  if (!pdfJsModulePromise) {
    pdfJsModulePromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
      const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = pathToFileURL(workerPath).href;
      return pdfjs;
    });
  }

  return pdfJsModulePromise;
}
