import { NextResponse } from "next/server";

import { registerSchema } from "@/lib/validators";
import { registerUser } from "@/server/auth/auth-service";
import { getRequestMetadata } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function POST(request: Request) {
  try {
    const payload = registerSchema.parse(await request.json());

    if (payload.website && payload.website.length > 0) {
      return NextResponse.json({ ok: true, redirectTo: "/login" }, { status: 200 });
    }

    const metadata = await getRequestMetadata();
    const result = await registerUser({
      ...payload,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress
    });
    const redirectTo = result.emailVerificationRequired
      ? `/verify-email/pending?email=${encodeURIComponent(result.user.email)}`
      : "/login?registered=1";

    return NextResponse.json(
      {
        ok: true,
        redirectTo
      },
      {
        headers: {
          "Cache-Control": "no-store"
        }
      }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/auth/register",
      fallbackMessage: "Falha ao criar a conta."
    });
  }
}
