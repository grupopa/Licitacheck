import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "Marketplace temporariamente desabilitado" },
    { status: 503 }
  );
}
