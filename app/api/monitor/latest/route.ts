import { NextResponse } from "next/server";

const MONITOR_VERSION = "1.0.0";
const DOWNLOAD_BASE = "https://storage.googleapis.com/licitacheck-data-project-d6144ab9-9c6c-4e1a-85f/monitor-releases";
const DOWNLOAD_ZIP = `${DOWNLOAD_BASE}/v${MONITOR_VERSION}/monitor-source.zip`;

const DOWNLOAD_URLS: Record<string, string> = {
  darwin: DOWNLOAD_ZIP,
  win32: DOWNLOAD_ZIP,
  source: DOWNLOAD_ZIP,
};

export async function GET() {
  return NextResponse.json({
    latestVersion: MONITOR_VERSION,
    downloadUrl: "https://app.licitacheck.com.br/download",
    downloadUrls: DOWNLOAD_URLS,
    changelog:
      "Versão estável do LicitaCheck Monitor. Conecta aos portais de licitação e captura mensagens automaticamente.",
    mandatory: false,
    publishedAt: "2026-05-01T00:00:00Z",
  });
}
