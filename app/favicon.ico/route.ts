import { NextResponse } from "next/server";

import { buildAppAuthUrl } from "@/server/auth/auth-url";

export const dynamic = "force-static";

export async function GET() {
  return NextResponse.redirect(buildAppAuthUrl("/icon.png"), 307);
}
