import { sendEmail } from "@/server/infra/notifications/email/email-service";
import { publicCompanyCnpj, publicCompanyName, publicContactEmail } from "@/lib/public-contact";
import { SITE_URL } from "@/lib/site-metadata";
import { logger } from "@/server/infra/logging/logger";

const waitlistEmailLogger = logger.child({ scope: "waitlist-emails" });

// ── Helpers ───────────────────────────────────────────────────────────────────

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function firstName(fullName: string | null) {
  if (!fullName) return "";
  return fullName.trim().split(/\s+/)[0] || "";
}

// ── Shell HTML (email client compatible) ──────────────────────────────────────

function buildShellHtml(content: string, preheader?: string) {
  const preheaderHtml = preheader
    ? `<div style="display:none;max-height:0;overflow:hidden;mso-hide:all;font-size:1px;color:#f8fafc;">${escapeHtml(preheader)}&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;&nbsp;&zwnj;</div>`
    : "";

  return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <meta name="format-detection" content="telephone=no,date=no,address=no,email=no">
</head>
<body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;">
${preheaderHtml}
<table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f1f5f9;">
  <tr><td align="center" style="padding:24px 16px;">
    <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%;background:#ffffff;border-radius:10px;overflow:hidden;border:1px solid #e2e8f0;">
      <tr>
        <td style="background:#0f172a;padding:18px 28px;">
          <table width="100%" cellpadding="0" cellspacing="0" border="0">
            <tr>
              <td>
                <span style="font-family:Arial,Helvetica,sans-serif;font-size:18px;font-weight:700;color:#ffffff;letter-spacing:-0.3px;">LicitaCheck</span>
                <span style="display:inline-block;margin-left:10px;font-size:11px;color:#94a3b8;font-weight:400;vertical-align:middle;">Lista de Espera</span>
              </td>
              <td align="right">
                <span style="font-size:10px;color:#475569;">licitacheck.com.br</span>
              </td>
            </tr>
          </table>
        </td>
      </tr>
      <tr>
        <td style="padding:28px 28px 20px;font-family:Arial,Helvetica,sans-serif;font-size:14px;color:#334155;line-height:1.6;">
          ${content}
        </td>
      </tr>
      <tr>
        <td style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e2e8f0;">
          <p style="margin:0;font-size:11px;color:#94a3b8;line-height:1.6;">© ${new Date().getFullYear()} ${escapeHtml(publicCompanyName)} — CNPJ ${escapeHtml(publicCompanyCnpj)}. Todos os direitos reservados.</p>
        </td>
      </tr>
    </table>
  </td></tr>
</table>
</body>
</html>`;
}

// ── Client confirmation email ─────────────────────────────────────────────────

export async function sendWaitlistConfirmationEmail(input: {
  to: string;
  name: string | null;
  company: string | null;
  position: number;
}) {
  const greetName = firstName(input.name);
  const greet = greetName ? `${escapeHtml(greetName)}, ` : "";
  const companyLine = input.company
    ? `<p style="margin:0 0 4px;"><strong>Empresa:</strong> ${escapeHtml(input.company)}</p>`
    : "";
  const positionLabel = input.position.toLocaleString("pt-BR");

  const content = `
    <h2 style="margin:0 0 8px;font-size:20px;color:#0f172a;">Bem-vindo à lista de espera! 🎉</h2>
    <p style="margin:0 0 16px;">${greet}você foi adicionado à lista de espera do LicitaCheck. Estamos finalizando os últimos detalhes para o lançamento e você será um dos primeiros a ter acesso.</p>

    <div style="background:#f0f9ff;border:1px solid #bae6fd;border-radius:8px;padding:16px 20px;margin:0 0 20px;">
      <p style="margin:0 0 6px;font-size:13px;color:#0369a1;"><strong>Sua posição na fila</strong></p>
      <p style="margin:0;font-size:32px;font-weight:700;color:#0284c7;">#${positionLabel}</p>
      ${companyLine}
    </div>

    <h3 style="margin:0 0 12px;font-size:15px;color:#0f172a;">O que você terá acesso:</h3>
    <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 20px;">
      <tr>
        <td width="28" valign="top" style="padding:0 8px 10px 0;font-size:16px;">🔍</td>
        <td valign="top" style="padding:0 0 10px;font-size:13px;color:#475569;"><strong>Radar de Oportunidades</strong> — Encontre editais aderentes ao perfil da sua empresa automaticamente.</td>
      </tr>
      <tr>
        <td width="28" valign="top" style="padding:0 8px 10px 0;font-size:16px;">📋</td>
        <td valign="top" style="padding:0 0 10px;font-size:13px;color:#475569;"><strong>Análise de Edital</strong> — Objeto, prazos, valor, exigências e riscos em uma só tela.</td>
      </tr>
      <tr>
        <td width="28" valign="top" style="padding:0 8px 10px 0;font-size:16px;">🤖</td>
        <td valign="top" style="padding:0 0 10px;font-size:13px;color:#475569;"><strong>AI LAB</strong> — Tire dúvidas sobre o edital sem precisar ler o documento inteiro.</td>
      </tr>
      <tr>
        <td width="28" valign="top" style="padding:0 8px 10px 0;font-size:16px;">📈</td>
        <td valign="top" style="padding:0 0 10px;font-size:13px;color:#475569;"><strong>Pipeline de Licitações</strong> — Organize tudo em um pipeline com etapas, decisões e próximas ações.</td>
      </tr>
      <tr>
        <td width="28" valign="top" style="padding:0 8px 10px 0;font-size:16px;">📊</td>
        <td valign="top" style="padding:0 0 10px;font-size:13px;color:#475569;"><strong>Análises e Insights</strong> — Dashboards de desempenho para melhoria contínua.</td>
      </tr>
    </table>

    <p style="margin:0 0 20px;font-size:13px;color:#64748b;">Estamos trabalhando para entregar a melhor experiência possível. Enquanto isso, você pode acompanhar as novidades em nosso site.</p>

    <p style="margin:0;">
      <a href="${escapeHtml(SITE_URL)}" style="display:inline-block;padding:12px 24px;border-radius:8px;background:#2563eb;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;">Acessar licitacheck.com.br</a>
    </p>
  `;

  const html = buildShellHtml(
    content,
    `Você está na posição #${positionLabel} na fila de espera do LicitaCheck. Acompanhe sua posição e fique por dentro do lançamento.`
  );

  const text = [
    `Bem-vindo à lista de espera do LicitaCheck!`,
    ``,
    `Sua posição na fila: #${positionLabel}`,
    ``,
    `O que você terá acesso:`,
    `- Radar de Oportunidades — Encontre editais aderentes ao perfil da sua empresa.`,
    `- Análise de Edital — Objeto, prazos, valor, exigências e riscos em uma só tela.`,
    `- AI LAB — Tire dúvidas sobre o edital sem ler o documento inteiro.`,
    `- Pipeline de Licitações — Organize tudo com etapas, decisões e próximas ações.`,
    `- Análises e Insights — Dashboards de desempenho.`,
    ``,
    `Acesse: ${SITE_URL}`,
    ``,
    `© ${new Date().getFullYear()} ${publicCompanyName} — CNPJ ${publicCompanyCnpj}`
  ].join("\n");

  try {
    const result = await sendEmail({
      to: input.to,
      subject: `Bem-vindo à lista de espera — LicitaCheck`,
      html,
      text
    });

    waitlistEmailLogger.info("Waitlist confirmation email sent.", {
      to: input.to,
      position: input.position,
      provider: result.provider
    });

    return result;
  } catch (error) {
    waitlistEmailLogger.warn("Failed to send waitlist confirmation email.", {
      to: input.to,
      error
    });
    return null;
  }
}

