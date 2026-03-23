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

function collectAllowedOrigins(request: NextRequest) {
  const origins = new Set<string>();

  origins.add(request.nextUrl.origin);

  const forwardedHost = request.headers.get("x-forwarded-host");
  const forwardedProto = request.headers.get("x-forwarded-proto") || request.nextUrl.protocol.replace(":", "");

  if (forwardedHost) {
    const normalizedHost = forwardedHost.split(",")[0]?.trim();

    if (normalizedHost) {
      origins.add(`${forwardedProto}://${normalizedHost}`);
      origins.add(`https://${normalizedHost}`);
      origins.add(`http://${normalizedHost}`);
    }
  }

  const host = request.headers.get("host");

  if (host) {
    origins.add(`https://${host}`);
    origins.add(`http://${host}`);
  }

  return [...origins];
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const isTrustedServerWebhook = pathname === "/api/billing/mercadopago/webhook";

  if (pathname.startsWith("/api/") && isMutationMethod(request.method) && !isTrustedServerWebhook) {
    const isTrusted = hasTrustedRequestOrigin({
      requestOrigin: request.headers.get("origin"),
      requestReferer: request.headers.get("referer"),
      allowedOrigins: collectAllowedOrigins(request),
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
