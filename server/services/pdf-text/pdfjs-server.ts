import { createRequire } from "module";
import { pathToFileURL } from "url";

type PdfJsServerModule = typeof import("pdfjs-dist/legacy/build/pdf.mjs");

let pdfJsModulePromise: Promise<PdfJsServerModule> | null = null;

const require = createRequire(import.meta.url);

function resolvePdfWorkerSrc() {
  const workerPath = require.resolve("pdfjs-dist/legacy/build/pdf.worker.mjs");
  return pathToFileURL(workerPath).href;
}

function configureServerPdfJs(pdfjs: PdfJsServerModule) {
  pdfjs.GlobalWorkerOptions.workerSrc = resolvePdfWorkerSrc();
}

export async function getServerPdfJs(): Promise<PdfJsServerModule> {
  if (!pdfJsModulePromise) {
    pdfJsModulePromise = import("pdfjs-dist/legacy/build/pdf.mjs").then((pdfjs) => {
      configureServerPdfJs(pdfjs);
      return pdfjs;
    });
  }

  return pdfJsModulePromise;
}
