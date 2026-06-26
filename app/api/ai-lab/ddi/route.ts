/**
 * POST /api/ai-lab/ddi
 * Proxy para o AI Lab: Due Diligence de Integridade
 */

import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { cnpj, dados_receita, ceis, cnep } = body;

    if (!cnpj) {
      return NextResponse.json({ error: "CNPJ é obrigatório." }, { status: 400 });
    }

    const aiLabUrl = process.env.AI_LAB_BASE_URL || "http://localhost:3001";
    const apiKey = process.env.AI_LAB_API_KEY || "";

    const res = await fetch(`${aiLabUrl}/api/v1/ddi/analyze`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify({ cnpj, dados_receita, ceis, cnep }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return NextResponse.json({ error: err.error || "Erro na Due Diligence" }, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Erro no proxy DDI:", error);
    return NextResponse.json({ error: "Erro interno na Due Diligence." }, { status: 500 });
  }
}
