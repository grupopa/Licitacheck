/**
 * API de Configurações de Integrações
 * 
 * Permite ao usuário conectar WhatsApp, Notion, e outras integrações
 * 
 * NOTA: Este endpoint requer Prisma migration para adicionar o model:
 * ExternalIntegration ao schema.prisma
 */

import { NextResponse } from "next/server";
import { requireCurrentUser } from "@/server/auth/session";
import { prisma as prismaClient } from "@/server/infra/database/db";
import { createApiKey, listUserApiKeys, revokeApiKey } from "@/server/services/api-keys";

// Cast para any até que o model seja adicionado ao Prisma schema
const prisma = prismaClient as any;

/**
 * GET /api/user/integrations
 * Lista todas as integrações configuradas do usuário
 */
export async function GET() {
  const user = await requireCurrentUser();

  try {
    const integrations = await prisma.externalIntegration.findMany({
      where: { userId: user.id, isActive: true },
    });

    const apiKeys = await listUserApiKeys(user.id);

    const whatsappEnabled = user.whatsappOptIn && user.whatsappNumber;

    return NextResponse.json({
      integrations: integrations.map((i: any) => ({
        provider: i.provider,
        isActive: i.isActive,
        lastSyncAt: i.lastSyncAt,
        config: Object.keys(i.config as object),
      })),
      apiKeys: apiKeys.map((k) => ({
        id: k.id,
        name: k.name,
        permissions: k.permissions,
        rateLimit: k.rateLimit,
        createdAt: k.createdAt,
        isActive: k.isActive,
      })),
      whatsapp: {
        enabled: whatsappEnabled,
        phoneNumber: user.whatsappNumber,
      },
    });
  } catch (error) {
    return NextResponse.json({ error: "Erro ao buscar integrações" }, { status: 500 });
  }
}

/**
 * POST /api/user/integrations
 * Cria ou atualiza uma integração
 */
export async function POST(request: Request) {
  const user = await requireCurrentUser();
  const body = await request.json();

  try {
    const { provider, config } = body;

    if (!provider) {
      return NextResponse.json({ error: "Provider é obrigatório" }, { status: 400 });
    }

    const integration = await prisma.externalIntegration.upsert({
      where: {
        userId_provider: {
          userId: user.id,
          provider,
        },
      },
      update: {
        config: config as object,
        lastSyncAt: new Date(),
      },
      create: {
        userId: user.id,
        provider,
        config: config as object,
        isActive: true,
      },
    });

    return NextResponse.json({ success: true, integration });
  } catch (error) {
    return NextResponse.json({ error: "Erro ao salvar integração" }, { status: 500 });
  }
}

/**
 * DELETE /api/user/integrations
 * Remove uma integração
 */
export async function DELETE(request: Request) {
  const user = await requireCurrentUser();
  const { searchParams } = new URL(request.url);
  const provider = searchParams.get("provider");

  if (!provider) {
    return NextResponse.json({ error: "Provider é obrigatório" }, { status: 400 });
  }

  try {
    await prisma.externalIntegration.deleteMany({
      where: {
        userId: user.id,
        provider,
      },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    return NextResponse.json({ error: "Erro ao remover integração" }, { status: 500 });
  }
}
