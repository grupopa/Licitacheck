/**
 * radar-preliminary-ai-analysis.ts
 *
 * Pré-análise rápida com DeepSeek usando metadados do PNCP.
 * Gera decisão preliminar inteligente sem necessidade de PDF/edital.
 * O resultado é gravado no OpportunityAssessment para exibição
 * na página de detalhes da oportunidade.
 */

import { Prisma } from "@prisma/client";

import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import { serverEnv } from "@/server/config/env";

const preliminaryLogger = logger.child({ scope: "radar-preliminary-ai" });

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface PncpMetadataForAi {
  objeto: string;
  orgao: string;
  modalidade: string | null;
  valorEstimado: number | null;
  uf: string | null;
  municipio: string | null;
  criterioJulgamento: string | null;
  modoDisputa: string | null;
  dataAberturaProposta: string | null;
  dataEncerramentoProposta: string | null;
  exclusivoMeEpp: boolean | null;
  registroPreco: boolean | null;
  items: Array<{
    descricao: string;
    quantidade: number | null;
    valorUnitario: number | null;
    unidade: string | null;
  }>;
}

interface UserBusinessContext {
  companyName: string | null;
  primaryCnaeCode: string | null;
  primaryCnaeDescription: string | null;
  secondaryCnaeCodes: string[];
  secondaryCnaeDescriptions: string[];
  keywordHints: string[];
}

interface PreliminaryAiResult {
  decisao: "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR";
  confianca: number;
  resumoComercial: string;
  pontosFavoraveis: string[];
  pontosAtencao: string[];
  proximosPassos: string[];
  aderenciaCnae: string;
  scoreComercial: number;
}

// ---------------------------------------------------------------------------
// Main function
// ---------------------------------------------------------------------------

export async function generatePreliminaryAiAnalysis(input: {
  analysisId: string;
  userId: string;
  pncpMetadata: PncpMetadataForAi;
}): Promise<boolean> {
  if (!serverEnv.AI_ANALYSIS_ENABLED) {
    preliminaryLogger.info("AI analysis disabled, skipping preliminary AI.");
    return false;
  }

  const apiKey = serverEnv.deepseekApiKey;
  const baseUrl = serverEnv.DEEPSEEK_BASE_URL;
  const model = serverEnv.DEEPSEEK_MODEL;

  if (!apiKey) {
    preliminaryLogger.info("DeepSeek API key not configured, skipping preliminary AI.");
    return false;
  }

  // Load user business profile for context
  const businessProfile = await prisma.userBusinessProfile.findUnique({
    where: { userId: input.userId },
    select: {
      companyName: true,
      primaryCnaeCode: true,
      primaryCnaeDescription: true,
      secondaryCnaeCodes: true,
      secondaryCnaeDescriptions: true,
      keywordHints: true,
    },
  });

  const userContext: UserBusinessContext = {
    companyName: businessProfile?.companyName ?? null,
    primaryCnaeCode: businessProfile?.primaryCnaeCode ?? null,
    primaryCnaeDescription: businessProfile?.primaryCnaeDescription ?? null,
    secondaryCnaeCodes: businessProfile?.secondaryCnaeCodes ?? [],
    secondaryCnaeDescriptions: businessProfile?.secondaryCnaeDescriptions ?? [],
    keywordHints: businessProfile?.keywordHints ?? [],
  };

  const startTime = Date.now();

  try {
    const result = await callDeepSeekPreliminary({
      baseUrl,
      apiKey,
      model,
      metadata: input.pncpMetadata,
      userContext,
    });

    if (!result) {
      return false;
    }

    // Persist to OpportunityAssessment
    await prisma.opportunityAssessment.update({
      where: { analysisId: input.analysisId },
      data: {
        executiveStatus: result.decisao,
        commercialScore: result.scoreComercial,
        commercialRecommendation: result.resumoComercial,
        technicalQualificationNote: result.aderenciaCnae,
        clarificationPoints: result.pontosAtencao.map((text) => ({
          title: text,
          description: text,
          severity: "attention",
          suggestedAction: "Validar no edital.",
          legalBasis: "Pré-análise IA sobre dados PNCP.",
        })) as unknown as Prisma.InputJsonValue,
        strategyActions: result.proximosPassos.map((text) => ({
          title: text,
          description: text,
          priority: "medium",
        })) as unknown as Prisma.InputJsonValue,
        requiredDocumentHighlights: result.pontosFavoraveis.map((text) => ({
          title: text,
          description: text,
        })) as unknown as Prisma.InputJsonValue,
      },
    });

    preliminaryLogger.info("Preliminary AI analysis completed and persisted.", {
      analysisId: input.analysisId,
      decisao: result.decisao,
      scoreComercial: result.scoreComercial,
      latencyMs: Date.now() - startTime,
    });

    return true;
  } catch (error) {
    preliminaryLogger.warn("Preliminary AI analysis failed.", {
      analysisId: input.analysisId,
      error: String(error),
      latencyMs: Date.now() - startTime,
    });
    return false;
  }
}

