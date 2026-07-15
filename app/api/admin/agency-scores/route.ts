import { NextResponse } from "next/server";
import { requireCurrentAdminForApi } from "@/server/auth/session";
import { serverEnv } from "@/server/config/env";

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
    await requireCurrentAdminForApi(request);
  } catch (error: any) {
    if (error?.code === "UNAUTHORIZED" || error?.code === "FORBIDDEN") {
      return NextResponse.json({ error: "Acesso administrativo necessário." }, { status: 403 });
    }
    return NextResponse.json({ error: "Erro de autenticação." }, { status: 401 });
  }

  try {
    const body = await request.json().catch(() => ({}));

    // Usa URL do app config, não header origin (previne SSRF)
    const baseUrl = serverEnv.APP_BASE_URL;
    const res = await fetch(`${baseUrl}/api/radar/organ-consolidated-score?${new URLSearchParams(body).toString()}`, {
      method: "GET",
      headers: { "Content-Type": "application/json" },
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
