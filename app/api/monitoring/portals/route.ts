import { NextResponse } from "next/server";
import { listProviders } from "@/src/modules/monitoring/providers";

export async function GET() {
  const providers = listProviders();
  return NextResponse.json({ providers });
}
