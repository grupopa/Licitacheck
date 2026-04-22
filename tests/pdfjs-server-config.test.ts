import { describe, expect, it } from "vitest";

import { getServerPdfJs } from "@/server/services/pdf-text/pdfjs-server";

describe("server pdfjs configuration", () => {
  it("uses an absolute Node-safe workerSrc instead of a Next.js chunk-relative worker", async () => {
    const pdfjs = await getServerPdfJs();
    const workerSrc = pdfjs.GlobalWorkerOptions.workerSrc;

    expect(workerSrc).toMatch(/^file:\/\//);
    expect(workerSrc).toContain("pdf.worker.mjs");
    expect(workerSrc).not.toContain(".next");
  });
});
