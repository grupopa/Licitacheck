import { connectToWhatsApp, sendMonitoringAlert, isWaConnected } from '../baileys-service';
import { prisma } from '@/server/db';

const POLL_INTERVAL_MS = 5000; // Checa o banco a cada 5 segundos

function resolveRecipientPhone(input: { whatsappNumber: string | null; phone: string | null }) {
  return input.whatsappNumber ?? input.phone;
}

async function startDaemon() {
  console.log('[WhatsApp Daemon] Iniciando serviço contínuo nativo...');
  await connectToWhatsApp();

  // Fila de processamento
  setInterval(async () => {
    if (!isWaConnected) return; // Aguarda conectar ou ler o QR Code

    try {
      const pendingAlerts = await prisma.monitoringAlertDelivery.findMany({
        where: { channel: 'WHATSAPP', status: 'QUEUED' },
        take: 5,
        include: {
          user: {
            select: {
              whatsappNumber: true,
              phone: true
            }
          },
          monitoringEvent: {
            select: {
              message: true
            }
          }
        }
      });

      for (const alert of pendingAlerts) {
        try {
          const recipientPhone = resolveRecipientPhone(alert.user);
          if (!recipientPhone) {
            throw new Error(`Destino WhatsApp não configurado para userId=${alert.userId}.`);
          }

          await sendMonitoringAlert(recipientPhone, alert.monitoringEvent.message);
          
          await prisma.monitoringAlertDelivery.update({
            where: { id: alert.id },
            data: { status: 'SENT', sentAt: new Date() }
          });
          console.log(`[WhatsApp Daemon] Alerta enviado com sucesso para ${recipientPhone}`);
        } catch (deliveryError) {
          console.error(`[WhatsApp Daemon] Falha ao enviar alerta ${alert.id}:`, deliveryError);
          await prisma.monitoringAlertDelivery.update({
            where: { id: alert.id },
            data: {
              status: 'FAILED',
              responseJson: {
                error:
                  deliveryError instanceof Error
                    ? deliveryError.message
                    : 'Falha desconhecida no envio WhatsApp.'
              }
            } // Marca como erro para evitar loop infinito
          });
        }
      }
    } catch (error) {
      console.error('[WhatsApp Daemon] Erro processando fila:', error);
    }
  }, POLL_INTERVAL_MS);
}

startDaemon();