// ---------------------------------------------------------------------------
// DeepSeek call
// ---------------------------------------------------------------------------

async function callDeepSeekPreliminary(input: {
  baseUrl: string;
  apiKey: string;
  model: string;
  metadata: PncpMetadataForAi;
  userContext: UserBusinessContext;
}): Promise<PreliminaryAiResult | null> {
  const systemPrompt = buildSystemPrompt();
  const userPrompt = buildUserPrompt(input.metadata, input.userContext);

  const response = await fetch(`${input.baseUrl}/chat/completions`, {
    method: "POST",
    headers: {
      "Authorization": `Bearer ${input.apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      model: input.model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: userPrompt },
      ],
      temperature: 0.3,
      max_tokens: 1500,
      response_format: { type: "json_object" },
    }),
    signal: AbortSignal.timeout(15_000),
  });

  if (!response.ok) {
    preliminaryLogger.warn("DeepSeek preliminary call failed.", {
      status: response.status,
      statusText: response.statusText,
    });
    return null;
  }

  const json = await response.json();
  const content = json.choices?.[0]?.message?.content;

  if (!content) {
    return null;
  }

  try {
    const parsed = JSON.parse(content) as PreliminaryAiResult;

    // Validate minimum fields
    if (!parsed.decisao || typeof parsed.scoreComercial !== "number") {
      return null;
    }

    // Normalize decisao
    const validDecisions = ["PRIORIZAR", "ENTRAR_COM_CAUTELA", "NAO_PRIORIZAR"];
    if (!validDecisions.includes(parsed.decisao)) {
      parsed.decisao = "ENTRAR_COM_CAUTELA";
    }

    // Clamp score
    parsed.scoreComercial = Math.max(0, Math.min(100, parsed.scoreComercial));

    return parsed;
  } catch {
    preliminaryLogger.warn("Failed to parse DeepSeek preliminary response.");
    return null;
  }
}

// ---------------------------------------------------------------------------
// Prompt builders
// ---------------------------------------------------------------------------

function buildSystemPrompt(): string {
  return `Você é um analista de licitações experiente. Sua tarefa é fazer uma pré-análise rápida de uma oportunidade de licitação pública com base nos metadados disponíveis do portal PNCP.

Responda SEMPRE em JSON com a seguinte estrutura:
{
  "decisao": "PRIORIZAR" | "ENTRAR_COM_CAUTELA" | "NAO_PRIORIZAR",
  "confianca": number (0-100),
  "resumoComercial": "string - resumo executivo em 2-3 frases sobre a oportunidade",
  "pontosFavoraveis": ["string - até 4 pontos positivos"],
  "pontosAtencao": ["string - até 4 pontos de atenção/risco"],
  "proximosPassos": ["string - até 3 próximos passos recomendados"],
  "aderenciaCnae": "string - análise de aderência entre CNAE da empresa e objeto da licitação",
  "scoreComercial": number (0-100)
}

Critérios para decisão:
- PRIORIZAR: Objeto alinhado com CNAE, valor atrativo, prazo adequado, sem restrições evidentes
- ENTRAR_COM_CAUTELA: Possível aderência mas precisa validar edital, riscos médios
- NAO_PRIORIZAR: Objeto incompatível com CNAE, valor muito baixo, restrições evidentes, prazo vencido

Seja objetivo e prático. Foque em informações úteis para decisão comercial rápida.`;
}

function buildUserPrompt(metadata: PncpMetadataForAi, userContext: UserBusinessContext): string {
  const parts: string[] = [];

  parts.push("## Dados da Licitação (PNCP)");
  parts.push(`- Objeto: ${metadata.objeto}`);
  parts.push(`- Órgão: ${metadata.orgao}`);
  if (metadata.modalidade) parts.push(`- Modalidade: ${metadata.modalidade}`);
  if (metadata.valorEstimado) parts.push(`- Valor Estimado: R$ ${metadata.valorEstimado.toLocaleString("pt-BR")}`);
  if (metadata.uf) parts.push(`- UF: ${metadata.uf}${metadata.municipio ? ` / ${metadata.municipio}` : ""}`);
  if (metadata.criterioJulgamento) parts.push(`- Critério: ${metadata.criterioJulgamento}`);
  if (metadata.modoDisputa) parts.push(`- Modo de Disputa: ${metadata.modoDisputa}`);
  if (metadata.dataAberturaProposta) parts.push(`- Abertura: ${metadata.dataAberturaProposta}`);
  if (metadata.dataEncerramentoProposta) parts.push(`- Encerramento: ${metadata.dataEncerramentoProposta}`);
  if (metadata.exclusivoMeEpp != null) parts.push(`- Exclusivo ME/EPP: ${metadata.exclusivoMeEpp ? "Sim" : "Não"}`);
  if (metadata.registroPreco != null) parts.push(`- Registro de Preço: ${metadata.registroPreco ? "Sim" : "Não"}`);

  if (metadata.items.length > 0) {
    parts.push(`\n## Itens (${metadata.items.length} encontrados, mostrando até 10)`);
    for (const item of metadata.items.slice(0, 10)) {
      const valor = item.valorUnitario ? ` - R$ ${item.valorUnitario.toLocaleString("pt-BR")}` : "";
      const qtd = item.quantidade ? ` (Qtd: ${item.quantidade})` : "";
      const und = item.unidade ? ` [${item.unidade}]` : "";
      parts.push(`- ${item.descricao}${qtd}${und}${valor}`);
    }
  }

  parts.push("\n## Perfil da Empresa");
  if (userContext.companyName) parts.push(`- Empresa: ${userContext.companyName}`);
  if (userContext.primaryCnaeCode) {
    parts.push(`- CNAE Principal: ${userContext.primaryCnaeCode} - ${userContext.primaryCnaeDescription ?? "N/A"}`);
  }
  if (userContext.secondaryCnaeCodes.length > 0) {
    parts.push("- CNAEs Secundários:");
    for (let i = 0; i < Math.min(userContext.secondaryCnaeCodes.length, 8); i++) {
      const desc = userContext.secondaryCnaeDescriptions[i] ?? "";
      parts.push(`  - ${userContext.secondaryCnaeCodes[i]}${desc ? ` - ${desc}` : ""}`);
    }
  }
  if (userContext.keywordHints.length > 0) {
    parts.push(`- Palavras-chave de interesse: ${userContext.keywordHints.join(", ")}`);
  }

  parts.push("\nAnalise a oportunidade e retorne o JSON com sua avaliação.");

  return parts.join("\n");
}
