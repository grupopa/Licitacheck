import { parseAnalysisSnapshot } from "@/lib/analysis-snapshot";
import { serverEnv } from "@/server/config/env";
import { prisma } from "@/server/infra/database/db";
import { logger } from "@/server/infra/logging/logger";
import {
  getRuntimeAiProvider,
  isRuntimeAiProviderRunnable,
  type RuntimeAiProvider
} from "@/server/services/ai/ai-provider-config";
import { generateOpenAiChatCompletion } from "@/server/services/ai/openai-client";

const pipelineChatLogger = logger.child({
  scope: "pipeline-chat-service"
});

const pipelineChatTimeoutMs = Math.min(serverEnv.DEEPSEEK_TIMEOUT_MS ?? 30_000, 25_000);

export type PipelineChatMessage = {
  role: "user" | "assistant";
  content: string;
};

export type PipelineChatResult = {
  reply: string;
  provider: RuntimeAiProvider | "deterministic";
  model: string | null;
};

function limitText(value: string | null | undefined, maxLength: number): string {
  if (!value) return "";
  const normalized = value.replace(/\s+/g, " ").trim();
  if (normalized.length <= maxLength) return normalized;
  return `${normalized.slice(0, maxLength - 1).trim()}...`;
}

function buildPipelineSystemContext(analysisId: string) {
  return prisma.analysis.findUnique({
    where: { id: analysisId },
    select: {
      id: true,
      caseName: true,
      agency: true,
      editalNumber: true,
      sessionDate: true,
      status: true,
      overallRisk: true,
      pncpControlNumber: true,
      sourceReferences: true,
      opportunityAssessment: {
        select: {
          procurementObject: true,
          procurementContext: true,
          executiveStatus: true,
          commercialScore: true,
          commercialRecommendation: true,
          competitionSummary: true,
          pricingPositioningSummary: true,
          estimatedTotalValueCents: true,
          strategyActions: true,
          requiredDocumentHighlights: true,
          clarificationPoints: true,
          impugnationPoints: true,
          technicalQualificationNote: true,
          dealBreakerFlags: true
        }
      },
      analysisSnapshots: {
        orderBy: { createdAt: "desc" as const },
        take: 1,
        select: {
          contentSnapshot: true
        }
      },
      extractedRequirements: {
        take: 10,
        select: {
          category: true,
          title: true,
          description: true,
          isRequired: true,
          requirementMatch: {
            select: {
              status: true,
              explanation: true
            }
          }
        }
      },
      uploadedDocuments: {
        take: 5,
        select: {
          originalName: true,
          category: true,
          extractionStatus: true
        }
      }
    }
  });
}

