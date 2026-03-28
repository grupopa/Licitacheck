import { NextResponse } from "next/server";

import { resetPasswordSchema } from "@/lib/validators";
import { resetPasswordWithToken } from "@/server/auth/password-reset";
import { handleApiRouteError } from "@/server/http/api-response";

export async function POST(request: Request) {
  try {
    const payload = resetPasswordSchema.parse(await request.json());

    await resetPasswordWithToken({
      token: payload.token,
      password: payload.password
    });

    return NextResponse.json(
      {
        ok: true,
        redirectTo: "/login"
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
      route: "POST /api/auth/reset-password",
      fallbackMessage: "Falha ao redefinir senha."
    });
  }
}
