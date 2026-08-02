import { createHash, randomBytes } from "node:crypto";

import {
  findUsersByInsensitiveEmail,
  normalizeEmailAddress
} from "@/server/auth/email-address";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/infra/logging/logger";
import { sendEmail } from "@/server/infra/notifications/email/email-service";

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

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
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
  const safeName = escapeHtml(input.name);
  const safeVerificationUrl = escapeHtml(input.verificationUrl);
  const safeExpiryText = escapeHtml(expiryText);

  return {
    subject: "Ative sua conta LicitaCheck",
    text: `Ola, ${input.name}.\n\nAtive sua conta LicitaCheck acessando o link abaixo:\n${input.verificationUrl}\n\nEsse link expira em ${expiryText}.\n\nSe voce nao solicitou o cadastro, pode ignorar esta mensagem.`,
    html: `
      <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.6">
        <h2 style="margin-bottom:8px">Ative sua conta</h2>
        <p>Ola, ${safeName}.</p>
        <p>Confirme seu e-mail para liberar o acesso ao LicitaCheck.</p>
        <p style="margin:24px 0">
          <a href="${safeVerificationUrl}" style="display:inline-block;padding:12px 20px;border-radius:999px;background:#0b6b88;color:#ffffff;text-decoration:none;font-weight:600">
            Ativar conta
          </a>
        </p>
        <p>Se preferir, copie este link:</p>
        <p style="word-break:break-all">${safeVerificationUrl}</p>
        <p>Esse link expira em ${safeExpiryText}.</p>
        <p>Se voce nao solicitou o cadastro, pode ignorar esta mensagem.</p>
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
  const normalizedEmail = normalizeEmailAddress(email);
  const users = await findUsersByInsensitiveEmail({
    email: normalizedEmail,
    take: 2
  });
  const user = users[0] ?? null;

  if (users.length > 1) {
    verificationLogger.error("Skipped verification resend due duplicate e-mail identity.", {
      email: normalizedEmail,
      userIds: users.map((item) => item.id)
    });
    return;
  }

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
      message: "O link de ativacao expirou. Solicite um novo e-mail de confirmacao.",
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
