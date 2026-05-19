"use client";

import { useState, useCallback } from "react";
import { Button } from "@/components/ui/button";

type SessionStatus = "not_created" | "disconnected" | "connecting" | "connected" | "qr_ready" | "unknown";

export function AdminWhatsAppManager() {
  const [status, setStatus] = useState<SessionStatus>("unknown");
  const [qrCode, setQrCode] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [messageTone, setMessageTone] = useState<"success" | "error">("success");
  const [testPhone, setTestPhone] = useState("");
  const [testMessage, setTestMessage] = useState("");

  function feedback(tone: "success" | "error", text: string) {
    setMessageTone(tone);
    setMessage(text);
  }

  const fetchStatus = useCallback(async () => {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/whatsapp");
      const data = await response.json();
      if (data.ok) {
        setStatus(data.status ?? "unknown");
        feedback("success", `Status: ${data.status ?? "unknown"}`);
      } else {
        feedback("error", data.error ?? "Erro ao consultar status.");
      }
    } catch (error) {
      feedback("error", "Falha na comunicacao com o servidor.");
    } finally {
      setLoading(false);
    }
  }, []);

  async function handleConnect() {
    setLoading(true);
    setQrCode(null);
    try {
      const response = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "CONNECT" })
      });
      const data = await response.json();
      if (data.ok) {
        setQrCode(data.qrCode ?? null);
        setStatus("qr_ready");
        feedback("success", data.message ?? "Sessao iniciada.");
      } else {
        feedback("error", data.error ?? "Erro ao conectar.");
      }
    } catch (error) {
      feedback("error", "Falha na comunicacao com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  async function handleDisconnect() {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "DISCONNECT" })
      });
      const data = await response.json();
      if (data.ok) {
        setStatus("disconnected");
        setQrCode(null);
        feedback("success", "Sessao desconectada.");
      } else {
        feedback("error", data.error ?? "Erro ao desconectar.");
      }
    } catch (error) {
      feedback("error", "Falha na comunicacao com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  async function handleRefreshQR() {
    setLoading(true);
    try {
      const response = await fetch("/api/admin/whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "QR" })
      });
      const data = await response.json();
      if (data.ok) {
        setQrCode(data.qrCode ?? null);
        feedback("success", "QR Code atualizado.");
      } else {
        feedback("error", data.error ?? "Erro ao obter QR Code.");
      }
    } catch (error) {
      feedback("error", "Falha na comunicacao com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  async function handleSendTest() {
    if (!testPhone.trim()) {
      feedback("error", "Informe o numero de telefone.");
      return;
    }
    setLoading(true);
    try {
      const response = await fetch("/api/admin/whatsapp/test", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          phone: testPhone.trim(),
          message: testMessage.trim() || "Teste de integracao LicitaCheck via OpenWA."
        })
      });
      const data = await response.json();
      if (data.ok) {
        feedback("success", "Mensagem de teste enviada com sucesso.");
      } else {
        feedback("error", data.error ?? "Falha ao enviar mensagem de teste.");
      }
    } catch (error) {
      feedback("error", "Falha na comunicacao com o servidor.");
    } finally {
      setLoading(false);
    }
  }

  const statusLabel: Record<SessionStatus, string> = {
    not_created: "Nao criada",
    disconnected: "Desconectada",
    connecting: "Conectando...",
    connected: "Conectada",
    qr_ready: "Aguardando QR Code",
    unknown: "Desconhecido"
  };

  const statusColor: Record<SessionStatus, string> = {
    not_created: "text-slate-500",
    disconnected: "text-red-600",
    connecting: "text-yellow-600",
    connected: "text-green-600",
    qr_ready: "text-blue-600",
    unknown: "text-slate-400"
  };

  return (
    <div className="space-y-6 p-4">
      {/* Status Panel */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-lg font-medium text-slate-900">Status da Sessao</h2>
            <p className={`mt-1 text-sm font-medium ${statusColor[status]}`}>
              {statusLabel[status]}
            </p>
          </div>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" onClick={fetchStatus} disabled={loading}>
              Atualizar
            </Button>
            {status !== "connected" && (
              <Button size="sm" onClick={handleConnect} disabled={loading}>
                Conectar
              </Button>
            )}
            {status === "connected" && (
              <Button variant="destructive" size="sm" onClick={handleDisconnect} disabled={loading}>
                Desconectar
              </Button>
            )}
          </div>
        </div>

        {/* QR Code Display */}
        {qrCode && (
          <div className="mt-4 flex flex-col items-center gap-3 rounded-md border border-slate-100 bg-slate-50 p-6">
            <p className="text-sm text-slate-600">Escaneie o QR Code com o WhatsApp:</p>
            <div className="rounded-md bg-white p-4 shadow-sm">
              {/* QR code is typically returned as base64 data URI or text */}
              {qrCode.startsWith("data:") ? (
                <img src={qrCode} alt="QR Code WhatsApp" className="h-64 w-64" />
              ) : (
                <pre className="max-w-xs overflow-auto text-xs">{qrCode}</pre>
              )}
            </div>
            <Button variant="outline" size="sm" onClick={handleRefreshQR} disabled={loading}>
              Atualizar QR Code
            </Button>
          </div>
        )}
      </div>

      {/* Test Message Panel */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-medium text-slate-900">Enviar Mensagem de Teste</h2>
        <p className="mt-1 text-sm text-slate-500">
          Envie uma mensagem de teste para verificar se a integracao esta funcionando.
        </p>
        <div className="mt-4 space-y-3">
          <div>
            <label htmlFor="test-phone" className="block text-sm font-medium text-slate-700">
              Telefone (com DDD e codigo do pais)
            </label>
            <input
              id="test-phone"
              type="text"
              placeholder="5538999999999"
              value={testPhone}
              onChange={(e) => setTestPhone(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <div>
            <label htmlFor="test-message" className="block text-sm font-medium text-slate-700">
              Mensagem (opcional)
            </label>
            <textarea
              id="test-message"
              rows={3}
              placeholder="Teste de integracao LicitaCheck via OpenWA."
              value={testMessage}
              onChange={(e) => setTestMessage(e.target.value)}
              className="mt-1 block w-full rounded-md border border-slate-300 px-3 py-2 text-sm shadow-sm focus:border-blue-500 focus:outline-none focus:ring-1 focus:ring-blue-500"
            />
          </div>
          <Button size="sm" onClick={handleSendTest} disabled={loading || status !== "connected"}>
            Enviar Teste
          </Button>
          {status !== "connected" && (
            <p className="text-xs text-amber-600">Conecte a sessao antes de enviar mensagens.</p>
          )}
        </div>
      </div>

      {/* Configuration Info */}
      <div className="rounded-lg border border-slate-200 bg-white p-6">
        <h2 className="text-lg font-medium text-slate-900">Configuracao</h2>
        <p className="mt-1 text-sm text-slate-500">
          Variaveis de ambiente necessarias para o OpenWA:
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full text-left text-sm">
            <thead>
              <tr className="border-b border-slate-200">
                <th className="py-2 pr-4 font-medium text-slate-700">Variavel</th>
                <th className="py-2 font-medium text-slate-700">Descricao</th>
              </tr>
            </thead>
            <tbody className="text-slate-600">
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-4 font-mono text-xs">MONITORING_WHATSAPP_PROVIDER</td>
                <td className="py-2">Definir como &quot;openwa&quot;</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-4 font-mono text-xs">MONITORING_WHATSAPP_OPENWA_BASE_URL</td>
                <td className="py-2">URL base da API OpenWA (ex: http://openwa:2785)</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-4 font-mono text-xs">MONITORING_WHATSAPP_OPENWA_API_KEY</td>
                <td className="py-2">Chave de API gerada no dashboard OpenWA</td>
              </tr>
              <tr className="border-b border-slate-100">
                <td className="py-2 pr-4 font-mono text-xs">MONITORING_WHATSAPP_OPENWA_SESSION</td>
                <td className="py-2">Nome da sessao (padrao: licitacheck)</td>
              </tr>
              <tr>
                <td className="py-2 pr-4 font-mono text-xs">MONITORING_WHATSAPP_ENABLED</td>
                <td className="py-2">Definir como &quot;true&quot; para ativar</td>
              </tr>
            </tbody>
          </table>
        </div>
      </div>

      {/* Feedback Message */}
      {message && (
        <div
          className={`rounded-md p-3 text-sm ${
            messageTone === "success"
              ? "border border-green-200 bg-green-50 text-green-800"
              : "border border-red-200 bg-red-50 text-red-800"
          }`}
        >
          {message}
        </div>
      )}
    </div>
  );
}
