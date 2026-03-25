import { NextRequest, NextResponse } from "next/server";
import { dispatchWeeklyOpportunityDigests } from "@/server/services/radar/radar-opportunity-digest-service";

export const dynamic = "force-dynamic";
export const maxDuration = 300; // 5 minutos para processar todos os digests

/**
 * GET /api/radar/digest - Endpoint de health check
 */
export async function GET(request: NextRequest) {
  const expectedSecret = process.env.CRON_SECRET;
  
  return NextResponse.json({
    status: "ok",
    hasSecret: !!expectedSecret,
    secretLength: expectedSecret?.length ?? 0,
    secretPreview: expectedSecret ? `${expectedSecret.slice(0, 4)}...${expectedSecret.slice(-4)}` : null,
    hint: "Configure CRON_SECRET no Railway se não estiver configurado"
  });
}

/**
 * POST /api/radar/digest
 * 
 * Envia digest semanal de oportunidades para usuários elegíveis.
 * 
 * Query params:
 * - force: Força envio mesmo se já enviou esta semana
 * - dry-run: Simula envio sem realmente enviar emails
 * - user-id: Envia apenas para um usuário específico
 * 
 * Autenticação: Requer header X-Cron-Secret com valor da variável CRON_SECRET
 */
export async function POST(request: NextRequest) {
  try {
    // Verificar autenticação via secret do cron
    const cronSecret = request.headers.get("X-Cron-Secret");
    const expectedSecret = process.env.CRON_SECRET;

    // Log detalhado
    console.log("[api:digest] Verificando autenticação...", {
      hasHeader: !!cronSecret,
      headerLength: cronSecret?.length ?? 0,
      headerPreview: cronSecret ? `${cronSecret.slice(0, 4)}...${cronSecret.slice(-4)}` : null,
      hasEnvVar: !!expectedSecret,
      expectedLength: expectedSecret?.length ?? 0,
      expectedPreview: expectedSecret ? `${expectedSecret.slice(0, 4)}...${expectedSecret.slice(-4)}` : null
    });

    if (!expectedSecret) {
      console.error("[api:digest] CRON_SECRET não configurado no servidor");
      return NextResponse.json(
        { 
          error: "CRON_SECRET não configurado no servidor",
          hint: "Adicione a variável CRON_SECRET no Railway e faça redeploy"
        },
        { status: 500 }
      );
    }

    if (!cronSecret) {
      console.error("[api:digest] Header X-Cron-Secret ausente");
      return NextResponse.json(
        { 
          error: "Não autorizado. Header X-Cron-Secret ausente.",
          hint: "Adicione o header X-Cron-Secret na requisição"
        },
        { status: 401 }
      );
    }

    if (cronSecret !== expectedSecret) {
      console.error("[api:digest] Secret não confere");
      return NextResponse.json(
        { 
          error: "Não autorizado. Header X-Cron-Secret inválido.",
          receivedLength: cronSecret.length,
          expectedLength: expectedSecret.length,
          hint: "Verifique se o valor do secret está correto"
        },
        { status: 401 }
      );
    }

    console.log("[api:digest] ✅ Autenticação OK");

    // Parse query params
    const searchParams = request.nextUrl.searchParams;
    const force = searchParams.get("force") === "true";
    const dryRun = searchParams.get("dry-run") === "true";
    const userId = searchParams.get("user-id") || undefined;

    console.log("[api:digest] Iniciando envio de digests...", {
      force,
      dryRun,
      userId
    });

    // Executar envio
    const result = await dispatchWeeklyOpportunityDigests({
      userId,
      force,
      dryRun
    });

    console.log("[api:digest] Envio concluído", result);

    return NextResponse.json({
      success: true,
      result: {
        processed: result.processedUsers,
        sent: result.sentUsers,
        skipped: result.skippedUsers,
        failed: result.failedUsers,
        weekKey: result.weekKey,
        dryRun
      }
    });

  } catch (error) {
    console.error("[api:digest] Erro ao enviar digests:", error);
    
    return NextResponse.json(
      {
        error: "Falha ao enviar digests",
        message: error instanceof Error ? error.message : "Erro desconhecido"
      },
      { status: 500 }
    );
  }
}
