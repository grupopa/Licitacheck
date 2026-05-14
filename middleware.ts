import { randomBytes } from "node:crypto";

import { type NextRequest, NextResponse } from "next/server";

import { buildContentSecurityPolicy, getSecurityHeaderEntries } from "@/lib/security/http-security";

const isProduction = process.env.NODE_ENV === "production";

export function middleware(request: NextRequest) {
  const nonce = randomBytes(16).toString("base64");
  const csp = buildContentSecurityPolicy(isProduction, nonce);

  const requestHeaders = new Headers(request.headers);
  requestHeaders.set("x-nonce", nonce);
  requestHeaders.set("Content-Security-Policy", csp);

  const response = NextResponse.next({ request: { headers: requestHeaders } });

  response.headers.set("Content-Security-Policy", csp);

  for (const { key, value } of getSecurityHeaderEntries(isProduction)) {
    if (key !== "Content-Security-Policy") {
      response.headers.set(key, value);
    }
  }

  return response;
}

export const config = {
  matcher: [
    "/((?!_next/static|_next/image|favicon\\.ico|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)"
  ]
};
