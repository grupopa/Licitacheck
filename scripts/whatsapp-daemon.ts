import { connectToWhatsApp, isWaConnected } from '../baileys-service';

const POLL_INTERVAL_MS = 5000;

async function startDaemon() {
  console.log('[WhatsApp Daemon] Iniciando serviço contínuo nativo...');
  await connectToWhatsApp();

  // Queue processing disabled: monitoringAlertDelivery model no longer exists.
  // WhatsApp messages are now sent directly via sendMonitoringAlert().
  setInterval(async () => {
    if (!isWaConnected) return;
    // No-op: queue-based delivery removed. See sendMonitoringAlert() for direct sends.
  }, POLL_INTERVAL_MS);
}

startDaemon().catch((error) => {
  console.error('[WhatsApp Daemon] Falha fatal ao iniciar:', error);
  process.exit(1);
});
