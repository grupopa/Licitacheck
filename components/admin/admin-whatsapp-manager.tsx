"use client";

import { useState, useEffect } from "react";
import { Button } from "@/components/ui/button";

type GatewayStatus = "connected" | "disconnected" | "offline" | "not_configured" | "error" | "unknown";

export function AdminWhatsAppManager() {
  const [status, setStatus] = useState<GatewayStatus>("unknown");
  const [number, setNumber] = useState<string | null>(null);
  const [provider, setProvider] = useState<string | null>(null);
  const [webhookUrl, setWebhookUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("Teste de mensagem do LicitaCheck!");
  const [sending, setSending] = useState(false);

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  async function fetchStatus() {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/whatsapp");
      const data = await response.json();
      if (data.ok) {
        setStatus(data.status ?? "unknown");
        setNumber(data.number ?? null);
        setProvider(data.provider ?? null);
        setWebhookUrl(data.webhookUrl ?? null);
      } else {
        feedback("error", data.error ?? "Erro ao consultar status.");
      }
    } catch {
      feedback("error", "Falha na comunicação com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  async function handleTest() {
    if (!testPhone.trim()) {
      feedback("error", "Informe o número de telefone.");
      return;
    }
    setSending(true);
    setMessage(null);
    try {
      const response = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "TEST", phone: testPhone.replace(/\D/g, ""), message: testMessage })
      });
      const data = await response.json();
      if (data.ok) {
        feedback("success", `Mensagem enviada! ID: ${data.messageId ?? "N/A"}`);
      } else {
        feedback("error", data.error ?? "Erro ao enviar mensagem.");
      }
    } catch {
      feedback("error", "Falha na comunicação com o servidor.");
    } finally {
      setSending(false);
    }
  }

  useEffect(() => { fetchStatus(); }, []);

  const statusColor = {
    connected: "bg-emerald-500",
    disconnected: "bg-red-500",
    offline: "bg-gray-500",
    not_configured: "bg-amber-500",
    error: "bg-red-500",
    unknown: "bg-gray-400"
  }[status];

  const statusLabel = {
    connected: "Conectado",
    disconnected: "Desconectado",
    offline: "Gateway offline",
    not_configured: "Não configurado",
    error: "Erro",
    unknown: "Verificando..."
  }[status];

  return (
    <div className="space-y-6 mt-6">
      {/* Status Card */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-3">
            <div className={`h-3 w-3 rounded-full ${statusColor}`} />
            <div>
              <p className="text-sm font-medium text-gray-900 dark:text-gray-100">{statusLabel}</p>
              {number && <p className="text-xs text-gray-500">Número: {number}</p>}
            </div>
          </div>
          <Button variant="outline" size="sm" onClick={fetchStatus} disabled={loading}>
            {loading ? "Verificando..." : "Atualizar Status"}
          </Button>
        </div>

        <div className="grid grid-cols-2 gap-4 text-xs text-gray-500 pt-2 border-t border-gray-100 dark:border-gray-800">
          <div>
            <span className="font-medium">Provider:</span> {provider ?? "N/A"}
          </div>
          <div>
            <span className="font-medium">Webhook:</span> {webhookUrl ? "Configurado" : "N/A"}
          </div>
        </div>
      </div>

      {/* Test Message */}
      <div className="rounded-lg border border-gray-200 dark:border-gray-700 p-4 space-y-3">
        <h3 className="text-sm font-medium text-gray-900 dark:text-gray-100">Enviar Mensagem de Teste</h3>

        <div className="space-y-2">
          <input
            type="text"
            placeholder="Número com DDD (ex: 38920007215)"
            value={testPhone}
            onChange={(e) => setTestPhone(e.target.value)}
            className="w-full px-3 py-2 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100"
          />
          <textarea
            placeholder="Mensagem de teste..."
            value={testMessage}
            onChange={(e) => setTestMessage(e.target.value)}
            rows={3}
            className="w-full px-3 py-2 text-sm rounded-md border border-gray-300 dark:border-gray-600 bg-white dark:bg-gray-900 text-gray-900 dark:text-gray-100 resize-none"
          />
          <Button onClick={handleTest} disabled={sending || status !== "connected"} size="sm">
            {sending ? "Enviando..." : "Enviar Teste"}
          </Button>
        </div>
      </div>

      {/* Feedback */}
      {message && (
        <div className={`rounded-md p-3 text-sm ${messageTone === "success" ? "bg-emerald-50 dark:bg-emerald-950/30 text-emerald-700 dark:text-emerald-300" : "bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300"}`}>
          {message}
        </div>
      )}
    </div>
  );
}
