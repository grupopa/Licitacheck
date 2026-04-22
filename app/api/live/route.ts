import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(
    {
      ok: true,
      status: "live",
      service: "LicitaCheck",
      timestamp: new Date().toISOString(),
      uptimeSeconds: Math.round(process.uptime())
    },
    {
      status: 200,
      headers: {
        "Cache-Control": "no-store"
      }
    }
  );
}