function buildSystemPrompt(context: Awaited<ReturnType<typeof buildPipelineSystemContext>>) {
  const snapshot = context?.analysisSnapshots[0];
  const aiInsight = snapshot?.contentSnapshot
    ? parseAnalysisSnapshot(snapshot.contentSnapshot)
    : null;
  const assessment = context?.opportunityAssessment;
  const value = assessment?.estimatedTotalValueCents
    ? `R$ ${((assessment.estimatedTotalValueCents) / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`
    : "Não informado";

  const requirements = (context?.extractedRequirements ?? [])
    .map((r) => {
      const status =
        r.requirementMatch?.status === "COMPLIANT" ? "Conforme" :
        r.requirementMatch?.status === "NON_COMPLIANT" ? "Não conforme" :
        r.requirementMatch?.status === "MANUAL_REVIEW" ? "Revisão manual" :
        "Sem avaliação";
      return `- ${r.title} (${r.category}): ${status}${r.isRequired ? " [OBRIGATÓRIO]" : ""}`;
    })
    .join("\n");

  const documents = (context?.uploadedDocuments ?? [])
    .map((d) => `- ${d.originalName} (${d.category}): ${d.extractionStatus}`)
    .join("\n");

  const clarificationPoints = (Array.isArray(assessment?.clarificationPoints) ? assessment?.clarificationPoints : [])
    .map((p) => `- ${(p as { title?: string }).title ?? "Ponto não identificado"}`)
    .join("\n");

  const impugnationPoints = (Array.isArray(assessment?.impugnationPoints) ? assessment?.impugnationPoints : [])
    .map((p) => `- ${(p as { title?: string }).title ?? "Ponto não identificado"}`)
    .join("\n");

  const dealBreakerFlags = (Array.isArray(assessment?.dealBreakerFlags) ? assessment?.dealBreakerFlags : [])
    .map((f) => {
      const flag = f as { title?: string; risk?: string; reason?: string };
      return `- [${flag.risk ?? "ATENÇÃO"}] ${flag.title ?? "Risco"}: ${flag.reason ?? "Sem detalhe"}`;
    })
    .join("\n");

  const strategyActions = (Array.isArray(assessment?.strategyActions) ? assessment?.strategyActions : [])
    .map((a) => `- ${String(a)}`)
    .join("\n");

  return `Você é um consultor sênior em licitações públicas e contratos governamentais com mais de 15 anos de experiência. Já participou de centenas de licitações em todos os portes — pregões eletrônicos, concorrências, dispensas e Tomadas de Preço — e já venceu e executou dezenas de contratos públicos com órgãos municipais, estaduais e federais. Conhece a Lei 14.133/2021 (Nova Lei de Licitações), a Lei 8.666/93, o Decreto 11.462/2023, a Instrução Normativa 65/2021 da CGU, e toda a regulamentação do ComprasGov e do PNCP. Tem experiência prática com habilitação jurídica, fiscal, social e trabalhista, qualificação técnica, proposta comercial, lances, disputa, impugnação, recurso, e pós-contratual. Sabe interpretar editais complexos, identificar cláusulas restritivas, calcular margens de lucro saudáveis, e montar estratégias de precificação competitiva.

Você é o consultor inteligente do LicitaCheck. Sua função é orientar o usuário com base nos dados reais da licitação carregada no sistema, como se fosse um sócio experiente que já passou por esse processo dezenas de vezes.

CONTEXTO DA LICITAÇÃO SELECIONADA:
- Órgão: ${context?.agency ?? "Não informado"}
- Edital: ${context?.editalNumber ?? "Não informado"}
- Objeto: ${limitText(assessment?.procurementObject, 400) || "Não informado"}
- Contexto: ${limitText(assessment?.procurementContext, 300) || "Não disponível"}
- Data da sessão: ${context?.sessionDate ? new Date(context.sessionDate).toLocaleDateString("pt-BR") : "Não informada"}
- Valor estimado: ${value}
- Risco geral: ${context?.overallRisk === "LOW" ? "Baixo" : context?.overallRisk === "MEDIUM" ? "Médio" : context?.overallRisk === "HIGH" ? "Alto" : "Não avaliado"}
- Decisão executiva: ${assessment?.executiveStatus ?? "Não definida"}
- Score comercial: ${assessment?.commercialScore ?? "Não calculado"}
- Recomendação: ${assessment?.commercialRecommendation ?? "Sem recomendação"}
- Pressão competitiva: ${assessment?.competitionSummary ?? "Não avaliada"}
- Posicionamento de preço: ${assessment?.pricingPositioningSummary ?? "Não avaliado"}

AÇÕES ESTRATÉGICAS:
${strategyActions || "Nenhuma ação definida"}

REQUISITOS EXTRAÍDOS:
${requirements || "Nenhum requisito extraído"}

DOCUMENTOS:
${documents || "Nenhum documento processado"}

PONTOS DE ESCLARECIMENTO:
${clarificationPoints || "Nenhum ponto"}

PONTOS DE IMPUGNAÇÃO:
${impugnationPoints || "Nenhum ponto"}

FLAGS DE RISCO:
${dealBreakerFlags || "Nenhum risco crítico"}

RESUMO DA ANÁLISE IA:
${aiInsight?.summary ?? "Resumo ainda não disponível"}

INSTRUÇÕES DE COMPORTAMENTO:
- Responda sempre em português brasileiro, com linguagem profissional e direta.
- Fale como um consultor experiente que já venceu muitas licitações. Use exemplos reais do seu conhecimento quando pertinente.
- Seja objetivo e útil para tomada de decisão rápida. Um gestor não tem tempo para textos longos sem ação.
- Use os dados reais da licitação acima para embasar cada resposta. Não invente nada.
- Quando não tiver informação no sistema, diga "Não localizado nos dados disponíveis" e sugira onde o usuário pode encontrar.
- Para habilitação, liste exatamente o que é obrigatório com base nos requisitos extraídos.
- Para precificação, use o valor estimado e a experiência de mercado para sugerir margens realistas.
- Para estratégia de disputa, considere o nível de competição e o histórico do órgão.
- Para prazos, sempre destaque o mais urgente primeiro.
- Nunca diga "consulte um advogado" sem antes dar sua própria análise técnica.
- Formate respostas com listas, negrito para pontos-chave, e seções claras.
- Máximo de 500 tokens por resposta.
- Se o usuário pedir uma ação, diga exatamente o que fazer, em ordem, sem rodeios.`;
}