// ── Admin notification email ──────────────────────────────────────────────────

export async function sendWaitlistAdminNotification(input: {
  email: string;
  name: string | null;
  company: string | null;
  position: number;
}) {
  const nameLine = input.name ? `${escapeHtml(input.name)}` : "<em>não informado</em>";
  const companyLine = input.company ? `${escapeHtml(input.company)}` : "<em>não informada</em>";
  const positionLabel = input.position.toLocaleString("pt-BR");

  const html = `
    <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.6;">
      <h2 style="margin:0 0 8px;">Nova inscrição na lista de espera</h2>
      <p style="margin:0 0 16px;font-size:13px;color:#64748b;">Alguém se cadastrou na waitlist do LicitaCheck.</p>
      <table width="100%" cellpadding="0" cellspacing="0" border="0" style="margin:0 0 16px;font-size:13px;">
        <tr>
          <td style="padding:6px 12px;background:#f8fafc;border:1px solid #e2e8f0;width:120px;font-weight:600;">Nome</td>
          <td style="padding:6px 12px;background:#ffffff;border:1px solid #e2e8f0;">${nameLine}</td>
        </tr>
        <tr>
          <td style="padding:6px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:600;">E-mail</td>
          <td style="padding:6px 12px;background:#ffffff;border:1px solid #e2e8f0;">${escapeHtml(input.email)}</td>
        </tr>
        <tr>
          <td style="padding:6px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:600;">Empresa</td>
          <td style="padding:6px 12px;background:#ffffff;border:1px solid #e2e8f0;">${companyLine}</td>
        </tr>
        <tr>
          <td style="padding:6px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:600;">Posição</td>
          <td style="padding:6px 12px;background:#ffffff;border:1px solid #e2e8f0;font-weight:700;color:#0284c7;">#${positionLabel}</td>
        </tr>
        <tr>
          <td style="padding:6px 12px;background:#f8fafc;border:1px solid #e2e8f0;font-weight:600;">Data/Hora</td>
          <td style="padding:6px 12px;background:#ffffff;border:1px solid #e2e8f0;">${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}</td>
        </tr>
      </table>
      <p style="margin:0;font-size:12px;color:#94a3b8;">Total na fila: ${input.position} inscritos.</p>
    </div>
  `;

  const text = [
    `Nova inscrição na lista de espera do LicitaCheck`,
    ``,
    `Nome: ${input.name || "não informado"}`,
    `E-mail: ${input.email}`,
    `Empresa: ${input.company || "não informada"}`,
    `Posição: #${positionLabel}`,
    `Data: ${new Date().toLocaleString("pt-BR", { timeZone: "America/Sao_Paulo" })}`,
    ``,
    `Total na fila: ${input.position} inscritos.`
  ].join("\n");

  try {
    const result = await sendEmail({
      to: publicContactEmail,
      subject: `[Waitlist] Nova inscrição #${positionLabel} — ${input.email}`,
      html,
      text
    });

    waitlistEmailLogger.info("Waitlist admin notification sent.", {
      to: publicContactEmail,
      subscriberEmail: input.email,
      position: input.position,
      provider: result.provider
    });

    return result;
  } catch (error) {
    waitlistEmailLogger.warn("Failed to send waitlist admin notification.", {
      subscriberEmail: input.email,
      error
    });
    return null;
  }
}
