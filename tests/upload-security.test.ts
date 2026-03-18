import { describe, expect, it } from "vitest";

import {
  assertUploadBatchAllowed,
  assertUploadBufferAllowed,
  resolveAllowedUploadMimeType
} from "@/server/services/storage/upload-security";
import { AppError } from "@/server/errors/app-error";

describe("upload security", () => {
  it("accepts a valid PDF upload and resolves its MIME type", () => {
    const file = new File([Buffer.from("%PDF-1.7 mock pdf")], "edital.pdf", {
      type: "application/pdf"
    });

    expect(() => assertUploadBatchAllowed([file])).not.toThrow();
    expect(resolveAllowedUploadMimeType(file)).toBe("application/pdf");
    expect(() =>
      assertUploadBufferAllowed(file.name, "application/pdf", Buffer.from("%PDF-1.7 mock pdf"))
    ).not.toThrow();
  });

  it("rejects path-like filenames in upload metadata", () => {
    const file = new File([Buffer.from("plain text")], "../segredo.txt", {
      type: "text/plain"
    });

    expect(() => assertUploadBatchAllowed([file])).toThrowError(AppError);
  });

  it("rejects invalid PDF signatures", () => {
    expect(() =>
      assertUploadBufferAllowed(
        "certidao.pdf",
        "application/pdf",
        Buffer.from("not a valid pdf")
      )
    ).toThrowError(AppError);
  });

  it("rejects more files than the configured batch limit", () => {
    const files = Array.from({ length: 6 }, (_, index) => {
      return new File([Buffer.from(`doc ${index}`)], `arquivo-${index}.txt`, {
        type: "text/plain"
      });
    });

    expect(() => assertUploadBatchAllowed(files)).toThrowError(AppError);
  });
});