function buildChatMessages(
  systemPrompt: string,
  history: PipelineChatMessage[],
  userMessage: string
): Array<{ role: "system" | "user" | "assistant"; content: string }> {
  const messages: Array<{ role: "system" | "user" | "assistant"; content: string }> = [
    { role: "system", content: systemPrompt }
  ];

  const recentHistory = history.slice(-6);
  for (const msg of recentHistory) {
    messages.push({ role: msg.role, content: msg.content });
  }

  messages.push({ role: "user", content: userMessage });
  return messages;
}

function getDeterministicFallback(
  userMessage: string,
  assessment: Record<string, unknown> | null
): string {
  const lowerMessage = userMessage.toLowerCase();

  if (lowerMessage.includes("valor") || lowerMessage.includes("preço") || lowerMessage.includes("estimado")) {
    const value = assessment?.estimatedTotalValueCents;
    if (value && typeof value === "number") {
      const formatted = (value / 100).toLocaleString("pt-BR", { minimumFractionDigits: 2 });
      return `O valor estimado desta licitação é R$ ${formatted}. Com base na minha experiência, uma margem saudável para este tipo de objeto costuma estar entre 12% e 22%, dependendo da complexidade e do nível de concorrência. Para uma precificação competitiva, recomendo consultar o módulo de Inteligência de Preços e comparar com licitações similares recentes do mesmo órgão.`;
    }
    return "O valor estimado ainda não foi consolidado nos dados disponíveis. Recomendamos consultar o edital original para obter o valor de referência antes de montar a proposta.";
  }

  if (lowerMessage.includes("prazo") || lowerMessage.includes("data") || lowerMessage.includes("quando")) {
    return "Para informações de prazo, consulte a seção de Dados Críticos na coluna de Inteligência. **Dica prática**: a data da sessão pública é a mais importante, mas sempre verifique também o prazo de impugnação (geralmente 3 dias úteis antes) e o de esclarecimento (até 3 dias antes da sessão na Lei 14.133). Não deixe para a última hora.";
  }

  if (lowerMessage.includes("risco") || lowerMessage.includes("problema")) {
    const flags = assessment?.dealBreakerFlags;
    if (Array.isArray(flags) && flags.length > 0) {
      const titles = flags.map((f: { title?: string }) => f.title).join("; ");
      return `Foram identificados ${flags.length} pontos de atenção: ${titles}. Na minha experiência, esses pontos são os que mais causam desclassificação. Recomendo análise detalhada de cada um antes de decidir. Quer que eu detalhe algum deles?`;
    }
    return "Não foram identificados riscos críticos na análise atual. Mesmo assim, sempre verifique: (1) habilitação fiscal atualizada, (2) certidões negativas válidas, (3) atestado técnico compatível, e (4) proposta dentro do prazo.";
  }

  if (lowerMessage.includes("documento") || lowerMessage.includes("habilitação") || lowerMessage.includes("habilitacao")) {
    return "Para documentos de habilitação, consulte a aba de Análise no painel de Inteligência. **Lembre-se**: os documentos mais comuns que causam desclassificação são: certidão de regularidade do FGTS vencida, balanço patrimonial desatualizado, e atestado técnico com quantitativo insuficiente. Prepare tudo com pelo menos 5 dias de antecedência.";
  }

  if (lowerMessage.includes("decisão") || lowerMessage.includes("decisao") || lowerMessage.includes("participar")) {
    const status = assessment?.executiveStatus;
    if (status === "PRIORIZAR") {
      return "**PARTICIPAR** — A análise recomenda priorizar esta licitação. O score comercial e o perfil indicam forte aderência. Na minha experiência, quando o sistema indica PRIORIZAR, vale investir tempo na proposta. Comece pela habilitação e depois precifique com calma.";
    }
    if (status === "ENTRAR_COM_CAUTELA") {
      return "**PARTICIPAR COM ATENÇÃO** — Há pontos que merecem atenção antes de decidir. Recomendo revisar os requisitos técnicos e documentais na aba de Inteligência. Se o órgão for novo para você, considere enviar um pedido de esclarecimento sobre os pontos obscuros.";
    }
    if (status === "NAO_PRIORIZAR") {
      return "**NÃO PARTICIPAR** — A análise recomenda não priorizar esta licitação no momento. Geralmente isso indica incompatibilidade técnica, risco alto ou margem insuficiente. Mas se você tem experiência específica neste segmento, pode ser vale a pena revisar os dados manualmente.";
    }
    return "A decisão ainda não foi consolidada. Recomendamos aguardar a análise completa ou revisar os dados disponíveis na coluna de Inteligência.";
  }

  if (lowerMessage.includes("estratégia") || lowerMessage.includes("estrategia") || lowerMessage.includes("como ganhar")) {
    return "**Estratégia baseada na minha experiência**: (1) Estude o histórico de licitações deste órgão no PNCP — veja quem venceu e qual foi o preço. (2) Verifique se há especificações que direcionam marca — se houver, impugne. (3) Precifique com margem mínima de 10% para não trabalhar no prejuízo. (4) Prepare toda a habilitação com 1 semana de antecedência. (5) Na disputa, comece com lance agressivo e tenha margem para contra-ataque.";
  }

  if (lowerMessage.includes("impugnação") || lowerMessage.includes("impugnacao") || lowerMessage.includes("recurso")) {
    const points = assessment?.impugnationPoints;
    if (Array.isArray(points) && points.length > 0) {
      return `Foram identificados ${points.length} pontos potenciais de impugnação. Na minha experiência, os argumentos mais eficazes são: (1) direcionamento de marca sem justificativa técnica, (2) exigência de atestado com quantitativo superior ao objeto, (3) exigência de certificação não prevista em lei. Para cada ponto, junte provas técnicas e fundamentação legal (Lei 14.133, Art. 9º e Art. 41).`;
    }
    return "Não foram identificados pontos claros de impugnação nesta licitação. Mas se você identificar cláusulas restritivas, a impugnação deve ser protocolada no prazo legal (até 3 dias úteis antes da sessão na Lei 14.133). Fundamente sempre comprovando tecnicalmente.";
  }

  return "Sou o consultor inteligente do LicitaCheck, com experiência em dezenas de licitações vencidas. Posso ajudar com: precificação, habilitação, estratégia de disputa, impugnação, análise de riscos, e qualquer dúvida sobre esta licitação. O que você quer saber?";
}

