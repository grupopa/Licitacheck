// Desabilitado: usava models Prisma ausentes (workspace, contract, agencyProfile, empenho).
// O score consolidado do órgão foi substituído pelo endpoint /api/radar/organ-consolidated-score.
export async function GET() {
  return new Response(JSON.stringify({ error: "Feature disabled. Use /api/radar/organ-consolidated-score", redirect: "/api/radar/organ-consolidated-score" }), {
    status: 410,
    headers: { "Content-Type": "application/json" }
  });
}
export async function POST() {
  return new Response(JSON.stringify({ error: "Feature disabled. Use /api/radar/organ-consolidated-score", redirect: "/api/radar/organ-consolidated-score" }), {
    status: 410,
    headers: { "Content-Type": "application/json" }
  });
}
