import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import os from "os";
import path from "path";

export async function withTempPdfFile<T>(buffer: Buffer, worker: (filePath: string) => Promise<T>) {
  const dir = await fs.mkdtemp(path.join(os.tmpdir(), "licitacheck-pdf-"));
  const filePath = path.join(dir, `${randomUUID()}.pdf`);

  try {
    await fs.writeFile(filePath, buffer);
    return await worker(filePath);
  } finally {
    await fs.rm(dir, {
      recursive: true,
      force: true
    });
  }
}
