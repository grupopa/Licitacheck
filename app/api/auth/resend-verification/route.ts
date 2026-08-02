import { NextResponse } from "next/server";

import { resendVerificationSchema } from "@/lib/validators";
import { normalizeEmailAddress } from "@/server/auth/email-address";
import { resendEmailVerification } from "@/server/auth/email-verification";
import { getRequestMetadata } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import {
  assertVerificationResendAllowed,
  recordFailedVerificationResendAttempt
} from "@/server/infra/security/auth-throttle";

export async function POST(request: Request) {
  let normalizedEmail: string | undefined;
  const metadata = await getRequestMetadata().catch(() => ({
    ipAddress: null
  }));

  try {
    const payload = resendVerificationSchema.parse(await request.json());
    normalizedEmail = normalizeEmailAddress(payload.email);

    await assertVerificationResendAllowed({
      email: normalizedEmail,
      ipAddress: metadata.ipAddress
    });
    await recordFailedVerificationResendAttempt({
      email: normalizedEmail,
      ipAddress: metadata.ipAddress
    });

    await resendEmailVerification(normalizedEmail);

    return NextResponse.json(
      {
        ok: true,
        message:
          "Se existir uma conta pendente para este e-mail, um novo link de ativacao foi enviado."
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
      fallbackMessage: "Falha ao reenviar o e-mail de ativacao."
    });
  }
}
