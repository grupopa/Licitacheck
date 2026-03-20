import { NextResponse } from "next/server";

import { resendVerificationSchema } from "@/lib/validators";
import { resendEmailVerification } from "@/server/auth/email-verification";
import { handleApiRouteError } from "@/server/http/api-response";

export async function POST(request: Request) {
  try {
    const payload = resendVerificationSchema.parse(await request.json());
    await resendEmailVerification(payload.email);

    return NextResponse.json(
      {
        ok: true,
        message:
          "Se existir uma conta pendente para este e-mail, um novo link de ativação foi enviado."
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
      route: "POST /api/auth/resend-verification",
      fallbackMessage: "Falha ao reenviar o e-mail de ativação."
    });
  }
}
