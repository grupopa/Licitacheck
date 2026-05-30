import { sendEmail } from "@/server/notifications/email/email-service";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/db";
import { sendAgendaWhatsAppMessage } from "@/server/services/agenda/whatsapp-sender";

const SAO_PAULO_TIME_ZONE = "America/Sao_Paulo";

type ReminderItem = {
  id: string;
  userId: string;
  eventDate: Date;
  title: string;
  agency: string | null;
  location: string | null;
  estimatedValue: number | null;
  radarUrl: string | null;
  officialUrl: string | null;
  user: {
    email: string;
    whatsappNumber: string | null;
    whatsappOptIn: boolean;
    businessProfile: {
      opportunityDigestEmail: string | null;
      dailyOpportunityDigestEnabled: boolean;
      opportunityDigestEnabled: boolean;
    } | null;
  };
};

export async function dispatchAgendaReminders(input?: {
  dryRun?: boolean;
  userId?: string;
  force?: boolean;
}) {
  const window = buildTodayWindow();
  const reminderKey = window.key;
  const items = await prisma.opportunityAgendaItem.findMany({
    where: {
      userId: input?.userId,
      eventDate: {
        gte: window.start,
        lt: window.end
      },
      status: {
        in: ["PLANNED", "IN_PROGRESS", "ANALYZING", "PROPOSAL", "WAITING_SESSION"]
      },
      user: {
        businessProfile: {
          is: {
            OR: [
              {
                dailyOpportunityDigestEnabled: true
              },
              {
                opportunityDigestEnabled: true
              }
            ]
          }
        }
      }
    },
    orderBy: [
      {
        userId: "asc"
      },
      {
        eventDate: "asc"
      }
    ],
    include: {
      user: {
        select: {
          email: true,
          whatsappNumber: true,
          whatsappOptIn: true,
          businessProfile: {
            select: {
              opportunityDigestEmail: true,
              dailyOpportunityDigestEnabled: true,
              opportunityDigestEnabled: true
            }
          }
        }
      }
    }
  });

  const grouped = new Map<string, ReminderItem[]>();
  for (const item of items) {
    grouped.set(item.userId, [...(grouped.get(item.userId) ?? []), item]);
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const userItems of grouped.values()) {
    const first = userItems[0];
    if (!first) {
      continue;
    }

    const existingCount = input?.force
      ? 0
      : await prisma.opportunityAgendaReminderLog.count({
          where: {
            userId: first.userId,
            reminderKey,
            status: "SENT"
          }
        });

    if (existingCount > 0) {
      skipped += userItems.length;
      continue;
    }

    const recipientEmail =
      first.user.businessProfile?.opportunityDigestEmail?.trim() || first.user.email;
    const email = buildAgendaReminderEmail({
      items: userItems,
      reminderKey
    });

    if (!input?.dryRun) {
      try {
        await sendEmail({
          to: recipientEmail,
          subject: email.subject,
          html: email.html,
          text: email.text
        });

        const sentAt = new Date();
        await prisma.$transaction(
          userItems.map((item) =>
            prisma.opportunityAgendaReminderLog.upsert({
              where: {
                userId_agendaItemId_reminderKey: {
                  userId: item.userId,
                  agendaItemId: item.id,
                  reminderKey
                }
              },
              create: {
                userId: item.userId,
                agendaItemId: item.id,
                reminderKey,
                recipientEmail,
                status: "SENT",
                sentAt
              },
              update: {
                recipientEmail,
                status: "SENT",
                sentAt,
                failureReason: null
              }
            })
          )
        );
        sent += userItems.length;
      } catch (error) {
        failed += userItems.length;
        const failureReason = error instanceof Error ? error.message.slice(0, 500) : "Falha desconhecida";
        await prisma.$transaction(
          userItems.map((item) =>
            prisma.opportunityAgendaReminderLog.upsert({
              where: {
                userId_agendaItemId_reminderKey: {
                  userId: item.userId,
                  agendaItemId: item.id,
                  reminderKey
                }
              },
              create: {
                userId: item.userId,
                agendaItemId: item.id,
                reminderKey,
                recipientEmail,
                status: "FAILED",
                failureReason
              },
              update: {
                recipientEmail,
                status: "FAILED",
                sentAt: null,
                failureReason
              }
            })
          )
        );
      }
    } else {
      sent += userItems.length;
    }
  }

  return {
    reminderKey,
    users: grouped.size,
    items: items.length,
    sent,
    skipped,
    failed,
    dryRun: Boolean(input?.dryRun)
  };
}