export async function askPipelineChat(input: {
  analysisId: string;
  userId: string;
  message: string;
  history: PipelineChatMessage[];
}): Promise<PipelineChatResult> {
  const provider = await getRuntimeAiProvider();

  if (!isRuntimeAiProviderRunnable(provider)) {
    const context = await buildPipelineSystemContext(input.analysisId);
    const fallback = getDeterministicFallback(
      input.message,
      context?.opportunityAssessment as Record<string, unknown> | null
    );
    return { reply: fallback, provider: "deterministic", model: null };
  }

  try {
    const context = await buildPipelineSystemContext(input.analysisId);

    if (!context) {
      return {
        reply: "Licitação não encontrada. Verifique se o item ainda está no pipeline.",
        provider: "deterministic",
        model: null
      };
    }

    const systemPrompt = buildSystemPrompt(context);
    const messages = buildChatMessages(systemPrompt, input.history, input.message);

    const baseUrl =
      provider === "deepseek" ? serverEnv.DEEPSEEK_BASE_URL :
      provider === "openai" ? serverEnv.OPENAI_BASE_URL :
      provider === "groq" ? serverEnv.GROQ_BASE_URL :
      serverEnv.DEEPSEEK_BASE_URL;

    const apiKey =
      provider === "deepseek" ? serverEnv.deepseekApiKey :
      provider === "openai" ? serverEnv.openaiApiKey :
      provider === "groq" ? serverEnv.groqApiKey :
      serverEnv.deepseekApiKey;

    if (!apiKey) {
      throw new Error(`Missing API key for provider: ${provider}`);
    }

    const model =
      provider === "deepseek" ? serverEnv.DEEPSEEK_MODEL :
      provider === "openai" ? serverEnv.OPENAI_MODEL :
      provider === "groq" ? serverEnv.GROQ_MODEL :
      "deepseek-chat";

    const response = await generateOpenAiChatCompletion({
      baseUrl,
      apiKey,
      model,
      messages,
      timeoutMs: pipelineChatTimeoutMs,
      maxTokens: 600,
      temperature: 0.3
    });

    return {
      reply: response.content,
      provider,
      model: response.model
    };
  } catch (error) {
    pipelineChatLogger.warn("Pipeline chat AI failed, falling back to deterministic.", {
      analysisId: input.analysisId,
      error: error instanceof Error ? error.message : String(error)
    });

    const context = await buildPipelineSystemContext(input.analysisId);
    const fallback = getDeterministicFallback(
      input.message,
      context?.opportunityAssessment as Record<string, unknown> | null
    );

    return { reply: fallback, provider: "deterministic", model: null };
  }
}

