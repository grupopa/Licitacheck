import { NextResponse } from "next/server";
import { randomInt } from "node:crypto";

import { loginSchema } from "@/lib/validators";
import { authenticateUser } from "@/server/auth/auth-service";
import { AppError } from "@/server/errors/app-error";
import { handleApiRouteError } from "@/server/http/api-response";
import { getRequestMetadata } from "@/server/auth/session";
import { prisma } from "@/server/infra/database/db";
import { sendEmail } from "@/server/infra/notifications/email/email-service";

export async function POST(request: Request) {
  try {
    const payload = loginSchema.parse(await request.json());
    const metadata = await getRequestMetadata();
    const result = await authenticateUser({
      ...payload,
      userAgent: metadata.userAgent,
      ipAddress: metadata.ipAddress,
      skipSessionCreation: true
    });

    if (!result) {
      throw new AppError({
        message: "Falha na autenticação.",
        code: "AUTH_FAILED",
        statusCode: 401
      });
    }

    if (result.user.role !== "ADMIN") {
      throw new AppError({
        message: "Acesso restrito ao portal administrativo.",
        code: "ADMIN_ACCESS_REQUIRED",
        statusCode: 403,
        exposeMessage: true
      });
    }

    // Generate a 6-digit MFA code
    const code = randomInt(100000, 999999).toString();
    
    // Create highly temporary admin mfa token
    const mfaToken = await prisma.adminMfaToken.create({
      data: {
        userId: result.user.id,
        code,
        expiresAt: new Date(Date.now() + 10 * 60 * 1000) // 10 minutes
      }
    });

    try {
      await sendEmail({
        to: result.user.email,
        subject: "LicitaCheck: Código de Acesso Administrativo",
        text: `Seu código de acesso administrativo é: ${code}\nEle expira em 10 minutos.`,
        html: `
          <div style="font-family: sans-serif; max-width: 600px; margin: 0 auto; color: #333;">
            <p>Olá,</p>
            <p>Seu código de acesso de segurança para a área administrativa do LicitaCheck é:</p>
            <div style="font-size: 32px; font-weight: bold; background: #f4f4f4; padding: 24px; text-align: center; border-radius: 8px; letter-spacing: 4px; margin: 24px 0;">
              ${code}
            </div>
            <p>Este código expira em 10 minutos. Se você não solicitou este acesso, por favor ignore este email (ou redefina sua senha).</p>
          </div>
        `
      });
    } catch (err) {
      throw new AppError({
        message: "Falha ao enviar e-mail com o código de acesso.",
        code: "MFA_EMAIL_FAILED",
        statusCode: 500,
        exposeMessage: true
      });
    }

    return NextResponse.json(
      {
        ok: true,
        redirectTo: `/admin-login/mfa?token=${mfaToken.id}` // direct client to MFA page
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
      route: "POST /api/auth/admin-login",
      fallbackMessage: "Falha ao entrar no painel administrativo."
    });
  }
}
