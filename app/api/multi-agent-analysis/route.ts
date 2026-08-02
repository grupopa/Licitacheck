/**
 * API Controller para Análise Multiagente
 * Fornece endpoints para executar e monitorar análises com múltiplos agentes
 */

import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { MultiAgentAnalysisService } from '@/server/services/analysis/multi-agent-analysis-service';
import { requireCurrentUserForApi } from '@/server/auth/session';
import { logger } from '@/server/infra/logging/logger';

const postBodySchema = z.object({
  analysisId: z.string().min(1, 'Analysis ID is required'),
  config: z.record(z.string(), z.unknown()).optional(),
  context: z.record(z.string(), z.unknown()).optional(),
});

export async function POST(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);
    const body = await request.json();
    const parsed = postBodySchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? 'Invalid request body' },
        { status: 400 }
      );
    }

    const { analysisId, config, context } = parsed.data;

    const service = new MultiAgentAnalysisService(config);

    const result = await service.executeFullAnalysis({
      analysisId,
      config,
      context
    });

    if (!result.success) {
      return NextResponse.json(
        { error: result.error, analysisUpdated: result.analysisUpdated },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      result: result.result,
      analysisUpdated: result.analysisUpdated
    });
  } catch (error) {
    logger.error('Multi-agent analysis API error', {
      error: error instanceof Error ? error.message : String(error)
    });

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function GET(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const analysisId = searchParams.get('analysisId');

    if (!analysisId) {
      return NextResponse.json(
        { error: 'Analysis ID is required' },
        { status: 400 }
      );
    }

    const service = new MultiAgentAnalysisService();
    const status = await service.getAnalysisStatus(analysisId);

    return NextResponse.json({
      analysisId,
      ...status
    });
  } catch (error) {
    logger.error('Status API error', {
      error: error instanceof Error ? error.message : String(error)
    });

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}

export async function DELETE(request: NextRequest) {
  try {
    await requireCurrentUserForApi(request);
    const { searchParams } = new URL(request.url);
    const analysisId = searchParams.get('analysisId');

    if (!analysisId) {
      return NextResponse.json(
        { error: 'Analysis ID is required' },
        { status: 400 }
      );
    }

    const service = new MultiAgentAnalysisService();
    const success = await service.cancelAnalysis(analysisId);

    if (!success) {
      return NextResponse.json(
        { error: 'Failed to cancel analysis' },
        { status: 500 }
      );
    }

    return NextResponse.json({
      success: true,
      message: 'Analysis cancelled successfully'
    });
  } catch (error) {
    logger.error('Cancel API error', {
      error: error instanceof Error ? error.message : String(error)
    });

    return NextResponse.json(
      { error: 'Internal server error' },
      { status: 500 }
    );
  }
}