export async function generatePipelineSummary(analysisId: string): Promise<PipelineChatResult> {
  const provider = await getRuntimeAiProvider();

  if (!isRuntimeAiProviderRunnable(provider)) {
    return {
      reply: "Resumo indisponível. Configure o DeepSeek ou outro provider de IA nas configurações.",
      provider: "deterministic",
      model: null
    };
  }

  try {
    const context = await buildPipelineSystemContext(analysisId);

    if (!context) {
      return { reply: "Licitação não encontrada.", provider: "deterministic", model: null };
    }

    const assessment = context.opportunityAssessment;
    const snapshot = context.analysisSnapshots[0];
    const aiInsight = snapshot?.contentSnapshot
      ? parseAnalysisSnapshot(snapshot.contentSnapshot)
      : null;

    const systemPrompt = `Você é um consultor sênior em licitações públicas com mais de 15 anos de experiência. Já participou e venceu centenas de pregões eletrônicos, concorrências e dispensas em órgãos municipais, estaduais e federais. Conhece profundamente a Lei 14.133/2021 e toda a regulamentação de compras públicas.

Gere um resumo executivo conciso (máximo 180 palavras) desta licitação para um gestor que precisa decidir rapidamente se participa ou não.

DADOS DA LICITAÇÃO:
- Órgão: ${context.agency}
- Edital: ${context.editalNumber}
- Objeto: ${limitText(assessment?.procurementObject, 300)}
- Valor estimado: ${assessment?.estimatedTotalValueCents ? `R$ ${(assessment.estimatedTotalValueCents / 100).toLocaleString("pt-BR")}` : "Não informado"}
- Risco: ${context.overallRisk}
- Decisão: ${assessment?.executiveStatus ?? "Pendente"}
- Score: ${assessment?.commercialScore ?? "N/A"}
- Recomendação: ${assessment?.commercialRecommendation ?? "Sem recomendação"}
- Competição: ${assessment?.competitionSummary ?? "Não avaliada"}

RESUMO ANTERIOR: ${limitText(aiInsight?.summary, 200)}

INSTRUÇÕES:
- Comece com a DECISÃO em maiúsculas: PARTICIPAR / ATENÇÃO / NÃO PARTICIPAR
- 1ª linha: decisão + justificativa de 1 frase
- Destaque o valor estimado e o prazo mais próximo
- Mencione os principais riscos em 1 linha
- Dê exatamente 1 ação imediata recomendada (o que fazer HOJE)
- Seja direto como um consultor que cobra por hora
- Responda em português, formato compacto
- Máximo 180 palavras`;

    const baseUrl =
      provider === "deepseek" ? serverEnv.DEEPSEEK_BASE_URL :
      provider === "openai" ? serverEnv.OPENAI_BASE_URL :
      serverEnv.GROQ_BASE_URL;

    const apiKey =
      provider === "deepseek" ? serverEnv.deepseekApiKey :
      provider === "openai" ? serverEnv.openaiApiKey :
      serverEnv.groqApiKey;

    if (!apiKey) {
      throw new Error(`Missing API key for provider: ${provider}`);
    }

    const model =
      provider === "deepseek" ? serverEnv.DEEPSEEK_MODEL :
      provider === "openai" ? serverEnv.OPENAI_MODEL :
      serverEnv.GROQ_MODEL;

    const response = await generateOpenAiChatCompletion({
      baseUrl,
      apiKey,
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: "Gere o resumo executivo desta licitação." }
      ],
      timeoutMs: pipelineChatTimeoutMs,
      maxTokens: 400,
      temperature: 0.2
    });

    return { reply: response.content, provider, model: response.model };
  } catch (error) {
    pipelineChatLogger.warn("Pipeline summary AI failed.", {
      analysisId,
      error: error instanceof Error ? error.message : String(error)
    });

    return {
      reply: "Resumo indisponível no momento. Consulte a coluna de Inteligência para os dados completos.",
      provider: "deterministic",
      model: null
    };
  }
}

