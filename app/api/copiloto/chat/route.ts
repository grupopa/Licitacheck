import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Copiloto temporariamente desabilitado" },
    { status: 503 }
  );
}
