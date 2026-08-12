"use client";

import { useEffect, useState } from "react";
import { Check, Loader2 } from "lucide-react";
import QRCode from "react-qr-code";

type WhatsAppStatus = {
  connected: boolean;
  qrCode: string | null;
  message?: string;
};

export function WhatsAppQrScanner() {
  const [status, setStatus] = useState<WhatsAppStatus | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchStatus = async () => {
      try {
        const res = await fetch("/api/admin/whatsapp/status");
        const data = await res.json();
        setStatus(data);
      } catch (error) {
        console.error("Erro ao buscar status do WhatsApp", error);
      } finally {
        setLoading(false);
      }
    };

    void fetchStatus();
    
    // Faz uma checagem a cada 3 segundos para atualizar o QR Code ou sumir com ele quando conectar
    const interval = setInterval(fetchStatus, 3000);
    return () => clearInterval(interval);
  }, []);

  if (loading) {
    return <div role="status" aria-live="polite" className="p-6 border rounded-md text-center text-muted-foreground">Carregando status do WhatsApp...</div>;
  }

  if (status?.connected) {
    return (
      <div role="status" aria-live="polite" className="p-6 border border-green-200 bg-green-50 rounded-md text-center flex flex-col items-center">
        <div className="h-12 w-12 bg-green-100 text-green-600 rounded-full flex items-center justify-center mb-3">
          <Check className="h-6 w-6" aria-hidden="true" />
        </div>
        <h3 className="text-lg font-semibold text-green-800">WhatsApp Conectado!</h3>
        <p className="text-green-600 text-sm mt-1">O robô está rodando em background e enviando os alertas do monitoramento.</p>
      </div>
    );
  }

  return (
    <div className="p-6 border rounded-md max-w-sm flex flex-col items-center bg-background shadow-sm">
      <h3 className="text-lg font-semibold mb-2 text-foreground">Conectar WhatsApp</h3>
      
      {status?.qrCode ? (
        <div className="flex flex-col items-center space-y-4">
          <p className="text-sm text-muted-foreground text-center">
            Abra o WhatsApp no celular, vá em <strong>Aparelhos Conectados</strong> e escaneie o código:
          </p>
          <div className="bg-background p-2 rounded-lg border">
            <QRCode value={status.qrCode} size={220} />
          </div>
        </div>
      ) : (
        <div className="flex flex-col items-center space-y-4 py-8">
          <Loader2 className="h-8 w-8 animate-spin text-muted-foreground" aria-hidden="true" />
          <p className="text-sm text-muted-foreground text-center">
            Iniciando serviço e aguardando QR Code...<br/>
            Isso pode levar alguns segundos.
          </p>
        </div>
      )}
    </div>
  );
}
