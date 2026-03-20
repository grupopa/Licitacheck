import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import { randomUUID } from "node:crypto";

import nodemailer from "nodemailer";

import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { logger } from "@/server/logging/logger";

const emailLogger = logger.child({
  scope: "email-service",
  mode: serverEnv.EMAIL_DELIVERY_MODE
});

export type SendEmailInput = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

function resolveInsideEmailRoot(...segments: string[]) {
  const emailRoot = path.resolve(process.cwd(), serverEnv.emailFileRoot);
  const candidate = path.resolve(emailRoot, ...segments);

  if (candidate !== emailRoot && !candidate.startsWith(`${emailRoot}${path.sep}`)) {
    throw new AppError({
      message: "Caminho de e-mail fora do diretório permitido.",
      code: "EMAIL_PATH_OUTSIDE_ROOT",
      statusCode: 400
    });
  }

  return candidate;
}

async function writeEmailToFile(input: SendEmailInput) {
  const folderPath = resolveInsideEmailRoot();
  await mkdir(folderPath, { recursive: true });

  const payload = {
    to: input.to,
    subject: input.subject,
    text: input.text,
    html: input.html,
    generatedAt: new Date().toISOString()
  };

  const fileName = `${Date.now()}-${randomUUID()}.json`;
  const filePath = resolveInsideEmailRoot(fileName);

  await writeFile(filePath, JSON.stringify(payload, null, 2), "utf8");

  emailLogger.info("Stored e-mail in local file outbox.", {
    to: input.to,
    subject: input.subject,
    filePath
  });
}

async function sendEmailWithSmtp(input: SendEmailInput) {
  if (
    !serverEnv.emailFrom ||
    !serverEnv.smtpHost ||
    !serverEnv.smtpUser ||
    !serverEnv.smtpPassword
  ) {
    throw new AppError({
      message: "A entrega de e-mail não está configurada para este ambiente.",
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      statusCode: 503
    });
  }

  const transporter = nodemailer.createTransport({
    host: serverEnv.smtpHost,
    port: serverEnv.SMTP_PORT,
    secure: serverEnv.SMTP_SECURE,
    connectionTimeout: 10000,
    greetingTimeout: 10000,
    socketTimeout: 20000,
    auth: {
      user: serverEnv.smtpUser,
      pass: serverEnv.smtpPassword
    }
  });

  try {
    await transporter.verify();

    await transporter.sendMail({
      from: serverEnv.emailFrom,
      to: input.to,
      subject: input.subject,
      text: input.text,
      html: input.html
    });
  } catch (error) {
    const smtpError = error as {
      code?: string;
      command?: string;
      responseCode?: number;
      response?: string;
      message?: string;
    };

    emailLogger.error("SMTP delivery failed.", {
      code: smtpError.code,
      command: smtpError.command,
      responseCode: smtpError.responseCode,
      response: smtpError.response,
      message: smtpError.message
    });

    throw new AppError({
      message:
        "Falha no SMTP. Verifique host, porta, usuário, senha de app e remetente configurados no ambiente.",
      code: "EMAIL_SMTP_DELIVERY_FAILED",
      statusCode: 502,
      exposeMessage: true,
      details: {
        code: smtpError.code,
        command: smtpError.command,
        responseCode: smtpError.responseCode
      }
    });
  }

  emailLogger.info("Sent e-mail via SMTP.", {
    to: input.to,
    subject: input.subject
  });
}

export async function sendEmail(input: SendEmailInput) {
  if (serverEnv.EMAIL_DELIVERY_MODE === "smtp") {
    await sendEmailWithSmtp(input);
    return;
  }

  if (serverEnv.NODE_ENV === "production") {
    throw new AppError({
      message:
        "A entrega de e-mail precisa ser configurada por SMTP antes de liberar o cadastro em produção.",
      code: "EMAIL_DELIVERY_NOT_CONFIGURED",
      statusCode: 503
    });
  }

  await writeEmailToFile(input);
}
