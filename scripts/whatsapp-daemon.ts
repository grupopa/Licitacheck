import { connectToWhatsApp, sendMonitoringAlert, isWaConnected } from '../baileys-service';
import { prisma } from '@/server/db';

const POLL_INTERVAL_MS = 5000; // Checa o banco a cada 5 segundos

async function startDaemon() {
  console.log('[WhatsApp Daemon] Iniciando serviço contínuo nativo...');
  await connectToWhatsApp();

  // Fila de processamento
  setInterval(async () => {
    if (!isWaConnected) return; // Aguarda conectar ou ler o QR Code

    try {
      const pendingAlerts = await prisma.monitoringAlertDelivery.findMany({
        where: { channel: 'WHATSAPP', status: 'PENDING' },
        take: 5
      });

      for (const alert of pendingAlerts) {
        try {
          await sendMonitoringAlert(alert.recipientPhone, alert.message);
          
          await prisma.monitoringAlertDelivery.update({
            where: { id: alert.id },
            data: { status: 'DELIVERED', deliveredAt: new Date() }
          });
          console.log(`[WhatsApp Daemon] Alerta enviado com sucesso para ${alert.recipientPhone}`);
        } catch (deliveryError) {
          console.error(`[WhatsApp Daemon] Falha ao enviar alerta ${alert.id}:`, deliveryError);
          await prisma.monitoringAlertDelivery.update({
            where: { id: alert.id },
            data: { status: 'FAILED' } // Marca como erro para evitar loop infinito
          });
        }
      }
    } catch (error) {
      console.error('[WhatsApp Daemon] Erro processando fila:', error);
    }
  }, POLL_INTERVAL_MS);
}

startDaemon();