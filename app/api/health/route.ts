import { NextResponse } from "next/server";
import { prisma } from "@/server/infra/database/db";

export const dynamic = "force-dynamic";

export async function GET() {
  const start = Date.now();
  try {
    await prisma.$queryRaw`SELECT 1`;
    return NextResponse.json({ ok: true, db: "connected", latencyMs: Date.now() - start });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json(
      { ok: false, db: "error", error: message, latencyMs: Date.now() - start },
      { status: 503 }
    );
  }
}
