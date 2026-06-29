import { NextResponse } from "next/server";

export async function GET() {
  return NextResponse.json(
    { error: "Post-sale BI temporariamente desabilitado" },
    { status: 503 }
  );
}
