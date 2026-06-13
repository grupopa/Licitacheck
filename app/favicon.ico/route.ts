import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const response = NextResponse.redirect(new URL("/icon.png", request.url), 307);
  response.headers.set("Cache-Control", "no-store");
  return response;
}
