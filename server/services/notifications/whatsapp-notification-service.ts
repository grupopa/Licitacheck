/**
 * Serviço de Notificações WhatsApp
 * 
 * Gerencia o envio de alertas de oportunidades via WhatsApp Business
 * 
 * NOTA: Este serviço requer Prisma migration para adicionar os models:
 * NotificationLog, NotificationQueue ao schema.prisma
 */

import { prisma as prismaClient } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { createWhatsAppClient } from "@/server/infra/clients/whatsapp/whatsapp-client";
import { formatCurrencyBRL } from "@/lib/format";

const notificationLogger = logger.child({ scope: "whatsapp-notifications" });

// Cast para any até que os models sejam adicionados ao Prisma schema
const prisma = prismaClient as any;

export interface WhatsAppNotificationPreferences {
  userId: string;
  phoneNumber: string;
  enabled: boolean;
  minValue?: number;
  maxValue?: number;
  states?: string[];
  keywords?: string[];
  sectors?: string[];
}

/**
 * Envia notificação de nova oportunidade relevante
 */
export async function sendOpportunityAlert(
  phoneNumber: string,
  opportunity: {
    id: string;
    title: string;
    agency: string;
    value?: number;
    deadline?: Date;
    url: string;
    score?: number;
  }
): Promise<boolean> {
  const client = createWhatsAppClient();
  if (!client) {
    notificationLogger.warn("Cliente WhatsApp não configurado");
    return false;
  }

  const message = formatOpportunityMessage(opportunity);

  try {
    const result = await client.sendText(phoneNumber, message);
    
    if (result.success) {
      await prisma.notificationLog.create({
        data: {
          type: "WHATSAPP",
          recipient: phoneNumber,
          subject: "Nova Oportunidade",
          content: message,
          status: "SENT",
          sentAt: new Date(),
        },
      });
    }

    return result.success;
  } catch (error) {
    notificationLogger.error("Erro ao enviar alerta WhatsApp", {
      error: error instanceof Error ? error.message : "unknown",
      phoneNumber,
      opportunityId: opportunity.id,
    });
    return false;
  }
}

/**
 * Formata mensagem de oportunidade para WhatsApp
 */
function formatOpportunityMessage(opportunity: {
  title: string;
  agency: string;
  value?: number;
  deadline?: Date;
  url: string;
  score?: number;
}): string {
  let message = `🚨 *NOVA OPORTUNIDADE*\n\n`;
  
  if (opportunity.score && opportunity.score >= 8) {
    message += `⭐ *Score: ${opportunity.score.toFixed(1)}/10* (Alta relevância)\n\n`;
  }
  
  message += `📋 ${opportunity.title}\n\n`;
  message += `🏛️ *Órgão:* ${opportunity.agency}\n`;
  
  if (opportunity.value) {
    message += `💰 *Valor:* ${formatCurrencyBRL(opportunity.value)}\n`;
  }
  
  if (opportunity.deadline) {
    const daysRemaining = Math.ceil(
      (opportunity.deadline.getTime() - Date.now()) / (1000 * 60 * 60 * 24)
    );
    message += `📅 *Prazo:* ${opportunity.deadline.toLocaleDateString("pt-BR")} (${daysRemaining} dias)\n`;
  }
  
  message += `\n🔗 ${opportunity.url}`;
  
  return message;
}

/**
 * Envia resumo diário de oportunidades
 */
export async function sendDailyDigest(
  phoneNumber: string,
  opportunities: Array<{
    title: string;
    agency: string;
    value?: number;
    score?: number;
  }>
): Promise<boolean> {
  const client = createWhatsAppClient();
  if (!client) return false;

  const count = opportunities.length;
  if (count === 0) return true;

  let message = `📊 *RESUMO DIÁRIO*\n\n`;
  message += `Encontramos *${count}* ${count === 1 ? "oportunidade" : "oportunidades"} relevantes hoje:\n\n`;

  const topOpportunities = opportunities
    .sort((a, b) => (b.score || 0) - (a.score || 0))
    .slice(0, 5);

  topOpportunities.forEach((opp, index) => {
    message += `${index + 1}. ${opp.title.substring(0, 60)}${opp.title.length > 60 ? "..." : ""}\n`;
    if (opp.value) {
      message += `   💰 ${formatCurrencyBRL(opp.value)}\n`;
    }
    if (opp.score) {
      message += `   ⭐ ${opp.score.toFixed(1)}/10\n`;
    }
    message += `\n`;
  });

  if (count > 5) {
    message += `... e mais ${count - 5} ${count - 5 === 1 ? "oportunidade" : "oportunidades"}.\n\n`;
  }

  message += `Acesse o painel para ver todas: https://app.licitacheck.com.br/radar`;

  try {
    const result = await client.sendText(phoneNumber, message);
    return result.success;
  } catch (error) {
    notificationLogger.error("Erro ao enviar resumo diário", {
      error: error instanceof Error ? error.message : "unknown",
      phoneNumber,
    });
    return false;
  }
}

/**
 * Busca usuários elegíveis para notificação de uma oportunidade
 */
export async function findEligibleUsersForNotification(opportunity: {
  state?: string;
  estimatedValue?: number;
  description: string;
  sector?: string;
}): Promise<Array<{ userId: string; phoneNumber: string }>> {
  try {
    const users = await prismaClient.user.findMany({
      where: {
        whatsappOptIn: true,
        whatsappNumber: { not: null },
      },
      select: {
        id: true,
        whatsappNumber: true,
      },
    });

    return users
      .filter((user: any) => user.whatsappNumber != null)
      .map((user: any) => ({
        userId: user.id,
        phoneNumber: user.whatsappNumber!,
      }));
  } catch (error) {
    notificationLogger.error("Erro ao buscar usuários elegíveis", {
      error: error instanceof Error ? error.message : "unknown",
    });
    return [];
  }
}

/**
 * Processa fila de notificações WhatsApp
 */
export async function processWhatsAppNotificationQueue(): Promise<{
  sent: number;
  failed: number;
}> {
  let sent = 0;
  let failed = 0;

  try {
    const pendingNotifications = await prisma.notificationQueue.findMany({
      where: {
        type: "WHATSAPP",
        status: "PENDING",
        scheduledFor: {
          lte: new Date(),
        },
      },
      take: 50,
      orderBy: {
        scheduledFor: "asc",
      },
    });

    for (const notification of pendingNotifications) {
      const success = await sendOpportunityAlert(
        notification.recipient,
        notification.data as any
      );

      if (success) {
        sent++;
        await prisma.notificationQueue.update({
          where: { id: notification.id },
          data: {
            status: "SENT",
            sentAt: new Date(),
          },
        });
      } else {
        failed++;
        await prisma.notificationQueue.update({
          where: { id: notification.id },
          data: {
            status: "FAILED",
            attempts: { increment: 1 },
          },
        });
      }

      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  } catch (error) {
    notificationLogger.error("Erro ao processar fila de notificações", {
      error: error instanceof Error ? error.message : "unknown",
    });
  }

  return { sent, failed };
}
