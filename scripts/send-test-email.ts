import { serverEnv } from "@/server/config/env";
import { AppError } from "@/server/errors/app-error";
import { sendEmail } from "@/server/infra/notifications/email/email-service";

const subject = "Teste de envio Licitacheck";

function readArg(name: string) {
  const prefix = `--${name}=`;
  return process.argv.find((argument) => argument.startsWith(prefix))?.slice(prefix.length);
}

function normalizeRecipient(value: string | undefined) {
  const raw = String(value ?? "").trim();
  const mailtoMatch = raw.match(/^\[?([^()[\]\s]+@[^()[\]\s]+)\]?\(mailto:[^)]+\)$/i);
  const normalized = (mailtoMatch?.[1] ?? raw.replace(/^mailto:/i, "")).trim();

  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(normalized)) {
    throw new AppError({
      message: "Informe um e-mail valido com --to=destino@dominio.com.",
      code: "EMAIL_TEST_RECIPIENT_INVALID",
      statusCode: 400,
      exposeMessage: true
    });
  }

  return normalized;
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function buildTestEmail(to: string) {
  const sentAt = new Date();
  const formattedSentAt = new Intl.DateTimeFormat("pt-BR", {
    dateStyle: "full",
    timeStyle: "long",
    timeZone: "America/Sao_Paulo"
  }).format(sentAt);
  const appUrl = serverEnv.APP_BASE_URL;
  const from = serverEnv.emailFrom ?? serverEnv.EMAIL_FROM ?? "Nao configurado";
  const environment = serverEnv.NODE_ENV;

  const text = [
    "Teste de envio Licitacheck",
    "",
    `Este e-mail foi enviado para validar a infraestrutura real de e-mail da Licitacheck.`,
    `Data e hora do envio: ${formattedSentAt}`,
    `Ambiente atual: ${environment}`,
    `Remetente configurado: ${from}`,
    "",
    "Se voce recebeu esta mensagem, o provedor de e-mail configurado esta ativo.",
    "",
    `Abrir Licitacheck: ${appUrl}`
  ].join("\n");

  const html = `<!doctype html>
<html lang="pt-BR">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>${escapeHtml(subject)}</title>
  </head>
  <body style="margin:0;background:#f4f6f8;font-family:Arial,Helvetica,sans-serif;color:#17202a;">
    <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f8;padding:32px 16px;">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="max-width:640px;background:#ffffff;border:1px solid #dde3ea;border-radius:8px;overflow:hidden;">
            <tr>
              <td style="padding:28px 32px 8px;">
                <p style="margin:0 0 8px;color:#52616f;font-size:13px;text-transform:uppercase;letter-spacing:.04em;">Licitacheck</p>
                <h1 style="margin:0;color:#111827;font-size:24px;line-height:1.25;">Este e-mail confirma um teste de envio</h1>
              </td>
            </tr>
            <tr>
              <td style="padding:8px 32px 24px;">
                <p style="margin:0 0 18px;font-size:16px;line-height:1.55;color:#374151;">
                  A infraestrutura de e-mail configurada para a Licitacheck respondeu ao envio deste teste.
                </p>
                <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;margin:0 0 22px;">
                  <tr>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#52616f;width:190px;">Data e hora do envio</td>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#111827;">${escapeHtml(formattedSentAt)}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#52616f;">Ambiente atual</td>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#111827;">${escapeHtml(environment)}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#52616f;">Remetente configurado</td>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#111827;">${escapeHtml(from)}</td>
                  </tr>
                  <tr>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#52616f;">Destinatario</td>
                    <td style="padding:10px 0;border-top:1px solid #edf1f5;color:#111827;">${escapeHtml(to)}</td>
                  </tr>
                </table>
                <a href="${escapeHtml(appUrl)}" style="display:inline-block;background:#165dff;color:#ffffff;text-decoration:none;font-weight:700;border-radius:6px;padding:12px 18px;">Abrir Licitacheck</a>
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;

  return {
    subject,
    text,
    html
  };
}

async function main() {
  const to = normalizeRecipient(readArg("to"));
  const email = buildTestEmail(to);

  console.info("[email:test] sending", {
    to,
    providerMode: serverEnv.EMAIL_DELIVERY_MODE,
    from: serverEnv.emailFrom ?? serverEnv.EMAIL_FROM ?? null,
    subject: email.subject
  });

  const result = await sendEmail({
    to,
    subject: email.subject,
    text: email.text,
    html: email.html
  });

  console.info("[email:test] sent", {
    to,
    provider: result.provider,
    subject: email.subject,
    messageId: result.messageId ?? null,
    accepted: result.accepted ?? [],
    rejected: result.rejected ?? [],
    result
  });
}

main().catch((error) => {
  const appError = error instanceof AppError ? error : null;
  console.error("[email:test] failed", {
    code: appError?.code ?? "EMAIL_TEST_FAILED",
    message: error instanceof Error ? error.message : String(error),
    details: appError?.details
  });
  process.exitCode = 1;
});
