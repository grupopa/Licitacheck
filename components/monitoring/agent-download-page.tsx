"use client";

import { useCallback, useEffect, useState } from "react";
import {
  Apple,
  Copy,
  Download,
  Laptop,
  Monitor,
  RefreshCw,
  Shield,
  Smartphone,
  Trash2,
} from "lucide-react";

import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  WorkspaceHeader,
  WorkspacePage,
} from "@/components/workspace/ops-components";

// ─── Download URLs ────────────────────────────────────────────────────────────
// Update MONITOR_VERSION when a new release is published.
// Files are hosted on Cloudflare R2 CDN (repo GitHub is private).
const MONITOR_VERSION = "1.0.0-beta.2";
const DOWNLOAD_BASE = "https://downloads.licitacheck.com.br/monitor";
const DOWNLOADS = {
  macArm64: `${DOWNLOAD_BASE}/v${MONITOR_VERSION}/LicitaCheck-Monitor-${MONITOR_VERSION}-mac-arm64.dmg`,
  macX64: `${DOWNLOAD_BASE}/v${MONITOR_VERSION}/LicitaCheck-Monitor-${MONITOR_VERSION}-mac-x64.dmg`,
  winX64: `${DOWNLOAD_BASE}/v${MONITOR_VERSION}/LicitaCheck-Monitor-${MONITOR_VERSION}-win-x64.exe`,
};

interface Device {
  id: string;
  deviceName: string;
  machineId: string;
  os: string;
  appVersion: string;
  status: "ACTIVE" | "REVOKED";
  lastSeenAt: string | null;
  createdAt: string;
  revokedAt: string | null;
}

interface Props {
  userName: string;
}

