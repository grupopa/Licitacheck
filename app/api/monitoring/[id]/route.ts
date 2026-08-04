import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { getMonitoringById, updateMonitoring, deleteMonitoring, syncMonitoring } from "@/src/modules/monitoring/services";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireCurrentUser();
  const { id } = await params;
  const monitoring = await getMonitoringById(id, user.id);
  return NextResponse.json(monitoring);
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireCurrentUser();
  const { id } = await params;
  const body = await request.json();
  const { title, description, status } = body as { title?: string; description?: string; status?: "ACTIVE" | "PAUSED" };

  const updated = await updateMonitoring(id, user.id, { title, description, status });
  return NextResponse.json(updated);
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireCurrentUser();
  const { id } = await params;
  const result = await deleteMonitoring(id, user.id);
  return NextResponse.json(result);
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await requireCurrentUser();
  const { id } = await params;
  const body = await request.json().catch(() => ({}));
  const action = (body as Record<string, unknown>).action;

  if (action === "sync") {
    const result = await syncMonitoring(id, user.id);
    return NextResponse.json(result);
  }

  return NextResponse.json({ error: "Acao nao reconhecida." }, { status: 400 });
}
