/**
 * POST /api/tools/break-captcha
 *
 * Proxy para envio de Captcha do Monitor Desktop para o Google Gemini.
 * Autenticação via Bearer deviceToken (header Authorization).
 */
import { NextResponse } from "next/server";
import { z } from "zod";

import { requireAgentAuth } from "@/server/agent/agent-auth";
import { serverEnv } from "@/server/config/env";
import { handleApiRouteError } from "@/server/http/api-response";
import { logger } from "@/server/infra/logging/logger";

const captchaLogger = logger.child({ scope: "break-captcha" });

const requestSchema = z.object({
  imageBase64: z.string().min(10),
  instruction: z.string().optional(),
});

export async function POST(request: Request) {
  try {
    // 1. Auth via deviceToken (Bearer header)
    const agent = await requireAgentAuth(request);

    const body = requestSchema.parse(await request.json());

    captchaLogger.info("Captcha recebido para processamento", {
      userId: agent.userId,
      deviceId: agent.deviceId,
      deviceName: agent.deviceName,
    });

    // 2. Montar prompt do Captcha
    const isDelegated = !body.instruction || body.instruction.trim() === "DELEGAR_LEITURA_VISUAL";
    const promptTexto = isDelegated
      ? "PASSO 1: A instrução não foi enviada via texto. Você DEVE e TEM QUER ler o texto escrito na barra azul/verde no topo do widget do captcha na propria imagem (ex: 'Clique em todos os itens que normalmente sao vistos ao ar livre'). Use essa leitura como sua instrução principal."
      : `A instrução do desafio é EXATAMENTE esta: "${body.instruction}"`;

    const prompt = `Você é um solucionador de hCaptcha. Esta é uma captura de tela do portal Gov.br.

Na imagem, há um widget de hCaptcha sobreposto.
Este widget contém:
  1. Uma barra com texto de instrução no TOPO (geralmente azul ou verde)
  2. Uma GRADE 3x3 de imagens logo abaixo
  3. Botões na parte inferior (Avançar/Verificar)

${promptTexto}

As 9 imagens da grade são numeradas assim (da esquerda para direita, de cima para baixo):
  1 | 2 | 3
  4 | 5 | 6
  7 | 8 | 9

Sua tarefa:
1. Localize a grade 3x3 na imagem
2. Identifique quais das 9 imagens correspondem ao que a instrução pede
3. Retorne SOMENTE um array JSON com os números das imagens corretas

Exemplo de resposta válida: [2, 5, 6, 8]
Não inclua explicações ou texto adicional. Apenas o array JSON exato.`;

    // 3. Chamada ao Google Gemini REST API (v1beta)
    const geminiUrl = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${serverEnv.GEMINI_API_KEY}`;
    
    // Preparar JSON Base64 limpando headers se houver "data:image/png;base64,"
    const base64Data = body.imageBase64.replace(/^data:image\/\w+;base64,/, "");

    const geminiBody = {
      contents: [
        {
          parts: [
            { text: prompt },
            { inline_data: { mime_type: "image/png", data: base64Data } }
          ]
        }
      ],
      generationConfig: {
        temperature: 0.1,
        topK: 1,
        topP: 1,
        maxOutputTokens: 2048
      }
    };

    const response = await fetch(geminiUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(geminiBody),
      signal: AbortSignal.timeout(15000)
    });

    const responseData = await response.json();

    if (!response.ok) {
      captchaLogger.error("Falha ao comunicar com o Gemini", { error: responseData });
      return NextResponse.json({ ok: false, error: "Falha na submissão de AI (Gemini).", details: responseData }, { status: 500 });
    }

    // 4. Extração simples do Array
    const textOutput = responseData?.candidates?.[0]?.content?.parts?.[0]?.text ?? "[]";
    let indexes: number[] = [];
    
    try {
      const match = textOutput.match(/\[(.*?)\]/);
      if (match) {
        indexes = JSON.parse(`[${match[1]}]`) as number[];
      }
    } catch {
      indexes = [];
    }

    captchaLogger.info("Captcha processado com sucesso", { textOutput, indexes, userId: agent.userId });
    return NextResponse.json({ ok: true, indexes, rawOutput: textOutput });

  } catch (error) {
    return handleApiRouteError({
      error,
      route: "POST /api/tools/break-captcha",
      fallbackMessage: "Falha ao processar a validação do captcha."
    });
  }
}
