import { NextResponse } from 'next/server';
import path from 'node:path';
import fs from 'node:fs/promises';

export async function GET() {
  // Recupera o estado a partir do arquivo persistido pelo WhatsApp Daemon
  const baseStorageDir = process.env.LOCAL_STORAGE_DIR?.trim() || path.resolve(process.cwd(), './storage/uploads');
  const qrCodeFile = path.join(baseStorageDir, 'baileys_qr.json');

  try {
    const data = await fs.readFile(qrCodeFile, 'utf-8');
    return NextResponse.json(JSON.parse(data));
  } catch (error) {
    return NextResponse.json({ connected: false, qrCode: null, message: 'Aguardando inicialização do serviço.' });
  }
}