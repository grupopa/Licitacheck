import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { hasTrustedRequestOrigin, isMutationMethod } from "@/lib/security/http-security";

const appBaseUrl = process.env.APP_BASE_URL?.trim() || "http://localhost:3000";
const appAuthBaseUrl = process.env.APP_AUTH_BASE_URL?.trim() || appBaseUrl;

// Origens confiáveis: domínio principal + domínio de auth (podem ser iguais)
const ALLOWED_ORIGINS = Array.from(new Set([appBaseUrl, appAuthBaseUrl])).filter(Boolean);

// Rotas de API que são webhooks externos — não devem ter origin check
// (ex: Stripe, Asaas, monitoring enviam requests sem Origin do nosso domínio)
const WEBHOOK_PREFIXES = [
  "/api/billing/asaas/webhook",
  "/api/billing/stripe/webhook",
  "/api/monitoring-v2/webhook",
];

function isWebhookRoute(pathname: string) {
  return WEBHOOK_PREFIXES.some((prefix) => pathname.startsWith(prefix));
}

export function middleware(request: NextRequest) {
  const { pathname } = request.nextUrl;

  // Só aplica origin check em rotas de API com métodos mutantes
  if (
    pathname.startsWith("/api/") &&
    isMutationMethod(request.method) &&
    !isWebhookRoute(pathname)
  ) {
    const trusted = hasTrustedRequestOrigin({
      requestOrigin: request.headers.get("origin"),
      requestReferer: request.headers.get("referer"),
      allowedOrigins: ALLOWED_ORIGINS,
      secFetchSite: request.headers.get("sec-fetch-site"),
    });

    if (!trusted) {
      return new NextResponse(
        JSON.stringify({ error: "Origem não permitida." }),
        {
          status: 403,
          headers: {
            "Content-Type": "application/json",
          },
        }
      );
    }
  }

  return NextResponse.next();
}

export const config = {
  // Aplica o middleware apenas em rotas de API para não impactar SSR/RSC
  matcher: ["/api/:path*"],
};
