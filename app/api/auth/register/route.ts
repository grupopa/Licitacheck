import { NextResponse } from "next/server";

import { registerSchema } from "@/lib/validators";
import { registerUser } from "@/server/auth/auth-service";
import {
  getRequestMetadata,
  setCurrentSessionCookie
} from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";

export async function POST(request: Request) {
  try {
    const payload = registerSchema.parse(await request.json());
    const metadata = await getRequestMetadata();
    const result = await registerUser({
      ...payload,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress
    });

    await setCurrentSessionCookie(result.session.token, result.session.expiresAt);

    return NextResponse.json(
      {
        ok: true,
        redirectTo: "/dashboard"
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
