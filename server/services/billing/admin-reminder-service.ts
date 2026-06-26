import { prisma } from "@/server/db";
import { logger } from "@/server/logging/logger";
import { sendEmail } from "@/server/notifications/email/email-service";

const billingLogger = logger.child({ scope: "billing/admin-reminder" });

const REMINDER_DAYS_BEFORE = [30, 15, 7, 3, 1];

export type BillingReminderResult = {
  checked: number;
  remindersSent: number;
  errors: string[];
};

/**
 * Check contracts with upcoming payment schedules and send reminders.
 * Run daily via cron.
 */
export async function sendBillingReminders(): Promise<BillingReminderResult> {
  const result: BillingReminderResult = { checked: 0, remindersSent: 0, errors: [] };

  const now = new Date();

  for (const daysBefore of REMINDER_DAYS_BEFORE) {
    const targetDate = new Date(now.getTime() + daysBefore * 24 * 60 * 60 * 1000);
    const startOfDay = new Date(targetDate.getFullYear(), targetDate.getMonth(), targetDate.getDate());
    const endOfDay = new Date(startOfDay.getTime() + 24 * 60 * 60 * 1000);

    const upcomingPayments = await prisma.paymentSchedule.findMany({
      where: {
        status: "PENDING",
        dueDate: { gte: startOfDay, lt: endOfDay },
      },
      include: {
        contract: {
          include: {
            opportunity: { select: { id: true, caseName: true, agency: true } },
            user: { select: { id: true, email: true, name: true } },
          },
        },
      },
    });

    result.checked += upcomingPayments.length;

    for (const payment of upcomingPayments) {
      try {
        const user = payment.contract.user;
        if (!user?.email) continue;

        const contract = payment.contract;
        const opportunity = contract.opportunity;
        const value = payment.valueCents
          ? `R$ ${(payment.valueCents / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
          : "a definir";

        const subject = daysBefore <= 3
          ? `⚠️ URGENTE: Pagamento vence em ${daysBefore} dia(s) — ${opportunity?.caseName ?? "Contrato"}`
          : `Pagamento vence em ${daysBefore} dias — ${opportunity?.caseName ?? "Contrato"}`;

        const html = buildReminderHtml({
          userName: user.name ?? "Usuário",
          contractNumber: contract.contractNumber ?? "N/A",
          opportunityName: opportunity?.caseName ?? "Contrato",
          agency: opportunity?.agency ?? "Órgão não informado",
          value,
          dueDate: payment.dueDate?.toLocaleDateString("pt-BR") ?? "Data não definida",
          daysBefore,
          installmentNumber: payment.installmentNumber,
        });

        await sendEmail({
          to: user.email,
          subject,
          html,
          text: `Pagamento de ${value} vence em ${daysBefore} dia(s) (${payment.dueDate?.toLocaleDateString("pt-BR")}). Contrato: ${contract.contractNumber ?? "N/A"}.`,
        });

        result.remindersSent++;
        billingLogger.info("Billing reminder sent", {
          userId: user.id,
          contractId: contract.id,
          daysBefore,
          value,
        });
      } catch (error) {
        const msg = error instanceof Error ? error.message : String(error);
        result.errors.push(msg);
        billingLogger.error("Failed to send billing reminder", { error: msg });
      }
    }
  }

  billingLogger.info("Billing reminders completed", result);
  return result;
}

function buildReminderHtml(input: {
  userName: string;
  contractNumber: string;
  opportunityName: string;
  agency: string;
  value: string;
  dueDate: string;
  daysBefore: number;
  installmentNumber?: number | null;
}): string {
  const urgencyColor = input.daysBefore <= 3 ? "#DC2626" : input.daysBefore <= 7 ? "#D97706" : "#2563EB";
  const urgencyLabel = input.daysBefore <= 3 ? "URGENTE" : input.daysBefore <= 7 ? "Atenção" : "Lembrete";
  const installmentLabel = input.installmentNumber
    ? `Parcela ${input.installmentNumber}`
    : "";

  return `
<!DOCTYPE html>
<html>
<head><meta charset="utf-8"></head>
<body style="margin:0;padding:0;background:#f8fafc;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;">
  <div style="max-width:600px;margin:0 auto;padding:32px 24px;">
    <div style="background:${urgencyColor};color:white;padding:12px 20px;border-radius:8px 8px 0 0;font-size:13px;font-weight:600;letter-spacing:0.05em;">
      ${urgencyLabel}
    </div>
    <div style="background:white;border:1px solid #e2e8f0;border-top:none;padding:32px;border-radius:0 0 8px 8px;">
      <p style="margin:0 0 16px;color:#334155;">Olá ${input.userName},</p>
      <p style="margin:0 0 24px;color:#334155;">
        Um pagamento do contrato <strong>${input.contractNumber}</strong> vence em
        <strong style="color:${urgencyColor}">${input.daysBefore} dia(s)</strong>.
      </p>

      <table style="width:100%;border-collapse:collapse;margin-bottom:24px;">
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;color:#64748b;font-size:13px;">Oportunidade</td>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;font-weight:500;">${input.opportunityName}</td>
        </tr>
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;color:#64748b;font-size:13px;">Órgão</td>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;font-weight:500;">${input.agency}</td>
        </tr>
        ${installmentLabel ? `
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;color:#64748b;font-size:13px;">Parcela</td>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;font-weight:500;">${installmentLabel}</td>
        </tr>` : ""}
        <tr>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;color:#64748b;font-size:13px;">Valor</td>
          <td style="padding:8px 12px;border-bottom:1px solid #f1f5f9;font-weight:600;font-size:16px;">${input.value}</td>
        </tr>
        <tr>
          <td style="padding:8px 12px;color:#64748b;font-size:13px;">Vencimento</td>
          <td style="padding:8px 12px;font-weight:500;">${input.dueDate}</td>
        </tr>
      </table>

      <a href="${process.env.NEXT_PUBLIC_APP_URL ?? "https://app.licitacheck.com.br"}/contracts"
         style="display:inline-block;background:#0ea5e9;color:white;padding:10px 24px;border-radius:6px;text-decoration:none;font-weight:500;font-size:14px;">
        Ver contratos
      </a>
    </div>
    <p style="margin:16px 0 0;font-size:11px;color:#94a3b8;text-align:center;">
      LicitaCheck — Gestão inteligente de licitações
    </p>
  </div>
</body>
</html>`;
}