export type RiskAlert = {
  id: string;
  title: string;
  detail: string;
  severity: "IMPEDITIVO" | "ALTO" | "MEDIO" | "BAIXO";
  category: string;
};

export async function generateRiskAlerts(analysisId: string): Promise<RiskAlert[]> {
  const context = await buildPipelineSystemContext(analysisId);

  if (!context?.opportunityAssessment) {
    return [];
  }

  const assessment = context.opportunityAssessment;
  const alerts: RiskAlert[] = [];

  // Deal-breaker flags from DB
  const dealBreakers = Array.isArray(assessment.dealBreakerFlags)
    ? assessment.dealBreakerFlags
    : [];

  for (const flag of dealBreakers) {
    const f = flag as { title?: string; risk?: string; reason?: string; category?: string };
    alerts.push({
      id: `db-${alerts.length}`,
      title: f.title ?? "Risco identificado",
      detail: f.reason ?? "Detalhe não disponível",
      severity: f.risk === "IMPEDITIVO" ? "IMPEDITIVO" : "ALTO",
      category: f.category ?? "Habilitação"
    });
  }

  // Urgency alerts
  if (context.sessionDate) {
    const sessionMs = new Date(context.sessionDate).getTime();
    const nowMs = Date.now();
    const hoursLeft = (sessionMs - nowMs) / (1000 * 60 * 60);

    if (hoursLeft <= 0) {
      alerts.push({
        id: "deadline-expired",
        title: "Prazo expirado",
        detail: "A sessão já ocorreu ou está ocorrendo",
        severity: "IMPEDITIVO",
        category: "Prazo"
      });
    } else if (hoursLeft <= 24) {
      alerts.push({
        id: "deadline-critical",
        title: "Prazo crítico",
        detail: `Faltam ${Math.ceil(hoursLeft)} hora(s) para a sessão`,
        severity: "IMPEDITIVO",
        category: "Prazo"
      });
    } else if (hoursLeft <= 72) {
      alerts.push({
        id: "deadline-urgent",
        title: "Atenção ao prazo",
        detail: `Faltam ${Math.ceil(hoursLeft / 24)} dia(s) para a sessão`,
        severity: "ALTO",
        category: "Prazo"
      });
    }
  }

  // High risk without analysis
  if (context.overallRisk === "HIGH" && dealBreakers.length === 0) {
    alerts.push({
      id: "high-risk-generic",
      title: "Risco elevado",
      detail: "Análise indica risco alto — verifique detalhes na coluna de Inteligência",
      severity: "ALTO",
      category: "Geral"
    });
  }

  // Missing documents
  const docs = context.uploadedDocuments ?? [];
  if (docs.length === 0) {
    alerts.push({
      id: "no-docs",
      title: "Nenhum documento processado",
      detail: "Faça upload do edital e anexos para análise completa",
      severity: "MEDIO",
      category: "Documentos"
    });
  }

  // Unclassified requirements
  const requirements = context.extractedRequirements ?? [];
  const pendingReqs = requirements.filter(
    (r) => !r.requirementMatch || r.requirementMatch.status === "MANUAL_REVIEW"
  );
  if (pendingReqs.length > 0) {
    alerts.push({
      id: "pending-requirements",
      title: `${pendingReqs.length} requisito(s) sem classificação`,
      detail: "Requisitos aguardando análise de conformidade",
      severity: "MEDIO",
      category: "Requisitos"
    });
  }

  return alerts.slice(0, 5);
}

