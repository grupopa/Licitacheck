/**
 * POST /api/auth/validate-desktop
 *
 * Endpoint exclusivo para os clientes desktop (Robot / Monitor) validarem
 * credenciais e obterem o planKey da conta. Não cria sessão de browser —
 * apenas confirma email + senha e retorna metadados do plano.
 *
 * Rate-limiting: reutiliza o mesmo throttle de login da web.
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { verifyPassword } from "@/server/auth/password";
import { normalizeEmailAddress, findUsersByInsensitiveEmail } from "@/server/auth/email-address";
import {
  assertLoginAttemptAllowed,
  clearLoginThrottle,
  recordFailedLoginAttempt
} from "@/server/infra/security/auth-throttle";
import { isUserBlocked } from "@/server/admin/admin-access-service";
import { ensureUserSubscription } from "@/server/billing/plan-service";
import { getRequestMetadata } from "@/server/auth/session";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";

const desktopLogger = logger.child({ scope: "validate-desktop" });

const requestSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1)
});

export async function POST(request: Request) {
  try {
    const body = requestSchema.parse(await request.json());
    const email = normalizeEmailAddress(body.email);
    const metadata = await getRequestMetadata();

    await assertLoginAttemptAllowed({ email, ipAddress: metadata.ipAddress });

    const candidates = await findUsersByInsensitiveEmail({ email, take: 2 });
    if (candidates.length > 1) {
      throw new Error("IDENTITY_CONFLICT");
    }

    const user = candidates[0] ?? null;

    if (!user?.passwordHash) {
      await recordFailedLoginAttempt({ email, ipAddress: metadata.ipAddress });
      return NextResponse.json(
        { ok: false, error: "E-mail ou senha inválidos." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    const isValid = await verifyPassword(body.password, user.passwordHash);
    if (!isValid) {
      await recordFailedLoginAttempt({ email, ipAddress: metadata.ipAddress });
      return NextResponse.json(
        { ok: false, error: "E-mail ou senha inválidos." },
        { status: 401, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (!user.emailVerifiedAt) {
      return NextResponse.json(
        { ok: false, error: "Conta não verificada. Confirme o e-mail antes de usar o programa." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    if (await isUserBlocked(user.id)) {
      return NextResponse.json(
        { ok: false, error: "Conta bloqueada. Fale com o suporte." },
        { status: 403, headers: { "Cache-Control": "no-store" } }
      );
    }

    await clearLoginThrottle({ email, ipAddress: metadata.ipAddress });
    const subscription = await ensureUserSubscription(user.id);

    desktopLogger.info("Desktop client authenticated.", {
      userId: user.id,
      email,
      planKey: subscription.plan.key
    });

    return NextResponse.json(
      {
        ok: true,
        planKey: subscription.plan.key,
        userName: user.name
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/auth/validate-desktop",
      fallbackMessage: "Falha ao autenticar."
    });
  }
}
