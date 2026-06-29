import { NextResponse } from "next/server";

export async function POST() {
  return NextResponse.json(
    { error: "Waitlist temporariamente desabilitada" },
    { status: 503 }
  );
}

export async function GET() {
  return NextResponse.json(
    { error: "Waitlist temporariamente desabilitada" },
    { status: 503 }
  );
}
