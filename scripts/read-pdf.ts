import { readFile } from "fs/promises";
import * as pdfjsLib from "pdfjs-dist/legacy/build/pdf.mjs";

async function main() {
  const data = await readFile("/Users/cristianoneto/Downloads/GoCache-Security-Radar-licitacheck.com.br.pdf");
  const uint8array = new Uint8Array(data.buffer, data.byteOffset, data.byteLength);
  const doc = await pdfjsLib.getDocument({ data: uint8array }).promise;
  const numPages = doc.numPages;
  for (let i = 1; i <= numPages; i++) {
    const page = await doc.getPage(i);
    const content = await page.getTextContent();
    const strings = content.items.map((item: any) => item.str);
    console.log(strings.join(" "));
  }
}
main().catch(console.error);
