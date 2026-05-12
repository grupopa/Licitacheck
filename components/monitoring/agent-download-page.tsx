"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import {
  Apple,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  HelpCircle,
  Laptop,
  Monitor,
  RefreshCw,
  Shield,
  Smartphone,
  Trash2,
  Wifi,
  WifiOff,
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
const MONITOR_VERSION = "1.0.0-beta.25";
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

export function AgentDownloadPage() {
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

  // Determine if any device is "online" (seen in last 2 minutes)
  const [now, setNow] = useState(() => Date.now());

  useEffect(() => {
    const interval = setInterval(() => setNow(Date.now()), 30_000);
    return () => clearInterval(interval);
  }, []);

  const onlineDevice = activeDevices.find((d) => {
    if (!d.lastSeenAt) return false;
    const diff = now - new Date(d.lastSeenAt).getTime();
    return diff < 120_000;
  });

  return (
    <WorkspacePage>
      <WorkspaceHeader
        eyebrow="Monitoramento"
        title="Baixar LicitaCheck Monitor"
        description="Instale o aplicativo local para capturar mensagens dos portais e enviar atualizacoes automaticamente para o LicitaCheck."
      />

      {/* Downloads section */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Download className="h-5 w-5 text-primary" />
            Downloads
            <Badge variant="outline" className="ml-2 text-[10px]">
              v{MONITOR_VERSION}
            </Badge>
          </CardTitle>
          <CardDescription>
            O monitor e um aplicativo local que fica instalado no computador. Ele coleta mensagens dos portais que exigem acesso local e envia as atualizacoes para o LicitaCheck.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-3">
            <DownloadCard
              icon={<Apple className="h-8 w-8" />}
              title="Mac Apple Silicon"
              subtitle="M1, M2, M3, M4"
              href={DOWNLOADS.macArm64}
              buttonLabel="Baixar para Mac Apple Silicon"
            />
            <DownloadCard
              icon={<Apple className="h-8 w-8" />}
              title="Mac Intel"
              subtitle="x86_64"
              href={DOWNLOADS.macX64}
              buttonLabel="Baixar para Mac Intel"
            />
            <DownloadCard
              icon={<Laptop className="h-8 w-8" />}
              title="Windows x64"
              subtitle="Windows 10+"
              href={DOWNLOADS.winX64}
              buttonLabel="Baixar para Windows"
            />
          </div>

          <div className="flex items-start gap-2 rounded-lg border border-border bg-muted/30 px-4 py-3">
            <HelpCircle className="mt-0.5 h-4 w-4 shrink-0 text-muted-foreground" />
            <p className="text-xs text-muted-foreground">
              Nao sabe qual baixar? Em Macs com chip M1, M2, M3 ou M4, escolha <strong className="text-foreground">Apple Silicon</strong>. Em computadores Windows, escolha <strong className="text-foreground">Windows x64</strong>.
            </p>
          </div>
        </CardContent>
      </Card>

      {/* Token + Instructions */}
      <div className="mt-6 grid gap-6 lg:grid-cols-2">
        {/* Token generation card */}
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Shield className="h-5 w-5 text-primary" />
              Token de ativacao
            </CardTitle>
            <CardDescription>
              Gere um token temporario para vincular o monitor local a sua conta. O token expira em 30 minutos e so pode ser usado uma vez.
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
                  "Gerar token de ativacao"
                )}
              </Button>
            ) : (
              <div className="space-y-3">
                <div className="rounded-lg border border-primary/20 bg-primary/[0.03] p-4">
                  <p className="mb-1 text-xs font-medium text-muted-foreground">
                    Seu token (copie e cole no monitor):
                  </p>
                  <code className="block break-all text-base font-mono font-semibold text-foreground">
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
                    {copied ? (
                      <>
                        <CheckCircle2 className="mr-2 h-3.5 w-3.5 text-green-600" />
                        Copiado!
                      </>
                    ) : (
                      <>
                        <Copy className="mr-2 h-3.5 w-3.5" />
                        Copiar token
                      </>
                    )}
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
                  Baixe e instale o <strong className="text-foreground">LicitaCheck Monitor</strong> para
                  seu sistema operacional.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  2
                </span>
                <span>
                  Clique em <strong className="text-foreground">&ldquo;Gerar token de ativacao&rdquo;</strong> ao lado
                  para criar um codigo temporario.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  3
                </span>
                <span>
                  Abra o monitor no computador e cole o token na tela de ativacao.
                  Clique em <strong className="text-foreground">&ldquo;Ativar&rdquo;</strong>.
                </span>
              </li>
              <li className="flex gap-3">
                <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-primary/10 text-xs font-bold text-primary">
                  4
                </span>
                <span>
                  Pronto! O monitor comecara a enviar atualizacoes automaticamente.
                  Nenhuma senha e solicitada no monitor.
                </span>
              </li>
            </ol>
          </CardContent>
        </Card>
      </div>

      {/* Status do app local */}
      {activeDevices.length > 0 && (
        <Card className="mt-6">
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              {onlineDevice ? (
                <Wifi className="h-5 w-5 text-green-600" />
              ) : (
                <WifiOff className="h-5 w-5 text-muted-foreground" />
              )}
              Status do monitor local
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap items-center gap-4">
              <div className="flex items-center gap-2">
                <span className={`h-2.5 w-2.5 rounded-full ${onlineDevice ? "bg-green-500 animate-pulse" : "bg-muted-foreground/40"}`} />
                <span className="text-sm font-medium text-foreground">
                  {onlineDevice ? "Online" : "Offline"}
                </span>
              </div>
              {onlineDevice && (
                <span className="text-xs text-muted-foreground">
                  Ultima comunicacao: {new Date(onlineDevice.lastSeenAt!).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                </span>
              )}
              {!onlineDevice && activeDevices[0]?.lastSeenAt && (
                <span className="text-xs text-muted-foreground">
                  Ultima comunicacao: {new Date(activeDevices[0].lastSeenAt).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}
                </span>
              )}
              <Button variant="outline" size="sm" asChild className="ml-auto">
                <Link href="/monitoring/messages">
                  <ExternalLink className="mr-2 h-3.5 w-3.5" />
                  Ver mensagens recebidas
                </Link>
              </Button>
            </div>
          </CardContent>
        </Card>
      )}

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
                Nenhum dispositivo conectado ainda.
              </p>
              <p className="text-xs text-muted-foreground/70">
                Gere um token acima e ative o monitor para comecar.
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
                  now={now}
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
                      now={now}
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

// ─── Download Card ────────────────────────────────────────────────────────────

function DownloadCard({
  icon,
  title,
  subtitle,
  href,
  buttonLabel,
}: {
  icon: React.ReactNode;
  title: string;
  subtitle: string;
  href: string;
  buttonLabel: string;
}) {
  return (
    <div className="flex flex-col items-center gap-3 rounded-xl border border-border p-5 text-center transition-colors hover:border-primary/30 hover:bg-primary/[0.02]">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-muted/60 text-muted-foreground">
        {icon}
      </div>
      <div>
        <p className="text-sm font-semibold text-foreground">{title}</p>
        <p className="text-xs text-muted-foreground">{subtitle}</p>
      </div>
      <Button asChild size="sm" variant="outline" className="mt-auto w-full">
        <a href={href}>
          <Download className="mr-2 h-3.5 w-3.5" />
          {buttonLabel}
        </a>
      </Button>
    </div>
  );
}

// ─── Device Row ───────────────────────────────────────────────────────────────

function DeviceRow({
  device,
  onRevoke,
  revoking,
  now,
}: {
  device: Device;
  onRevoke: (id: string) => void;
  revoking: boolean;
  now: number;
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

  const isOnline = device.lastSeenAt
    ? now - new Date(device.lastSeenAt).getTime() < 120_000
    : false;

  return (
    <div className="flex items-center gap-4 rounded-lg border border-border px-4 py-3">
      <div className="relative">
        <Monitor className="h-5 w-5 shrink-0 text-muted-foreground" />
        {device.status === "ACTIVE" && (
          <span className={`absolute -bottom-0.5 -right-0.5 h-2 w-2 rounded-full border border-white ${isOnline ? "bg-green-500" : "bg-muted-foreground/40"}`} />
        )}
      </div>
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-sm font-medium text-foreground">
            {device.deviceName}
          </p>
          <Badge variant={device.status === "ACTIVE" ? "success" : "destructive"} className="text-[10px]">
            {device.status === "ACTIVE" ? "Ativo" : "Revogado"}
          </Badge>
          {device.status === "ACTIVE" && isOnline && (
            <Badge variant="outline" className="text-[10px] text-green-600 border-green-200">
              Online
            </Badge>
          )}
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
