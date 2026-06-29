import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Billing reminders temporariamente desabilitado" },
    { status: 503 }
  );
}