function buildTodayWindow() {
  const now = new Date();
  const key = new Intl.DateTimeFormat("en-CA", {
    timeZone: SAO_PAULO_TIME_ZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(now);

  const start = new Date(`${key}T03:00:00.000Z`);
  const end = new Date(start);
  end.setUTCDate(end.getUTCDate() + 1);

  return {
    key,
    start,
    end
  };
}

function buildAgendaReminderEmail(input: { items: ReminderItem[]; reminderKey: string }) {
  const itemRows = input.items
    .slice(0, 12)
    .map((item) => {
      const actionUrl = item.radarUrl ?? item.officialUrl ?? "";
      return `
        <tr>
          <td style="padding:14px 0;border-bottom:1px solid #e5e7eb;">
            <div style="font-weight:700;color:#111827;font-size:15px;line-height:1.35;">${escapeHtml(item.title)}</div>
            <div style="margin-top:6px;color:#475569;font-size:13px;">${escapeHtml(formatTime(item.eventDate))} · ${escapeHtml(item.location ?? "Local nao informado")}</div>
            <div style="margin-top:4px;color:#64748b;font-size:13px;">${escapeHtml(item.agency ?? "Orgao nao informado")} · ${escapeHtml(formatCurrency(item.estimatedValue))}</div>
            ${
              actionUrl
                ? `<a href="${escapeHtml(actionUrl)}" style="display:inline-block;margin-top:10px;border-radius:8px;background:#0f172a;color:#ffffff;text-decoration:none;padding:9px 12px;font-size:13px;font-weight:700;">Abrir oportunidade</a>`
                : ""
            }
          </td>
        </tr>`;
    })
    .join("");

  const plural = input.items.length === 1 ? "oportunidade" : "oportunidades";
  const subject = `Agenda LicitaCheck: ${input.items.length} ${plural} para hoje`;
  const html = `
    <div style="font-family:Arial,sans-serif;background:#f8fafc;padding:24px;">
      <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #e5e7eb;border-radius:14px;padding:24px;">
        <div style="font-size:12px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#2563eb;">Agenda LicitaCheck</div>
        <h1 style="margin:8px 0 8px;color:#0f172a;font-size:24px;line-height:1.2;">Oportunidades de hoje</h1>
        <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.5;">Estas licitacoes vencem ou abrem hoje. Priorize as que fazem sentido e mova para proposta com poucos cliques.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">${itemRows}</table>
        <a href="${escapeHtml(buildAgendaUrl())}" style="display:inline-block;margin-top:20px;border-radius:8px;background:#2563eb;color:#ffffff;text-decoration:none;padding:11px 14px;font-size:14px;font-weight:800;">Abrir agenda completa</a>
      </div>
    </div>`;
  const text = [
    "Agenda LicitaCheck - Oportunidades de hoje",
    "",
    ...input.items.map(
      (item) =>
        `${formatTime(item.eventDate)} - ${item.title} - ${item.location ?? "Local nao informado"} - ${item.radarUrl ?? item.officialUrl ?? ""}`
    ),
    "",
    `Agenda: ${buildAgendaUrl()}`
  ].join("\n");

  return {
    subject,
    html,
    text
  };
}

function buildAgendaUrl() {
  return `${serverEnv.APP_BASE_URL.replace(/\/+$/, "")}/agenda`;
}

function formatTime(value: Date) {
  return new Intl.DateTimeFormat("pt-BR", {
    timeZone: SAO_PAULO_TIME_ZONE,
    hour: "2-digit",
    minute: "2-digit"
  }).format(value);
}

function formatCurrency(value: number | null) {
  if (typeof value !== "number" || !Number.isFinite(value)) {
    return "Valor nao informado";
  }

  return new Intl.NumberFormat("pt-BR", {
    style: "currency",
    currency: "BRL"
  }).format(value);
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#039;");
}
export async function dispatchImmediateAgendaReminders(input?: {
  dryRun?: boolean;
  userId?: string;
  force?: boolean;
}) {
  const window = buildNext35MinutesWindow();
  const reminderKeyPrefix = "IMMEDIATE-30MIN";
  
  const items = await prisma.opportunityAgendaItem.findMany({
    where: {
      userId: input?.userId,
      eventDate: {
        gte: window.start,
        lt: window.end
      },
      status: {
        in: ["PLANNED", "IN_PROGRESS", "ANALYZING", "PROPOSAL", "WAITING_SESSION"]
      },
      user: {
        businessProfile: {
          is: {
            OR: [
              { dailyOpportunityDigestEnabled: true },
              { opportunityDigestEnabled: true }
            ]
          }
        }
      }
    },
    orderBy: [{ userId: "asc" }, { eventDate: "asc" }],
    include: {
      user: {
        select: {
          email: true,
          whatsappNumber: true,
          whatsappOptIn: true,
          businessProfile: {
            select: { opportunityDigestEmail: true }
          }
        }
      }
    }
  });

  const grouped = new Map<string, ReminderItem[]>();
  for (const item of items) {
    grouped.set(item.userId, [...(grouped.get(item.userId) ?? []), item as ReminderItem]);
  }

  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const userItems of grouped.values()) {
    const first = userItems[0];
    if (!first) continue;

    // Filter items that have not been sent yet
    const pendingItems = [];
    for (const item of userItems) {
      const reminderKey = `${reminderKeyPrefix}-${item.id}`;
      const existingCount = input?.force
        ? 0
        : await prisma.opportunityAgendaReminderLog.count({
            where: {
              userId: first.userId,
              agendaItemId: item.id,
              reminderKey,
              status: "SENT"
            }
          });
      
      if (existingCount === 0) {
        pendingItems.push(item);
      } else {
        skipped++;
      }
    }

    if (pendingItems.length === 0) {
      continue;
    }

    const recipientEmail = first.user.businessProfile?.opportunityDigestEmail?.trim() || first.user.email;
    const email = buildImmediateAgendaReminderEmail({ items: pendingItems });
    const whatsappData = buildImmediateAgendaWhatsAppMessage({ items: pendingItems });

    if (!input?.dryRun) {
      try {
        await sendEmail({
          to: recipientEmail,
          subject: email.subject,
          html: email.html,
          text: email.text
        });

        if (first.user.whatsappOptIn && first.user.whatsappNumber) {
           await sendAgendaWhatsAppMessage(first.user.whatsappNumber, whatsappData);
        }

        const sentAt = new Date();
        await prisma.$transaction(
          pendingItems.map((item) => {
            const reminderKey = `${reminderKeyPrefix}-${item.id}`;
            return prisma.opportunityAgendaReminderLog.upsert({
              where: {
                userId_agendaItemId_reminderKey: {
                  userId: item.userId,
                  agendaItemId: item.id,
                  reminderKey
                }
              },
              create: {
                userId: item.userId,
                agendaItemId: item.id,
                reminderKey,
                recipientEmail,
                status: "SENT",
                sentAt
              },
              update: {
                recipientEmail,
                status: "SENT",
                sentAt,
                failureReason: null
              }
            })
          })
        );
        sent += pendingItems.length;
      } catch (error) {
        failed += pendingItems.length;
        const failureReason = error instanceof Error ? error.message.slice(0, 500) : "Falha desconhecida";
        await prisma.$transaction(
          pendingItems.map((item) => {
            const reminderKey = `${reminderKeyPrefix}-${item.id}`;
            return prisma.opportunityAgendaReminderLog.upsert({
              where: {
                userId_agendaItemId_reminderKey: {
                  userId: item.userId,
                  agendaItemId: item.id,
                  reminderKey
                }
              },
              create: {
                userId: item.userId,
                agendaItemId: item.id,
                reminderKey,
                recipientEmail,
                status: "FAILED",
                failureReason
              },
              update: {
                recipientEmail,
                status: "FAILED",
                sentAt: null,
                failureReason
              }
            })
          })
        );
      }
    } else {
      sent += pendingItems.length;
    }
  }

  return {
    users: grouped.size,
    items: items.length,
    sent,
    skipped,
    failed,
    dryRun: Boolean(input?.dryRun)
  };
}

function buildNext35MinutesWindow() {
  const now = new Date();
  const start = new Date(now.getTime());
  const end = new Date(now.getTime() + 35 * 60 * 1000); // Now + 35 mins
  return { start, end };
}

function buildImmediateAgendaReminderEmail(input: { items: ReminderItem[] }) {
  const itemRows = input.items
    .slice(0, 12)
    .map((item) => {
      const actionUrl = item.radarUrl ?? item.officialUrl ?? "";
      return `
        <tr>
          <td style="padding:14px 0;border-bottom:1px solid #e5e7eb;">
            <div style="font-weight:700;color:#111827;font-size:15px;line-height:1.35;">${escapeHtml(item.title)}</div>
            <div style="margin-top:6px;color:#cf222e;font-size:13px;font-weight:bold;">🕒 Começa às ${escapeHtml(formatTime(item.eventDate))}</div>
            <div style="margin-top:4px;color:#475569;font-size:13px;">${escapeHtml(item.location ?? "Local nao informado")} · ${escapeHtml(item.agency ?? "Orgao nao informado")}</div>
            ${
              actionUrl
                ? `<a href="${escapeHtml(actionUrl)}" style="display:inline-block;margin-top:10px;border-radius:8px;background:#cf222e;color:#ffffff;text-decoration:none;padding:9px 12px;font-size:13px;font-weight:700;">Acessar Licitação</a>`
                : ""
            }
          </td>
        </tr>`;
    })
    .join("");

  const plural = input.items.length === 1 ? "licitação está" : "licitações estão";
  const subject = `⚠️ Atenção: ${input.items.length} ${plural} prestes a iniciar!`;
  const html = `
    <div style="font-family:Arial,sans-serif;background:#fcfdfd;padding:24px;">
      <div style="max-width:680px;margin:0 auto;background:#ffffff;border:1px solid #fecaca;border-radius:14px;padding:24px;border-top:4px solid #cf222e;">
        <div style="font-size:12px;font-weight:800;letter-spacing:.16em;text-transform:uppercase;color:#cf222e;">Aviso de Agenda - LicitaCheck</div>
        <h1 style="margin:8px 0 8px;color:#0f172a;font-size:24px;line-height:1.2;">Lembrete: Licitação em Breve</h1>
        <p style="margin:0 0 16px;color:#475569;font-size:15px;line-height:1.5;">Separamos este aviso porque você tem envolvimento nas seguintes licitações que **iniciarão em aproximadamente 30 minutos**.</p>
        <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="border-collapse:collapse;">${itemRows}</table>
      </div>
    </div>`;
  const text = [
    "Aviso de Agenda LicitaCheck - Licitação em Breve",
    "",
    ...input.items.map(
      (item) =>
        `${formatTime(item.eventDate)} - ${item.title} - ${item.location ?? "Local nao informado"} - ${item.radarUrl ?? item.officialUrl ?? ""}`
    )
  ].join("\n");

  return { subject, html, text };
}

export function buildImmediateAgendaWhatsAppMessage(input: { items: ReminderItem[] }): string {
  const header = "🔔 *Aviso da Agenda - LicitaCheck*";
  
  if (input.items.length === 1) {
    const item = input.items[0];
    const lines = [
      header,
      "",
      `*A licitação abaixo começará em aproximadamente 30 minutos!*`,
      "",
      `📋 *${item.title}*`,
      `📍 Local: ${item.location ?? "Não informado"}`,
      `🏛 Órgão: ${item.agency ?? "Não informado"}`,
      `🕒 Início da Disputa/Sessão: ${formatTime(item.eventDate)}`,
    ];
    if (item.radarUrl || item.officialUrl) {
      lines.push(`🔗 Acesse: ${item.radarUrl ?? item.officialUrl}`);
    }
    return lines.join("\n");
  }

  const lines = [
    header,
    "",
    `⚠️ ${input.items.length} licitações da sua agenda começarão em aproximadamente *30 minutos*!`,
    ""
  ];

  for (const item of input.items.slice(0, 5)) {
    lines.push(`🔸 *${item.title}* (${formatTime(item.eventDate)} - ${item.location ?? "Local não inf."})`);
  }

  if (input.items.length > 5) {
    lines.push(`\n... e mais ${input.items.length - 5} outras licitações.`);
  }

  lines.push(`\n🔗 ${buildAgendaUrl()}`);
  return lines.join("\n");
}