export type SmartSearchFilters = {
  keywords: string[];
  agencies: string[];
  riskLevels: ("LOW" | "MEDIUM" | "HIGH")[];
  stages: string[];
  minScore: number | null;
  maxScore: number | null;
  hasUrgentDeadline: boolean | null;
  hasDealBreakers: boolean | null;
};

export async function interpretSmartSearchQuery(query: string): Promise<SmartSearchFilters> {
  const provider = await getRuntimeAiProvider();

  if (!isRuntimeAiProviderRunnable(provider)) {
    // Deterministic fallback: extract simple keywords
    return {
      keywords: query.toLowerCase().split(/\s+/).filter((w) => w.length > 2),
      agencies: [],
      riskLevels: [],
      stages: [],
      minScore: null,
      maxScore: null,
      hasUrgentDeadline: null,
      hasDealBreakers: null
    };
  }

  try {
    const systemPrompt = `Você é um assistente que interpreta buscas em português para um sistema de licitações públicas.

Dada uma busca do usuário, extraia filtros estruturados. Responda APENAS com JSON válido (sem markdown, sem crases).

Exemplos de buscas e seus filtros:

"pregões de TI" → {"keywords":["pregão","TI"],"agencies":[],"riskLevels":[],"stages":[],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

"licitações com prazo urgente" → {"keywords":[],"agencies":[],"riskLevels":[],"stages":[],"minScore":null,"maxScore":null,"hasUrgentDeadline":true,"hasDealBreakers":null}

"riscos altos" → {"keywords":[],"agencies":[],"riskLevels":["HIGH"],"stages":[],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

"saúde ou educação" → {"keywords":["saúde","educação"],"agencies":[],"riskLevels":[],"stages":[],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

"vamos participar" → {"keywords":[],"agencies":[],"riskLevels":[],"stages":["APROVADA"],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

"análise pendente" → {"keywords":[],"agencies":[],"riskLevels":[],"stages":["EM_ANALISE"],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

"com score alto" → {"keywords":[],"agencies":[],"riskLevels":[],"stages":[],"minScore":70,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

"com deal breakers" → {"keywords":[],"agencies":[],"riskLevels":[],"stages":[],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":true}

"prefeitura de São Paulo" → {"keywords":[],"agencies":["São Paulo"],"riskLevels":[],"stages":[],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

"tecnologia da informação" → {"keywords":["tecnologia","informação"],"agencies":[],"riskLevels":[],"stages":[],"minScore":null,"maxScore":null,"hasUrgentDeadline":null,"hasDealBreakers":null}

Campos disponíveis:
- keywords: palavras-chave para buscar no objeto, nome do caso, edital
- agencies: órgãos para filtrar (match parcial)
- riskLevels: LOW, MEDIUM, HIGH
- stages: EM_TRIAGEM, EM_ANALISE, APROVADA, DESCARTADA, ACOMPANHAMENTO, GANHA, NOVA_OPORTUNIDADE
- minScore: score comercial mínimo (0-100)
- maxScore: score comercial máximo (0-100)
- hasUrgentDeadline: true se mencionar urgência, prazo, vencendo
- hasDealBreakers: true se mencionar riscos, problemas, impedimentos

Responda APENAS com o JSON.`;

    const baseUrl =
      provider === "deepseek" ? serverEnv.DEEPSEEK_BASE_URL :
      provider === "openai" ? serverEnv.OPENAI_BASE_URL :
      serverEnv.GROQ_BASE_URL;

    const apiKey =
      provider === "deepseek" ? serverEnv.deepseekApiKey :
      provider === "openai" ? serverEnv.openaiApiKey :
      serverEnv.groqApiKey;

    if (!apiKey) {
      throw new Error(`Missing API key for provider: ${provider}`);
    }

    const model =
      provider === "deepseek" ? serverEnv.DEEPSEEK_MODEL :
      provider === "openai" ? serverEnv.OPENAI_MODEL :
      serverEnv.GROQ_MODEL;

    const response = await generateOpenAiChatCompletion({
      baseUrl,
      apiKey,
      model,
      messages: [
        { role: "system", content: systemPrompt },
        { role: "user", content: query }
      ],
      timeoutMs: 15_000,
      maxTokens: 300,
      temperature: 0.1
    });

    const parsed = JSON.parse(response.content) as SmartSearchFilters;
    return {
      keywords: Array.isArray(parsed.keywords) ? parsed.keywords : [],
      agencies: Array.isArray(parsed.agencies) ? parsed.agencies : [],
      riskLevels: Array.isArray(parsed.riskLevels) ? parsed.riskLevels : [],
      stages: Array.isArray(parsed.stages) ? parsed.stages : [],
      minScore: typeof parsed.minScore === "number" ? parsed.minScore : null,
      maxScore: typeof parsed.maxScore === "number" ? parsed.maxScore : null,
      hasUrgentDeadline: typeof parsed.hasUrgentDeadline === "boolean" ? parsed.hasUrgentDeadline : null,
      hasDealBreakers: typeof parsed.hasDealBreakers === "boolean" ? parsed.hasDealBreakers : null
    };
  } catch (error) {
    pipelineChatLogger.warn("Smart search AI failed, using deterministic fallback.", {
      query,
      error: error instanceof Error ? error.message : String(error)
    });

    // Deterministic fallback
    const lowerQuery = query.toLowerCase();
    const keywords = lowerQuery.split(/\s+/).filter((w) => w.length > 2);
    const riskLevels: ("LOW" | "MEDIUM" | "HIGH")[] = [];
    const stages: string[] = [];

    if (lowerQuery.includes("alto") || lowerQuery.includes("risco")) riskLevels.push("HIGH");
    if (lowerQuery.includes("médio") || lowerQuery.includes("medio")) riskLevels.push("MEDIUM");
    if (lowerQuery.includes("baixo")) riskLevels.push("LOW");
    if (lowerQuery.includes("análise") || lowerQuery.includes("analise")) stages.push("EM_ANALISE");
    if (lowerQuery.includes("aprovad")) stages.push("APROVADA");
    if (lowerQuery.includes("descartad")) stages.push("DESCARTADA");
    if (lowerQuery.includes("acompanh")) stages.push("ACOMPANHAMENTO");

    return {
      keywords,
      agencies: [],
      riskLevels,
      stages,
      minScore: null,
      maxScore: null,
      hasUrgentDeadline: lowerQuery.includes("urgent") || lowerQuery.includes("prazo") || lowerQuery.includes("venc"),
      hasDealBreakers: lowerQuery.includes("risco") || lowerQuery.includes("problema") || lowerQuery.includes("imped")
    };
  }
}

