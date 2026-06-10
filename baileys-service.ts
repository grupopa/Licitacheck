import path from 'node:path';
import fs from 'node:fs/promises';
import pino from 'pino';
import type { WASocket } from '@whiskeysockets/baileys';

// Mantenha a instância do socket em memória para o worker
export let waSocket: WASocket | null = null;
export let currentQrCode: string | null = null;
export let isWaConnected = false;

// Arquivo compartilhado entre o Daemon e a API do Next.js
const baseStorageDir = process.env.LOCAL_STORAGE_DIR?.trim() || path.resolve(process.cwd(), './storage/uploads');
const qrCodeFile = path.join(baseStorageDir, 'baileys_qr.json');

async function loadBaileys() {
  const baileys = await import('@whiskeysockets/baileys');
  return {
    makeWASocket: baileys.makeWASocket,
    createMultiFileAuthState: baileys.useMultiFileAuthState,
    DisconnectReason: baileys.DisconnectReason
  };
}

export async function connectToWhatsApp() {
  // Define o diretório de estado de autenticação de forma dinâmica.
  // No GCP (ex: Cloud Run), você pode montar um Cloud Storage bucket e
  // apontar a variável LOCAL_STORAGE_DIR para o caminho do volume.
  const authFolder = path.join(baseStorageDir, 'baileys_auth');
  await fs.mkdir(authFolder, { recursive: true });

  const { makeWASocket, createMultiFileAuthState, DisconnectReason } = await loadBaileys();
  const { state, saveCreds } = await createMultiFileAuthState(authFolder);

  const sock = makeWASocket({
    auth: state,
    printQRInTerminal: true, // Útil para gerar o QR code no painel/log da nuvem
    logger: pino({ level: 'silent' }) // Reduz a verbosidade dos logs do Baileys
  });

  sock.ev.on('connection.update', async (update) => {
    const { connection, lastDisconnect, qr } = update;
    
    if (qr) {
      currentQrCode = qr; // Salva o QR Code na memória para exibir na UI do Next.js
      await fs.writeFile(qrCodeFile, JSON.stringify({ connected: false, qrCode: qr })).catch(() => {});
    }
    
    if (connection === 'close') {
      isWaConnected = false;
      currentQrCode = null;
      waSocket = null;
      await fs.writeFile(qrCodeFile, JSON.stringify({ connected: false, qrCode: null })).catch(() => {});

      const disconnectError = lastDisconnect?.error as { output?: { statusCode?: number } } | undefined;
      const shouldReconnect = disconnectError?.output?.statusCode !== DisconnectReason.loggedOut;
      console.log('[WhatsApp] Conexão fechada. Tentando reconectar:', shouldReconnect);
      
      if (shouldReconnect) {
        setTimeout(connectToWhatsApp, 5000); // Backoff de segurança para não engargalar
      }
    } else if (connection === 'open') {
      console.log('[WhatsApp] Conectado e pronto para enviar mensagens!');
      isWaConnected = true;
      currentQrCode = null;
      waSocket = sock;
      await fs.writeFile(qrCodeFile, JSON.stringify({ connected: true, qrCode: null })).catch(() => {});
    }
  });

  // Sempre que a credencial atualizar, salve-a
  sock.ev.on('creds.update', saveCreds);

  return sock;
}

export async function getBaileysStatus() {
  try {
    const data = await fs.readFile(qrCodeFile, 'utf-8');
    return JSON.parse(data) as { connected: boolean; qrCode: string | null; message?: string };
  } catch {
    return {
      connected: isWaConnected,
      qrCode: currentQrCode,
      message: isWaConnected ? 'WhatsApp conectado.' : 'Aguardando inicialização do serviço.'
    };
  }
}

export async function sendMonitoringAlert(phoneNumber: string, message: string) {
  if (!waSocket || !isWaConnected) {
    throw new Error('Socket do WhatsApp não está conectado.');
  }
  
  // O Baileys exige que o número termine com @s.whatsapp.net (ex: 5511999999999@s.whatsapp.net)
  const jid = `${phoneNumber.replace(/\D/g, '')}@s.whatsapp.net`;
  await waSocket.sendMessage(jid, { text: message });
}
