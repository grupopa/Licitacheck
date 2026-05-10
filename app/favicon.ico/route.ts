import { NextResponse } from "next/server";

import { buildAppAuthUrl } from "@/server/auth/auth-url";

export const dynamic = "force-dynamic";

export async function GET() {
  const response = NextResponse.redirect(buildAppAuthUrl("/icon.png"), 307);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