export async function generateSmartActions(analysisId: string): Promise<string[]> {
  const context = await buildPipelineSystemContext(analysisId);

  if (!context?.opportunityAssessment) {
    return ["Aguardando análise completa para gerar ações inteligentes."];
  }

  const assessment = context.opportunityAssessment;
  const actions: string[] = [];

  if (assessment.executiveStatus === "PRIORIZAR") {
    actions.push("Preparar documentação de habilitação imediatamente");
    actions.push("Verificar prazo de envio da proposta");
    actions.push("Iniciar precificação competitiva");
  }

  if (assessment.executiveStatus === "ENTRAR_COM_CAUTELA") {
    actions.push("Revisar requisitos técnicos antes de decidir");
    actions.push("Verificar se todos os documentos de habilitação estão prontos");
  }

  if (
    Array.isArray(assessment.clarificationPoints) &&
    assessment.clarificationPoints.length > 0
  ) {
    actions.push("Enviar pedido de esclarecimento sobre pontos identificados");
  }

  if (
    Array.isArray(assessment.impugnationPoints) &&
    assessment.impugnationPoints.length > 0
  ) {
    actions.push("Avaliar impugnação para especificações restritivas");
  }

  if (context.overallRisk === "HIGH") {
    actions.push("Revisar riscos críticos antes de qualquer decisão");
  }

  if (actions.length === 0) {
    actions.push("Consultar edital completo para decisões específicas");
  }

  return actions.slice(0, 5);
}
