import { makeWASocket, useMultiFileAuthState, DisconnectReason, fetchLatestBaileysVersion } from '@whiskeysockets/baileys';
import * as qrcode from 'qrcode-terminal';
import path from 'path';

export class WhatsAppService {
  private sock: any;
  private readonly authFolder: string;
  private isConnected = false;

  constructor() {
    this.authFolder = path.join(process.cwd(), 'data', 'baileys_auth_info');
  }

  async initialize(): Promise<void> {
    const { state, saveCreds } = await useMultiFileAuthState(this.authFolder);
    const { version, isLatest } = await fetchLatestBaileysVersion();
    console.log('[WhatsApp] Using WA version', version.join('.'), 'isLatest:', isLatest);

    this.sock = makeWASocket({
      version,
      auth: state,
      printQRInTerminal: false,
    });

    this.sock.ev.on('connection.update', (update: any) => {
      const { connection, lastDisconnect, qr } = update;

      if (qr) {
        console.log('[WhatsApp] Escaneie o QR Code abaixo com seu celular:');
        qrcode.generate(qr, { small: true });
      }

      if (connection === 'close') {
        const shouldReconnect =
          (lastDisconnect?.error as any)?.output?.statusCode !== DisconnectReason.loggedOut;
        console.log('[WhatsApp] Conexao fechada. Motivo:', lastDisconnect?.error);
        
        this.isConnected = false;

        if (shouldReconnect) {
          console.log('[WhatsApp] Reconectando...');
          this.initialize();
        } else {
          console.log('[WhatsApp] Sessao encerrada. Apague a pasta data/baileys_auth_info para gerar um novo QR Code.');
        }
      } else if (connection === 'open') {
        console.log('[WhatsApp] ✅ Conectado com sucesso.');
        this.isConnected = true;
      }
    });

    this.sock.ev.on('creds.update', saveCreds);
  }

  async sendMessage(to: string, message: string): Promise<boolean> {
    if (!this.isConnected) {
      console.error('[WhatsApp] ❌ Erro: WhatsApp nao esta conectado.');
      return false;
    }

    try {
      const jid = to.replace(/\D/g, '') + '@s.whatsapp.net';
      await this.sock.sendMessage(jid, { text: message });
      console.log('[WhatsApp] Mensagem enviada para', to);
      return true;
    } catch (error) {
      console.error('[WhatsApp] Falha ao enviar para', to, ':', error);
      return false;
    }
  }

  getIsConnected(): boolean {
      return this.isConnected;
  }
}

export const whatsappService = new WhatsAppService();
