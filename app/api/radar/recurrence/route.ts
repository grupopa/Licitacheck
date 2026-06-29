import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "Radar de recorrência temporariamente desabilitado" },
    { status: 503 }
  );
}
