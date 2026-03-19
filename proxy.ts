import type { NextRequest } from "next/server";
import { NextResponse } from "next/server";

import {
  getSecurityHeaders,
  hasTrustedRequestOrigin,
  isMutationMethod
} from "@/lib/security/http-security";

function applySecurityHeaders(response: NextResponse) {
  const headers = getSecurityHeaders(process.env.NODE_ENV === "production");

  headers.forEach((value, key) => {
    response.headers.set(key, value);
  });

  return response;
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;

  if (pathname.startsWith("/api/") && isMutationMethod(request.method)) {
    const isTrusted = hasTrustedRequestOrigin({
      requestOrigin: request.headers.get("origin"),
      requestReferer: request.headers.get("referer"),
      allowedOrigin: request.nextUrl.origin,
      secFetchSite: request.headers.get("sec-fetch-site")
    });

    if (!isTrusted) {
      return applySecurityHeaders(
        NextResponse.json(
          {
            error: "Origem da requisição não autorizada."
          },
          { status: 403 }
        )
      );
    }
  }

  return applySecurityHeaders(NextResponse.next());
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico).*)"]
};