export function AgentDownloadPage({ userName }: Props) {
  const [token, setToken] = useState<string | null>(null);
  const [expiresAt, setExpiresAt] = useState<string | null>(null);
  const [generating, setGenerating] = useState(false);
  const [copied, setCopied] = useState(false);
  const [devices, setDevices] = useState<Device[]>([]);
  const [loadingDevices, setLoadingDevices] = useState(true);
  const [revoking, setRevoking] = useState<string | null>(null);
  const [revokeError, setRevokeError] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadDevices = useCallback(async () => {
    try {
      const res = await fetch("/api/agent/devices");
      const data = await res.json();
      if (data.ok) {
        setDevices(data.devices);
      }
    } catch {
      // silent
    } finally {
      setLoadingDevices(false);
    }
  }, []);

  useEffect(() => {
    loadDevices();
  }, [loadDevices]);

  const handleGenerateToken = async () => {
    setGenerating(true);
    setError(null);
    setCopied(false);

    try {
      const res = await fetch("/api/agent/pairing-token", { method: "POST" });
      const data = await res.json();

      if (data.ok) {
        setToken(data.token);
        setExpiresAt(data.expiresAt);
      } else {
        setError(data.error || "Erro ao gerar token.");
      }
    } catch {
      setError("Erro de conexao. Tente novamente.");
    } finally {
      setGenerating(false);
    }
  };

  const handleCopy = async () => {
    if (!token) return;
    await navigator.clipboard.writeText(token);
    setCopied(true);
    setTimeout(() => setCopied(false), 3000);
  };

  const handleRevoke = async (deviceId: string) => {
    setRevoking(deviceId);
    setRevokeError(null);
    try {
      const res = await fetch("/api/agent/devices", {
        method: "DELETE",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ deviceId }),
      });
      const data = await res.json();
      if (data.ok) {
        setDevices((prev) =>
          prev.map((d) =>
            d.id === deviceId
              ? { ...d, status: "REVOKED", revokedAt: new Date().toISOString() }
              : d
          )
        );
      } else {
        setRevokeError(data.error || "Erro ao revogar dispositivo.");
      }
    } catch {
      setRevokeError("Erro de conexao. Tente novamente.");
    } finally {
      setRevoking(null);
    }
  };

  const activeDevices = devices.filter((d) => d.status === "ACTIVE");
  const revokedDevices = devices.filter((d) => d.status === "REVOKED");

  const expiresFormatted = expiresAt
    ? new Date(expiresAt).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      })
    : null;

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Monitoramento"
        title="Baixar Monitor"
        description="Baixe o aplicativo LicitaCheck Monitor e vincule este dispositivo usando um token de pareamento."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Token generation card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Token de pareamento
            </CardTitle>
            <CardDescription>
              Gere um token temporario para vincular o monitor local a sua conta.
              O token expira em 30 minutos e so pode ser usado uma vez.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            {!token ? (
              <Button
                onClick={handleGenerateToken}
                disabled={generating}
                className="w-full"
              >
                {generating ? (
                  <>
                    <RefreshCw className="mr-2 h-4 w-4 animate-spin" />
                    Gerando...
                  </>
                ) : (
                  "Gerar token"
                )}
              </Button>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-border bg-muted/50 p-4">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Seu token (copie e cole no monitor):
                  </p>
                  <code className="block break-all text-sm font-mono text-foreground">
                    {token}
                  </code>
                </div>

                <div className="flex items-center gap-2">
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleCopy}
                    className="flex-1"
                  >
                    <Copy className="mr-2 h-3.5 w-3.5" />
                    {copied ? "Copiado!" : "Copiar token"}
                  </Button>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={handleGenerateToken}
                    disabled={generating}
                  >
                    <RefreshCw className="mr-2 h-3.5 w-3.5" />
                    Novo
                  </Button>
                </div>

                <p className="text-xs text-muted-foreground">
                  Expira as {expiresFormatted}. Uso unico.
                </p>
              </div>
            )}

            {error && (
              <p className="text-sm text-destructive">{error}</p>
            )}
          </CardContent>
        </Card>

        {/* Instructions card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Download className="h-5 w-5 text-primary" />
              Como ativar
            </CardTitle>
            <CardDescription>
              Siga os passos abaixo para vincular o monitor ao seu computador.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <ol className="space-y-3 text-sm text-muted-foreground">
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  1
                </span>
                <span>
                  Baixe o <strong className="text-foreground">LicitaCheck Monitor</strong> para
                  seu sistema operacional (Windows ou macOS).
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  2
                </span>
                <span>
                  Clique em <strong className="text-foreground">&ldquo;Gerar token&rdquo;</strong> acima
                  para criar um codigo temporario.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  3
                </span>
                <span>
                  Abra o monitor e cole o token na tela de ativacao.
                  Clique em <strong className="text-foreground">&ldquo;Ativar&rdquo;</strong>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  4
                </span>
                <span>
                  Pronto! O monitor esta vinculado a sua conta.
                  Nenhuma senha e solicitada no monitor.
                </span>
              </li>
            </ol>
          </CardContent>
        </Card>
      </div>

      {/* Download links */}
      <Card className="mt-6">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="h-5 w-5 text-primary" />
            Downloads
            <Badge variant="outline" className="ml-2 text-[10px]">
              v{MONITOR_VERSION}
            </Badge>
          </CardTitle>
          <CardDescription>
            Escolha a versao compativel com seu sistema operacional.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <div className="grid gap-3 sm:grid-cols-3">
            <a
              href={DOWNLOADS.macArm64}
              className="flex items-center gap-3 rounded-lg border border-border px-4 py-3 transition-colors hover:bg-muted/50"
            >
              <Apple className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Mac Apple Silicon</p>
                <p className="text-xs text-muted-foreground">M1, M2, M3, M4</p>
              </div>
            </a>
            <a
              href={DOWNLOADS.macX64}
              className="flex items-center gap-3 rounded-lg border border-border px-4 py-3 transition-colors hover:bg-muted/50"
            >
              <Apple className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Mac Intel</p>
                <p className="text-xs text-muted-foreground">x86_64</p>
              </div>
            </a>
            <a
              href={DOWNLOADS.winX64}
              className="flex items-center gap-3 rounded-lg border border-border px-4 py-3 transition-colors hover:bg-muted/50"
            >
              <Laptop className="h-5 w-5 shrink-0 text-muted-foreground" />
              <div className="min-w-0">
                <p className="text-sm font-medium text-foreground">Windows x64</p>
                <p className="text-xs text-muted-foreground">Windows 10+</p>
              </div>
            </a>
          </div>
        </CardContent>
      </Card>

      {/* Connected devices */}
      <Card className="mt-6">
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="flex items-center gap-2">
                <Smartphone className="h-5 w-5 text-primary" />
                Dispositivos conectados
              </CardTitle>
              <CardDescription>
                Gerencie os dispositivos vinculados a sua conta.
              </CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={loadDevices}>
              <RefreshCw className="mr-2 h-3.5 w-3.5" />
              Atualizar
            </Button>
          </div>
        </CardHeader>
        <CardContent>
          {revokeError && (
            <p className="mb-3 text-sm text-destructive">{revokeError}</p>
          )}
          {loadingDevices ? (
            <div className="space-y-3">
              {[1, 2].map((i) => (
                <div
                  key={i}
                  className="h-16 animate-pulse rounded-lg border border-border bg-muted/30"
                />
              ))}
            </div>
          ) : devices.length === 0 ? (
            <div className="rounded-lg border border-dashed border-border px-6 py-8 text-center">
              <Monitor className="mx-auto h-8 w-8 text-muted-foreground/50" />
              <p className="mt-2 text-sm text-muted-foreground">
                Nenhum dispositivo vinculado ainda.
              </p>
              <p className="text-xs text-muted-foreground/70">
                Gere um token e ative o monitor para comecar.
              </p>
            </div>
          ) : (
            <div className="space-y-3">
              {activeDevices.map((device) => (
                <DeviceRow
                  key={device.id}
                  device={device}
                  onRevoke={handleRevoke}
                  revoking={revoking === device.id}
                />
              ))}
              {revokedDevices.length > 0 && (
                <>
                  <p className="pt-2 text-xs font-medium text-muted-foreground">
                    Revogados
                  </p>
                  {revokedDevices.map((device) => (
                    <DeviceRow
                      key={device.id}
                      device={device}
                      onRevoke={handleRevoke}
                      revoking={false}
                    />
                  ))}
                </>
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </WorkspacePage>
  );
}

function DeviceRow({
  device,
  onRevoke,
  revoking,
}: {
  device: Device;
  onRevoke: (id: string) => void;
  revoking: boolean;
}) {
  const lastSeen = device.lastSeenAt
    ? new Date(device.lastSeenAt).toLocaleString("pt-BR", {
        dateStyle: "short",
        timeStyle: "short",
      })
    : "Nunca";

  const createdAt = new Date(device.createdAt).toLocaleDateString("pt-BR", {
    dateStyle: "short",
  });

  return (
    <div className="flex items-center gap-4 rounded-lg border border-border px-4 py-3">
      <Monitor className="h-5 w-5 shrink-0 text-muted-foreground" />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-foreground">
            {device.deviceName}
          </p>
          <Badge variant={device.status === "ACTIVE" ? "success" : "destructive"}>
            {device.status === "ACTIVE" ? "Ativo" : "Revogado"}
          </Badge>
        </div>
        <p className="text-xs text-muted-foreground">
          {device.os} &middot; v{device.appVersion} &middot; Vinculado em {createdAt} &middot; Visto: {lastSeen}
        </p>
      </div>
      {device.status === "ACTIVE" && (
        <Button
          variant="outline"
          size="sm"
          onClick={() => onRevoke(device.id)}
          disabled={revoking}
          className="shrink-0 text-destructive hover:bg-destructive/10"
        >
          <Trash2 className="mr-1.5 h-3.5 w-3.5" />
          {revoking ? "Revogando..." : "Revogar"}
        </Button>
      )}
    </div>
  );
}
