/**
 * POST /api/ai-lab/audit-edital
 * Proxy para o AI Lab: auditoria de edital (30 regras Lei 14.133)
 */

import { NextRequest, NextResponse } from "next/server";

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    const { texto } = body;

    if (!texto || texto.trim().length < 100) {
      return NextResponse.json({ error: "Texto do edital muito curto." }, { status: 400 });
    }

    const aiLabUrl = process.env.AI_LAB_BASE_URL || "http://localhost:3001";
    const apiKey = process.env.AI_LAB_API_KEY || "";

    const res = await fetch(`${aiLabUrl}/api/v1/audit/edital/text`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "x-api-key": apiKey,
      },
      body: JSON.stringify({ texto }),
    });

    if (!res.ok) {
      const err = await res.json().catch(() => ({}));
      return NextResponse.json({ error: err.error || "Erro na auditoria" }, { status: res.status });
    }

    const data = await res.json();
    return NextResponse.json(data);
  } catch (error) {
    console.error("Erro no proxy audit-edital:", error);
    return NextResponse.json({ error: "Erro interno ao auditar edital." }, { status: 500 });
  }
}
