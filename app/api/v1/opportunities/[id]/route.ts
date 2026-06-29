import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "API v1 temporariamente desabilitada" },
    { status: 503 }
  );
}
