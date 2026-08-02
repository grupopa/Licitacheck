import { NextResponse } from "next/server";
import { z } from "zod";

import { publicContactEmail, publicWhatsappDisplay } from "@/lib/public-contact";
import { logger } from "@/server/infra/logging/logger";
import { sendEmail } from "@/server/infra/notifications/email/email-service";

const contactLogger = logger.child({
  route: "POST /api/contact"
});

const contactSchema = z.object({
  name: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(180),
  phone: z.string().trim().max(40).optional(),
  company: z.string().trim().max(160).optional(),
  subject: z.string().trim().min(3).max(120),
  message: z.string().trim().min(10).max(4000),
  website: z.string().trim().max(0).optional()
});

export async function POST(request: Request) {
  const redirectUrl = new URL("/contato", request.url);

  try {
    const formData = await request.formData();
    const payload = contactSchema.parse({
      name: formData.get("name"),
      email: formData.get("email"),
      phone: formData.get("phone") ?? "",
      company: formData.get("company") ?? "",
      subject: formData.get("subject"),
      message: formData.get("message"),
      website: formData.get("website") ?? ""
    });

    const phone = payload.phone?.trim() || "Não informado";
    const company = payload.company?.trim() || "Não informada";
    const text = [
      "Novo contato pelo site LicitaCheck",
      "",
      `Nome: ${payload.name}`,
      `E-mail: ${payload.email}`,
      `Telefone/WhatsApp: ${phone}`,
      `Empresa: ${company}`,
      `Assunto: ${payload.subject}`,
      "",
      "Mensagem:",
      payload.message,
      "",
      `WhatsApp público do LicitaCheck: ${publicWhatsappDisplay}`
    ].join("\n");

    await sendEmail({
      to: publicContactEmail,
      subject: `Contato LicitaCheck: ${payload.subject}`,
      text,
      html: `
        <div style="font-family:Arial,sans-serif;color:#0f172a;line-height:1.6">
          <h2>Novo contato pelo site LicitaCheck</h2>
          <p><strong>Nome:</strong> ${escapeHtml(payload.name)}</p>
          <p><strong>E-mail:</strong> ${escapeHtml(payload.email)}</p>
          <p><strong>Telefone/WhatsApp:</strong> ${escapeHtml(phone)}</p>
          <p><strong>Empresa:</strong> ${escapeHtml(company)}</p>
          <p><strong>Assunto:</strong> ${escapeHtml(payload.subject)}</p>
          <hr />
          <p>${escapeHtml(payload.message).replaceAll("\n", "<br />")}</p>
        </div>
      `
    });

    redirectUrl.searchParams.set("sent", "1");
    return NextResponse.redirect(redirectUrl, 303);
  } catch (error) {
    contactLogger.warn("Contact form submission failed.", { error });
    redirectUrl.searchParams.set("error", "1");
    return NextResponse.redirect(redirectUrl, 303);
  }
}

function escapeHtml(value: string) {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}
