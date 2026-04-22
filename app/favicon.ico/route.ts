import { NextResponse } from "next/server";

export const dynamic = "force-static";

export async function GET(request: Request) {
  return NextResponse.redirect(new URL("/icon.png", request.url), 307);
}
