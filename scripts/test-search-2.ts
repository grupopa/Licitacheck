import { extractPncpReference } from "../server/services/radar/radar-search-helpers";

const testCases = [
  "https://pncp.gov.br/app/editais/03184058000120/2026/63",
  "03184058000120-1-000063/2026",
  "03184058000120/2026/63",
  "03.184.058/0001-20/2026/63",
  "03.184.058/0001-20 - 2026 - 63",
  "03.184.058/0001-20 2026 63"
];

console.log("Starting PNCP Reference Parser Tests...");
let failed = 0;

for (const tc of testCases) {
  const result = extractPncpReference(tc);
  console.log(`Input: "${tc}"`);
  console.log(`Parsed:`, result);
  if (result && result.cnpj === "03184058000120" && result.ano === 2026 && result.sequencial === 63) {
    console.log("--> SUCCESS\n");
  } else {
    console.log("--> FAILED\n");
    failed++;
  }
}

if (failed === 0) {
  console.log("All test cases PASSED!");
} else {
  console.log(`${failed} test cases FAILED!`);
}
