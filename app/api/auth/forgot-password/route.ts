import { NextResponse } from "next/server";

import { forgotPasswordSchema } from "@/lib/validators";
import { normalizeEmailAddress } from "@/server/auth/email-address";
import { requestPasswordReset } from "@/server/auth/password-reset";
import { getRequestMetadata } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  assertPasswordResetRequestAllowed,
  recordFailedPasswordResetRequestAttempt
} from "@/server/infra/security/auth-throttle";

export async function POST(request: Request) {
  let normalizedEmail: string | undefined;
  const metadata = await getRequestMetadata().catch(() => ({
    ipAddress: null
  }));

  try {
    const payload = forgotPasswordSchema.parse(await request.json());
    normalizedEmail = normalizeEmailAddress(payload.email);

    await assertPasswordResetRequestAllowed({
      email: normalizedEmail,
      ipAddress: metadata.ipAddress
    });
    await recordFailedPasswordResetRequestAttempt({
      email: normalizedEmail,
      ipAddress: metadata.ipAddress
    });

    await requestPasswordReset(normalizedEmail);

    return NextResponse.json(
      {
        ok: true,
        message:
          "Se existir uma conta para este e-mail, enviaremos um link para redefinir sua senha."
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
      route: "POST /api/auth/forgot-password",
      fallbackMessage: "Falha ao solicitar recuperacao de senha.",
      context: {
        email: normalizedEmail
      }
    });
  }
}
