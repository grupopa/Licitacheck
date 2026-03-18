import { NextResponse } from "next/server";

export function GET() {
  return NextResponse.json({
    ok: true,
    service: "LicitaCheck",
    timestamp: new Date().toISOString()
  });
}
