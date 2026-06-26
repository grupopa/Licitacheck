import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * POST /api/admin/agency-scores
 * Dispara atualização em massa de scores de órgãos.
 * 
 * Body (opcional):
 * - { "todos": true, "limite": 100 } — atualiza top 100 órgãos com licitações recentes
 * - { "limite": 50 } — atualiza perfis desatualizados (padrão)
 * - { "cnpjs": ["...", "..."] } — atualiza CNPJs específicos
 */
export async function POST(request: Request) {
  try {
    const body = await request.json().catch(() => ({}));

    // Redireciona para o endpoint de atualização em massa
    const baseUrl = request.headers.get("origin") ?? "http://localhost:3000";
    const res = await fetch(`${baseUrl}/api/radar/agency-score`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });

    const data = await res.json();

    return NextResponse.json({
      success: true,
      ...data,
    });
  } catch (error) {
    console.error("[admin/agency-scores] Erro:", error);
    return NextResponse.json(
      { error: "Erro ao atualizar scores dos órgãos" },
      { status: 500 },
    );
  }
}
