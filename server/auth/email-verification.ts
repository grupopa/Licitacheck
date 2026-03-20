import { createHash, randomBytes } from "node:crypto";

import { prisma } from "@/server/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";
import { sendEmail } from "@/server/notifications/email/email-service";
import { serverEnv } from "@/server/config/env";

const verificationLogger = logger.child({
  scope: "email-verification"
});

function hashVerificationToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function buildVerificationExpiryDate() {
  return new Date(Date.now() + serverEnv.EMAIL_VERIFICATION_TTL_HOURS * 60 * 60 * 1000);
}

function buildVerificationUrl(token: string) {
  const url = new URL("/verify-email", serverEnv.APP_BASE_URL);
  url.searchParams.set("token", token);
  return url.toString();
}

function buildVerificationEmail(input: {
  name: string;
  verificationUrl: string;
  expiresAt: Date;
}) {
  const expiryText = input.expiresAt.toLocaleString("pt-BR", {
    dateStyle: "short",
    timeStyle: "short"
  });

  return {
    subject: "Ative sua conta LicitaCheck",
    text: `Olá, ${input.name}.\n\nAtive sua conta LicitaCheck acessando o link abaixo:\n${input.verificationUrl}\n\nEsse link expira em ${expiryText}.\n\nSe você não solicitou o cadastro, pode ignorar esta mensagem.`,
    html: `
      <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.6">
        <h2 style="margin-bottom:8px">Ative sua conta</h2>
        <p>Olá, ${input.name}.</p>
        <p>Confirme seu e-mail para liberar o acesso ao LicitaCheck.</p>
        <p style="margin:24px 0">
          <a href="${input.verificationUrl}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#0b6b88;color:#ffffff;text-decoration:none;font-weight:600">
            Ativar conta
          </a>
        </p>
        <p>Se preferir, copie este link:</p>
        <p style="word-break:break-all">${input.verificationUrl}</p>
        <p>Esse link expira em ${expiryText}.</p>
        <p>Se você não solicitou o cadastro, pode ignorar esta mensagem.</p>
      </div>
    `
  };
}

export async function issueEmailVerification(input: {
  userId: string;
  email: string;
  name: string;
}) {
  const rawToken = randomBytes(32).toString("hex");
  const tokenHash = hashVerificationToken(rawToken);
  const expiresAt = buildVerificationExpiryDate();

  await prisma.emailVerificationToken.deleteMany({
    where: {
      userId: input.userId
    }
  });

  await prisma.emailVerificationToken.create({
    data: {
      userId: input.userId,
      tokenHash,
      expiresAt
    }
  });

  const verificationUrl = buildVerificationUrl(rawToken);
  const message = buildVerificationEmail({
    name: input.name,
    verificationUrl,
    expiresAt
  });

  await sendEmail({
    to: input.email,
    subject: message.subject,
    text: message.text,
    html: message.html
  });

  verificationLogger.info("Issued verification e-mail.", {
    userId: input.userId,
    email: input.email
  });

  return {
    expiresAt
  };
}

export async function resendEmailVerification(email: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await prisma.user.findUnique({
    where: {
      email: normalizedEmail
    }
  });

  if (!user || user.emailVerifiedAt) {
    verificationLogger.info("Ignored verification resend for unknown or already verified user.", {
      email: normalizedEmail
    });
    return;
  }

  await issueEmailVerification({
    userId: user.id,
    email: user.email,
    name: user.name
  });
}

export async function verifyEmailToken(token: string) {
  const tokenHash = hashVerificationToken(token);
  const verificationToken = await prisma.emailVerificationToken.findUnique({
    where: {
      tokenHash
    },
    include: {
      user: true
    }
  });

  if (!verificationToken) {
    throw new AppError({
      message: "O link de ativação é inválido ou já foi utilizado.",
      code: "EMAIL_VERIFICATION_INVALID",
      statusCode: 400
    });
  }

  if (verificationToken.expiresAt <= new Date()) {
    await prisma.emailVerificationToken
      .delete({
        where: {
          id: verificationToken.id
        }
      })
      .catch(() => undefined);

    throw new AppError({
      message: "O link de ativação expirou. Solicite um novo e-mail de confirmação.",
      code: "EMAIL_VERIFICATION_EXPIRED",
      statusCode: 400
    });
  }

  await prisma.$transaction([
    prisma.user.update({
      where: {
        id: verificationToken.userId
      },
      data: {
        emailVerifiedAt: new Date()
      }
    }),
    prisma.emailVerificationToken.deleteMany({
      where: {
        userId: verificationToken.userId
      }
    })
  ]);

  verificationLogger.info("Verified user e-mail.", {
    userId: verificationToken.userId,
    email: verificationToken.user.email
  });

  return {
    email: verificationToken.user.email,
    name: verificationToken.user.name
  };
}
